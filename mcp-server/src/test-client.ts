import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

async function main(): Promise<void> {
  const transport = new StdioClientTransport({
    command: 'npx',
    args: ['tsx', 'mcp-server/src/server.ts'],
  });
  const client = new Client({ name: 'test-client', version: '0.1.0' }, { capabilities: {} });
  await client.connect(transport);

  console.log('=== tools/list ===');
  const tools = await client.listTools();
  for (const t of tools.tools) {
    const firstLine = (t.description ?? '').split('\n')[0] ?? '';
    console.log(`  - ${t.name}: ${firstLine}`);
  }

  console.log('\n=== get_metric (no filters) ===');
  let r = await client.callTool({ name: 'get_metric', arguments: {} });
  console.log(textOf(r));

  console.log('\n=== get_metric (definition=A, region=IT-North) ===');
  r = await client.callTool({
    name: 'get_metric',
    arguments: { definition: 'A', region: 'IT-North' },
  });
  console.log(textOf(r));

  console.log('\n=== list_definitions ===');
  r = await client.callTool({ name: 'list_definitions', arguments: {} });
  const defs = JSON.parse(textOf(r) ?? '{}') as { definitions: Array<{ id: string; name: string }> };
  for (const d of defs.definitions) console.log(`  - ${d.id}: ${d.name}`);

  console.log('\n=== explain_calculation ORD-00010 ===');
  r = await client.callTool({ name: 'explain_calculation', arguments: { order_id: 'ORD-00010' } });
  console.log(textOf(r));

  console.log('\n=== explain_calculation NOPE-1 (refusal) ===');
  r = await client.callTool({ name: 'explain_calculation', arguments: { order_id: 'NOPE-1' } });
  console.log(`isError=${r.isError === true}; ${textOf(r)}`);

  console.log('\n=== compare_periods (Feb vs Mar) ===');
  r = await client.callTool({
    name: 'compare_periods',
    arguments: {
      period1_from: '2026-02-01',
      period1_to: '2026-02-28',
      period2_from: '2026-03-01',
      period2_to: '2026-03-31',
    },
  });
  const cmp = JSON.parse(textOf(r) ?? '{}') as {
    period1: { otd_pct: number | null };
    period2: { otd_pct: number | null };
    delta_pct: number | null;
    movers: { by_region: Array<{ key: string; delta_pct: number | null }> };
  };
  console.log(
    `Feb: ${fmt(cmp.period1.otd_pct)} → Mar: ${fmt(cmp.period2.otd_pct)} (Δ ${fmt(cmp.delta_pct)})`,
  );
  console.log('  Movers by region:');
  for (const m of cmp.movers.by_region.slice(0, 5))
    console.log(`    - ${m.key}: ${fmt(m.delta_pct)}`);

  console.log('\n=== explain_variance — The Panel (Feb vs Mar) ===');
  r = await client.callTool({
    name: 'explain_variance',
    arguments: {
      period1_from: '2026-02-01',
      period1_to: '2026-02-28',
      period2_from: '2026-03-01',
      period2_to: '2026-03-31',
    },
  });
  const panel = JSON.parse(textOf(r) ?? '{}') as {
    delta_pct: number | null;
    best_explanation: { dimension: string; hypothesis: string; impact_score: number; caveats: string[] };
    alternative_theories: Array<{ dimension: string; hypothesis: string; impact_score: number }>;
    panel_notes: string[];
  };
  console.log(`Δ overall: ${fmt(panel.delta_pct)}`);
  console.log(`\nBest explanation (${panel.best_explanation.dimension}, impact ${panel.best_explanation.impact_score.toFixed(2)}):`);
  console.log(`  ${panel.best_explanation.hypothesis}`);
  if (panel.best_explanation.caveats.length > 0) {
    console.log(`  Caveats: ${panel.best_explanation.caveats.join(' · ')}`);
  }
  console.log('\nLosing theories (kept visible, not hidden):');
  for (const alt of panel.alternative_theories) {
    console.log(`  - ${alt.dimension} (impact ${alt.impact_score.toFixed(2)}): ${alt.hypothesis.slice(0, 120)}…`);
  }
  if (panel.panel_notes.length > 0) {
    console.log('\nPanel notes:');
    for (const n of panel.panel_notes) console.log(`  · ${n}`);
  }

  await client.close();
  console.log('\nAll tools responded.');
}

function textOf(r: unknown): string {
  if (typeof r !== 'object' || r === null) return '(no text content)';
  const obj = r as { content?: unknown };
  if (!Array.isArray(obj.content)) return '(no text content)';
  for (const c of obj.content) {
    if (c && typeof c === 'object') {
      const piece = c as { type?: string; text?: string };
      if (piece.type === 'text' && typeof piece.text === 'string') return piece.text;
    }
  }
  return '(no text content)';
}

function fmt(p: number | null): string {
  return p === null ? '—' : `${p.toFixed(1)}%`;
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
