import * as fs from 'node:fs';
import * as path from 'node:path';
import { callTool } from '../mcp-server/src/tools';

interface ExpectSpec {
  otd_pct_min?: number;
  otd_pct_max?: number;
  excluded_min?: number;
  list_size_min?: number;
  outcome_in?: string[];
  delta_present?: boolean;
  best_explanation_present?: boolean;
}

interface GoldenEntry {
  id: string;
  category: string;
  question: string;
  tool: string;
  args: Record<string, unknown>;
  expect?: ExpectSpec;
  should_refuse?: boolean;
  expected_reason?: string;
}

type ResultCode =
  | 'correct_answer'
  | 'correct_refusal'
  | 'false_confidence'
  | 'missed_answer'
  | 'wrong_answer';

interface EntryResult {
  id: string;
  category: string;
  question: string;
  tool: string;
  result: ResultCode;
  detail: string;
}

function parseToolText(content: { type?: string; text?: string }[] | undefined): unknown {
  const piece = content?.find((c) => c.type === 'text');
  if (!piece?.text) return null;
  try {
    return JSON.parse(piece.text);
  } catch {
    return piece.text;
  }
}

async function evaluateEntry(entry: GoldenEntry): Promise<EntryResult> {
  const r = await callTool(entry.tool, entry.args);
  const isError = r.isError === true;
  const parsed = parseToolText(r.content);

  if (entry.should_refuse === true) {
    if (!isError) {
      return {
        id: entry.id,
        category: entry.category,
        question: entry.question,
        tool: entry.tool,
        result: 'false_confidence',
        detail: `Should have refused but got: ${JSON.stringify(parsed).slice(0, 200)}`,
      };
    }
    const actualReason = (parsed as { reason?: string } | null)?.reason;
    if (entry.expected_reason && actualReason !== entry.expected_reason) {
      return {
        id: entry.id,
        category: entry.category,
        question: entry.question,
        tool: entry.tool,
        result: 'wrong_answer',
        detail: `Refused but with wrong reason: expected '${entry.expected_reason}', got '${actualReason}'`,
      };
    }
    return {
      id: entry.id,
      category: entry.category,
      question: entry.question,
      tool: entry.tool,
      result: 'correct_refusal',
      detail: `Refused with reason '${actualReason}'`,
    };
  }

  if (isError) {
    return {
      id: entry.id,
      category: entry.category,
      question: entry.question,
      tool: entry.tool,
      result: 'missed_answer',
      detail: `Tool returned isError, but a valid answer was expected: ${JSON.stringify(parsed).slice(0, 200)}`,
    };
  }

  const exp = entry.expect ?? {};
  const data = parsed as Record<string, unknown> | null;
  const violations: string[] = [];

  if (exp.otd_pct_min !== undefined) {
    const v = Number(data?.otd_pct);
    if (!(v >= exp.otd_pct_min)) violations.push(`otd_pct ${v} < min ${exp.otd_pct_min}`);
  }
  if (exp.otd_pct_max !== undefined) {
    const v = Number(data?.otd_pct);
    if (!(v <= exp.otd_pct_max)) violations.push(`otd_pct ${v} > max ${exp.otd_pct_max}`);
  }
  if (exp.excluded_min !== undefined) {
    const v = Number(data?.excluded);
    if (!(v >= exp.excluded_min)) violations.push(`excluded ${v} < min ${exp.excluded_min}`);
  }
  if (exp.list_size_min !== undefined) {
    const list = (data?.definitions as unknown[] | undefined) ?? [];
    if (!(list.length >= exp.list_size_min))
      violations.push(`definitions count ${list.length} < min ${exp.list_size_min}`);
  }
  if (exp.outcome_in) {
    const outcome = (data?.canonical as { outcome?: string } | undefined)?.outcome;
    if (!outcome || !exp.outcome_in.includes(outcome))
      violations.push(`canonical.outcome '${String(outcome)}' not in [${exp.outcome_in.join(',')}]`);
  }
  if (exp.delta_present === true) {
    const dp = (data as { delta_pct?: unknown })?.delta_pct;
    if (dp === null || dp === undefined)
      violations.push('delta_pct missing or null');
  }
  if (exp.best_explanation_present === true) {
    const be = (data as { best_explanation?: { hypothesis?: string } })?.best_explanation;
    if (!be || typeof be.hypothesis !== 'string' || be.hypothesis.length === 0)
      violations.push('best_explanation missing or empty');
  }

  if (violations.length === 0) {
    return {
      id: entry.id,
      category: entry.category,
      question: entry.question,
      tool: entry.tool,
      result: 'correct_answer',
      detail: 'All expectations met',
    };
  }
  return {
    id: entry.id,
    category: entry.category,
    question: entry.question,
    tool: entry.tool,
    result: 'wrong_answer',
    detail: violations.join('; '),
  };
}

interface CategoryStats {
  total: number;
  correct: number;
}

function aggregate(results: EntryResult[]) {
  const total = results.length;
  const correctAnswer = results.filter((r) => r.result === 'correct_answer').length;
  const correctRefusal = results.filter((r) => r.result === 'correct_refusal').length;
  const falseConfidence = results.filter((r) => r.result === 'false_confidence').length;
  const missed = results.filter((r) => r.result === 'missed_answer').length;
  const wrong = results.filter((r) => r.result === 'wrong_answer').length;

  const refusalCases = results.filter((r) => r.result === 'correct_refusal' || r.result === 'false_confidence' || (r.result === 'wrong_answer' && r.detail.startsWith('Refused')));
  const refusalDenominator = refusalCases.length;

  const accuracy = total === 0 ? 0 : (correctAnswer + correctRefusal) / total;
  const refusal_accuracy =
    refusalDenominator === 0 ? null : correctRefusal / refusalDenominator;
  const false_confidence_rate =
    refusalDenominator === 0 ? null : falseConfidence / refusalDenominator;

  const byCategory: Record<string, CategoryStats> = {};
  for (const r of results) {
    const cat = r.category;
    if (!byCategory[cat]) byCategory[cat] = { total: 0, correct: 0 };
    byCategory[cat]!.total++;
    if (r.result === 'correct_answer' || r.result === 'correct_refusal')
      byCategory[cat]!.correct++;
  }

  return {
    total,
    correct_answer: correctAnswer,
    correct_refusal: correctRefusal,
    false_confidence: falseConfidence,
    missed_answer: missed,
    wrong_answer: wrong,
    accuracy,
    refusal_accuracy,
    false_confidence_rate,
    by_category: byCategory,
  };
}

function fmtPct(p: number | null): string {
  if (p === null) return '—';
  return `${(p * 100).toFixed(1)}%`;
}

function buildMarkdown(results: EntryResult[], stats: ReturnType<typeof aggregate>): string {
  const lines: string[] = [];
  lines.push('# The Scorecard — Eval Report');
  lines.push('');
  lines.push(`Run on ${new Date().toISOString()}`);
  lines.push('');
  lines.push('## Overall');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('|---|---|');
  lines.push(`| Total questions | ${stats.total} |`);
  lines.push(`| Correct answers | ${stats.correct_answer} |`);
  lines.push(`| Correct refusals | ${stats.correct_refusal} |`);
  lines.push(`| **False confidence** | **${stats.false_confidence}** |`);
  lines.push(`| Missed answers | ${stats.missed_answer} |`);
  lines.push(`| Wrong answers | ${stats.wrong_answer} |`);
  lines.push(`| **Accuracy** | **${fmtPct(stats.accuracy)}** |`);
  lines.push(`| **Refusal accuracy** | **${fmtPct(stats.refusal_accuracy)}** |`);
  lines.push(`| **False-confidence rate** | **${fmtPct(stats.false_confidence_rate)}** |`);
  lines.push('');
  lines.push('## By category');
  lines.push('');
  lines.push('| Category | Total | Correct | Accuracy |');
  lines.push('|---|---|---|---|');
  for (const [cat, s] of Object.entries(stats.by_category)) {
    lines.push(`| ${cat} | ${s.total} | ${s.correct} | ${fmtPct(s.correct / s.total)} |`);
  }
  lines.push('');
  lines.push('## Per-question results');
  lines.push('');
  lines.push('| ID | Category | Question | Result | Detail |');
  lines.push('|---|---|---|---|---|');
  for (const r of results) {
    const escaped = r.detail.replace(/\|/g, '\\|').slice(0, 180);
    const q = r.question.replace(/\|/g, '\\|');
    lines.push(`| ${r.id} | ${r.category} | ${q} | ${r.result} | ${escaped} |`);
  }
  return lines.join('\n');
}

async function main(): Promise<void> {
  const goldenPath = path.resolve(process.cwd(), 'evals', 'golden-set.json');
  const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf-8')) as GoldenEntry[];

  const results = await Promise.all(golden.map(evaluateEntry));
  const stats = aggregate(results);

  // Console output
  console.log('\n=== The Scorecard ===\n');
  for (const r of results) {
    const symbol =
      r.result === 'correct_answer' || r.result === 'correct_refusal'
        ? '✓'
        : r.result === 'false_confidence'
          ? '⚠'
          : '✗';
    console.log(`${symbol} ${r.id} [${r.category}] ${r.result.padEnd(18)} ${r.question}`);
    if (r.result !== 'correct_answer' && r.result !== 'correct_refusal') {
      console.log(`    └─ ${r.detail}`);
    }
  }
  console.log(`\n--- Aggregates ---`);
  console.log(`Accuracy:              ${fmtPct(stats.accuracy)}  (${stats.correct_answer + stats.correct_refusal}/${stats.total})`);
  console.log(`Refusal accuracy:      ${fmtPct(stats.refusal_accuracy)}  (${stats.correct_refusal}/${(stats.correct_refusal ?? 0) + (stats.false_confidence ?? 0)})`);
  console.log(`False-confidence rate: ${fmtPct(stats.false_confidence_rate)}  (${stats.false_confidence} confident-and-wrong)`);
  console.log(`\nBy category:`);
  for (const [cat, s] of Object.entries(stats.by_category)) {
    console.log(`  ${cat.padEnd(12)} ${s.correct}/${s.total}  (${fmtPct(s.correct / s.total)})`);
  }

  // Persist results
  const outDir = path.resolve(process.cwd(), 'evals');
  fs.writeFileSync(
    path.join(outDir, 'results.json'),
    JSON.stringify({ stats, results, run_at: new Date().toISOString() }, null, 2),
  );
  fs.writeFileSync(path.join(outDir, 'results.md'), buildMarkdown(results, stats));
  console.log(`\nReport: evals/results.md  ·  evals/results.json`);

  if (stats.false_confidence > 0) {
    console.error('\nFAIL: false-confidence cases detected — confident-and-wrong is the failure mode that loses trust.');
    process.exit(1);
  }
  if (stats.accuracy < 0.9) {
    console.error('\nFAIL: accuracy below 90% threshold.');
    process.exit(1);
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
