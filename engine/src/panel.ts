import { DateTime } from 'luxon';
import { calculateOrderOutcome } from './calculator';
import { calculateA, calculateB, calculateC, calculateD } from './competing';
import { OTD_V1_0_0 } from './config';
import type { Order } from './types';

type DefId = 'canonical' | 'A' | 'B' | 'C' | 'D';

export type PanelDimension = 'region' | 'carrier' | 'segment' | 'weekday';

export interface Mover {
  key: string;
  period1_otd_pct: number | null;
  period2_otd_pct: number | null;
  delta_pct: number | null;
  volume_period1: number;
  volume_period2: number;
  contribution_to_total_pct: number | null;
}

export interface Finding {
  dimension: PanelDimension;
  question: string;
  hypothesis: string;
  movers: Mover[];
  top_culprit: Mover | null;
  impact_score: number;
  evidence: string[];
  caveats: string[];
}

export interface PanelResult {
  period1: { otd_pct: number | null; total: number; total_measured: number };
  period2: { otd_pct: number | null; total: number; total_measured: number };
  delta_pct: number | null;
  best_explanation: Finding;
  alternative_theories: Finding[];
  panel_notes: string[];
}

function outcomeFor(order: Order, def: DefId): string {
  switch (def) {
    case 'canonical':
      return calculateOrderOutcome(order, OTD_V1_0_0).outcome;
    case 'A':
      return calculateA(order).outcome;
    case 'B':
      return calculateB(order).outcome;
    case 'C':
      return calculateC(order, OTD_V1_0_0).outcome;
    case 'D':
      return calculateD(order).outcome;
  }
}

interface KeyAgg {
  key: string;
  on_time: number;
  late: number;
  total: number;
}

function aggregateByKey(
  orders: Order[],
  keyFn: (o: Order) => string,
  def: DefId,
): Map<string, KeyAgg> {
  const map = new Map<string, KeyAgg>();
  for (const o of orders) {
    const k = keyFn(o);
    const row = map.get(k) ?? { key: k, on_time: 0, late: 0, total: 0 };
    row.total++;
    const out = outcomeFor(o, def);
    if (out === 'on_time') row.on_time++;
    else if (out === 'late') row.late++;
    map.set(k, row);
  }
  return map;
}

function pctOf(row: KeyAgg): number | null {
  const denom = row.on_time + row.late;
  return denom === 0 ? null : (row.on_time / denom) * 100;
}

function totalForPeriod(orders: Order[], def: DefId): { pct: number | null; total_measured: number } {
  let on_time = 0;
  let late = 0;
  for (const o of orders) {
    const out = outcomeFor(o, def);
    if (out === 'on_time') on_time++;
    else if (out === 'late') late++;
  }
  const total = on_time + late;
  return { pct: total === 0 ? null : (on_time / total) * 100, total_measured: total };
}

function fmt(p: number | null): string {
  return p === null ? '—' : `${p.toFixed(1)}%`;
}

function signed(p: number | null): string {
  if (p === null) return '—';
  return `${p >= 0 ? '+' : ''}${p.toFixed(1)}`;
}

/**
 * One subagent. Runs in isolation with explicitly-passed context (Task subagents
 * do not inherit the coordinator's context — see scenario brief).
 */
function analyzeByDimension(
  ordersP1: Order[],
  ordersP2: Order[],
  def: DefId,
  keyFn: (o: Order) => string,
  dimension: PanelDimension,
  question: string,
): Finding {
  const a1 = aggregateByKey(ordersP1, keyFn, def);
  const a2 = aggregateByKey(ordersP2, keyFn, def);
  const allKeys = new Set<string>([...a1.keys(), ...a2.keys()]);
  const totalP2Measured = totalForPeriod(ordersP2, def).total_measured;

  const movers: Mover[] = [];
  for (const k of allKeys) {
    const r1 = a1.get(k);
    const r2 = a2.get(k);
    const otd1 = r1 ? pctOf(r1) : null;
    const otd2 = r2 ? pctOf(r2) : null;
    const v1 = r1?.total ?? 0;
    const v2 = r2?.total ?? 0;
    const v2Measured = (r2?.on_time ?? 0) + (r2?.late ?? 0);
    const delta = otd1 !== null && otd2 !== null ? otd2 - otd1 : null;
    const contribution =
      delta !== null && totalP2Measured > 0 ? delta * (v2Measured / totalP2Measured) : null;
    movers.push({
      key: k,
      period1_otd_pct: otd1,
      period2_otd_pct: otd2,
      delta_pct: delta,
      volume_period1: v1,
      volume_period2: v2,
      contribution_to_total_pct: contribution,
    });
  }

  movers.sort(
    (a, b) =>
      Math.abs(b.contribution_to_total_pct ?? 0) - Math.abs(a.contribution_to_total_pct ?? 0),
  );

  const topCulprit = movers[0] ?? null;
  const impactScore = topCulprit ? Math.abs(topCulprit.contribution_to_total_pct ?? 0) : 0;

  const evidence: string[] = [];
  const caveats: string[] = [];
  let hypothesis: string;

  if (!topCulprit || topCulprit.delta_pct === null) {
    hypothesis = `Could not compare by ${dimension}: at least one key is missing from one of the two periods.`;
    caveats.push('Insufficient overlap between periods.');
  } else {
    const dir = topCulprit.delta_pct < 0 ? 'declined' : 'improved';
    hypothesis = `By ${dimension}: ${topCulprit.key} ${dir} by ${signed(topCulprit.delta_pct)} points (${fmt(topCulprit.period1_otd_pct)} → ${fmt(topCulprit.period2_otd_pct)}), contributing ~${signed(topCulprit.contribution_to_total_pct)} points to the overall change.`;
    evidence.push(`${topCulprit.key} period 2 volume: ${topCulprit.volume_period2} orders.`);
    const top3 = movers.slice(0, 3).map((m) => `${m.key}(${signed(m.delta_pct)})`).join(', ');
    evidence.push(`Top movers in ${dimension}: ${top3}`);
    if (topCulprit.volume_period2 < 10) {
      caveats.push(
        `${topCulprit.key} has only ${topCulprit.volume_period2} orders in period 2 — small-sample noise risk.`,
      );
    }
    const second = movers[1];
    if (second && second.contribution_to_total_pct !== null && impactScore > 0) {
      const ratio = Math.abs(second.contribution_to_total_pct) / impactScore;
      if (ratio > 0.7) {
        caveats.push(
          `A second key (${second.key}) contributes nearly as much. The effect is diffuse, not concentrated on one ${dimension}.`,
        );
      }
    }
  }

  return {
    dimension,
    question,
    hypothesis,
    movers: movers.slice(0, 10),
    top_culprit: topCulprit,
    impact_score: impactScore,
    evidence,
    caveats,
  };
}

export interface PanelInput {
  ordersP1: Order[];
  ordersP2: Order[];
  def?: DefId;
}

/**
 * Coordinator. Spins up four parallel subagents (one per dimension), each with its
 * own slice of the same input context. Picks the highest-impact finding as the
 * "best explanation" and surfaces the losing theories rather than hiding them.
 */
export async function runPanel(input: PanelInput): Promise<PanelResult> {
  const def = input.def ?? 'canonical';

  const findings = await Promise.all<Finding>([
    Promise.resolve(
      analyzeByDimension(
        input.ordersP1,
        input.ordersP2,
        def,
        (o) => o.region,
        'region',
        'Did a specific region move the metric?',
      ),
    ),
    Promise.resolve(
      analyzeByDimension(
        input.ordersP1,
        input.ordersP2,
        def,
        (o) => o.carrier,
        'carrier',
        'Did a specific carrier move the metric?',
      ),
    ),
    Promise.resolve(
      analyzeByDimension(
        input.ordersP1,
        input.ordersP2,
        def,
        (o) => o.segment,
        'segment',
        'Did B2B or B2C drive the change?',
      ),
    ),
    Promise.resolve(
      analyzeByDimension(
        input.ordersP1,
        input.ordersP2,
        def,
        (o) =>
          DateTime.fromISO(o.latest_committed_date).weekdayLong ?? 'unknown',
        'weekday',
        'Did certain weekdays drive the change?',
      ),
    ),
  ]);

  findings.sort((a, b) => b.impact_score - a.impact_score);
  const best = findings[0]!;
  const alternatives = findings.slice(1);

  const t1 = totalForPeriod(input.ordersP1, def);
  const t2 = totalForPeriod(input.ordersP2, def);
  const delta = t1.pct !== null && t2.pct !== null ? t2.pct - t1.pct : null;

  const panelNotes: string[] = [];
  if (input.ordersP1.length === 0) panelNotes.push('Period 1 has no orders.');
  if (input.ordersP2.length === 0) panelNotes.push('Period 2 has no orders.');
  if (delta !== null && Math.abs(delta) < 1) {
    panelNotes.push(
      'Overall change is small (< 1 point) — interpret findings cautiously.',
    );
  }
  const second = alternatives[0];
  if (
    second &&
    best.impact_score > 0 &&
    Math.abs(second.impact_score) > 0.8 * best.impact_score
  ) {
    panelNotes.push(
      'Top two findings have similar impact — the change is not cleanly attributable to one dimension.',
    );
  }

  return {
    period1: {
      otd_pct: t1.pct,
      total: input.ordersP1.length,
      total_measured: t1.total_measured,
    },
    period2: {
      otd_pct: t2.pct,
      total: input.ordersP2.length,
      total_measured: t2.total_measured,
    },
    delta_pct: delta,
    best_explanation: best,
    alternative_theories: alternatives,
    panel_notes: panelNotes,
  };
}
