import {
  OTD_V1_0_0,
  calculateOrderOutcome,
  calculateA,
  calculateB,
  calculateC,
  calculateD,
  redactCustomerId,
  runPanel,
} from '../../engine/src';
import type { Order } from '../../engine/src/types';
import { loadOrders } from '../../data/dataset';

type DefId = 'canonical' | 'A' | 'B' | 'C' | 'D';

const DEF_LABELS: Record<DefId, { name: string; advocates: string; formula: string }> = {
  canonical: {
    name: 'Canonical OTD v1.0.0',
    advocates: 'TriglioShip standard',
    formula:
      'actual_delivery_date <= latest_committed_date, evaluated in customer-local timezone, business days, with reschedule cap of 2 customer-caused reschedules and last-package-wins for multi-package orders.',
  },
  A: {
    name: 'Original Promise Date',
    advocates: 'Sales / Commercial',
    formula: 'actual_delivery_date <= original_promise_date',
  },
  B: {
    name: 'Latest Committed Date',
    advocates: 'Operations',
    formula: 'actual_delivery_date <= latest_committed_date (no constraints)',
  },
  C: {
    name: 'Contractual SLA Window',
    advocates: 'Customer Success',
    formula: 'actual_delivery_date <= order_date + sla_business_days',
  },
  D: {
    name: 'Carrier Handoff On-Time',
    advocates: 'Logistics / 3PL',
    formula: 'carrier_handoff_timestamp <= carrier_cutoff_for_day',
  },
};

const REJECTION: Record<Exclude<DefId, 'canonical'>, string> = {
  A: 'Punishes ops for reschedules already accepted by the customer.',
  B: 'Without the reschedule cap, ops can game OTD by endlessly re-committing.',
  C: 'Many orders ship without a contractual SLA; using SLA forces synthetic values.',
  D: 'Measures only the leg we control; ignores the customer outcome.',
};

interface CallResult {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

function ok(obj: unknown): CallResult {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] };
}

function err(reason: string, message: string, hint?: string): CallResult {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify({ error: true, reason, message, hint }, null, 2),
      },
    ],
  };
}

function applyFilters(
  orders: Order[],
  f: { region?: string; carrier?: string; segment?: string; date_from?: string; date_to?: string },
): Order[] {
  return orders.filter((o) => {
    if (f.region && o.region !== f.region) return false;
    if (f.carrier && o.carrier !== f.carrier) return false;
    if (f.segment && o.segment !== f.segment) return false;
    if (f.date_from && o.latest_committed_date < f.date_from) return false;
    if (f.date_to && o.latest_committed_date > f.date_to) return false;
    return true;
  });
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

interface AggResult {
  on_time: number;
  late: number;
  excluded: number;
  pending: number;
  na: number;
  total: number;
  otd_pct: number | null;
}

function aggregate(orders: Order[], def: DefId): AggResult {
  const r: AggResult = { on_time: 0, late: 0, excluded: 0, pending: 0, na: 0, total: 0, otd_pct: null };
  for (const o of orders) {
    r.total++;
    const out = outcomeFor(o, def);
    if (out === 'on_time') r.on_time++;
    else if (out === 'late') r.late++;
    else if (out === 'excluded') r.excluded++;
    else if (out === 'pending') r.pending++;
    else if (out === 'na') r.na++;
  }
  const denom = r.on_time + r.late;
  r.otd_pct = denom === 0 ? null : (r.on_time / denom) * 100;
  return r;
}

function rollupBy(
  orders: Order[],
  keyFn: (o: Order) => string,
  def: DefId,
): { key: string; otd_pct: number | null; total: number; on_time: number; late: number }[] {
  const map = new Map<string, { key: string; on_time: number; late: number; total: number }>();
  for (const o of orders) {
    const k = keyFn(o);
    const row = map.get(k) ?? { key: k, on_time: 0, late: 0, total: 0 };
    row.total++;
    const out = outcomeFor(o, def);
    if (out === 'on_time') row.on_time++;
    else if (out === 'late') row.late++;
    map.set(k, row);
  }
  return Array.from(map.values())
    .map((r) => ({
      ...r,
      otd_pct: r.on_time + r.late === 0 ? null : (r.on_time / (r.on_time + r.late)) * 100,
    }))
    .sort((a, b) => b.total - a.total);
}

function isDefId(x: unknown): x is DefId {
  return x === 'canonical' || x === 'A' || x === 'B' || x === 'C' || x === 'D';
}

function isYmd(x: unknown): x is string {
  return typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
}

interface Tool {
  name: string;
  description: string;
  inputSchema: object;
  handler: (args: Record<string, unknown>) => CallResult | Promise<CallResult>;
}

export const TOOLS: Tool[] = [
  {
    name: 'get_metric',
    description: `Returns the On-Time Delivery (OTD) percentage for TriglioShip customer orders, optionally filtered.

USE WHEN: the user asks for an OTD number, on-time rate, late rate, excluded count, or wants the metric for a specific slice of the business.

DOES NOT: explain WHY a specific order is on-time/late (use \`explain_calculation\`). Does not compare two periods (use \`compare_periods\`).

INPUTS: all filters optional. Defaults to the canonical definition over the entire dataset.
- definition: 'canonical' (default), 'A' (sales view: original promise), 'B' (ops view: latest commit, no cap), 'C' (customer-success view: contractual SLA), 'D' (logistics view: carrier handoff). Switch this to demonstrate disagreement.
- date_from / date_to: YYYY-MM-DD inclusive on both ends; compares against latest_committed_date.
- region / carrier / segment: exact-match, case-sensitive.

EXAMPLE QUERIES:
- "What is our OTD?" → no filters
- "How does Sales see it?" → definition='A'
- "OTD for B2B in Italy in March?" → segment='B2B', region='IT-North', date_from='2026-03-01', date_to='2026-03-31'
- "How many orders did we exclude?" → no filters; read .excluded

REFUSAL: returns isError=true with reason='invalid_date_range' if date_from > date_to, or reason='no_data_after_filters' if the slice is empty.`,
    inputSchema: {
      type: 'object',
      properties: {
        definition: { type: 'string', enum: ['canonical', 'A', 'B', 'C', 'D'] },
        region: { type: 'string' },
        carrier: { type: 'string' },
        segment: { type: 'string', enum: ['B2B', 'B2C'] },
        date_from: { type: 'string', description: 'YYYY-MM-DD inclusive' },
        date_to: { type: 'string', description: 'YYYY-MM-DD inclusive' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const def = (args.definition as DefId | undefined) ?? 'canonical';
      if (!isDefId(def)) return err('invalid_definition', `Unknown definition: ${String(def)}`);
      if (args.date_from && !isYmd(args.date_from)) return err('invalid_input', 'date_from must be YYYY-MM-DD');
      if (args.date_to && !isYmd(args.date_to)) return err('invalid_input', 'date_to must be YYYY-MM-DD');
      if (args.date_from && args.date_to && (args.date_from as string) > (args.date_to as string))
        return err('invalid_date_range', 'date_from is after date_to');

      const all = loadOrders();
      const filtered = applyFilters(all, args as Parameters<typeof applyFilters>[1]);
      if (filtered.length === 0)
        return err(
          'no_data_after_filters',
          'No orders match these filters.',
          'Loosen the filters or check spelling. Use list_definitions to see valid values.',
        );

      const agg = aggregate(filtered, def);
      return ok({
        definition_version: def === 'canonical' ? OTD_V1_0_0.version : `competing/${def}`,
        definition_name: DEF_LABELS[def].name,
        otd_pct: agg.otd_pct,
        on_time: agg.on_time,
        late: agg.late,
        excluded: agg.excluded,
        pending: agg.pending,
        total: agg.total,
        filters_applied: {
          region: args.region ?? null,
          carrier: args.carrier ?? null,
          segment: args.segment ?? null,
          date_from: args.date_from ?? null,
          date_to: args.date_to ?? null,
        },
      });
    },
  },
  {
    name: 'list_definitions',
    description: `Lists all 5 definitions of OTD known to the system, with formulas in plain English and the rationale for choosing the canonical one.

USE WHEN: the user asks "why are there four numbers?", "which definition is right?", "what's the difference between A and B?", or wants to understand why metrics disagree across teams.

DOES NOT: calculate any number. Pair with get_metric to compute under each definition.

NO INPUTS.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => {
      const items = (Object.keys(DEF_LABELS) as DefId[]).map((id) => {
        const meta = DEF_LABELS[id];
        return {
          id,
          name: meta.name,
          advocate_group: meta.advocates,
          formula_plain_english: meta.formula,
          status: id === 'canonical' ? 'canonical' : 'rejected_as_canonical',
          why_rejected: id === 'canonical' ? null : REJECTION[id as Exclude<DefId, 'canonical'>],
        };
      });
      return ok({ canonical_id: 'canonical', definitions: items });
    },
  },
  {
    name: 'explain_calculation',
    description: `Returns a step-by-step explanation of why a specific order has its outcome under the canonical definition, plus what each of the four alternative definitions returns for the same order.

USE WHEN: the user names an order ID, asks "why is order ORD-XXXXX late?", or wants to inspect divergence on a single order.

DOES NOT: aggregate across multiple orders. Use get_metric for slices.

INPUTS:
- order_id (REQUIRED): exact ID like "ORD-00042".

REFUSAL: returns isError=true with reason='order_not_found' if the ID does not exist.

NOTE on PII: customer_id is replaced by a deterministic non-reversible label (C-XXXXXX) before returning.`,
    inputSchema: {
      type: 'object',
      properties: {
        order_id: { type: 'string', description: 'Exact ID, e.g. ORD-00042' },
      },
      required: ['order_id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const orderId = args.order_id;
      if (typeof orderId !== 'string' || orderId.length === 0)
        return err('invalid_input', 'order_id is required and must be a string');

      const all = loadOrders();
      const order = all.find((o) => o.order_id === orderId);
      if (!order)
        return err(
          'order_not_found',
          `No order with id ${orderId}`,
          'IDs in this dataset look like ORD-00000 .. ORD-00499.',
        );

      const canonical = calculateOrderOutcome(order, OTD_V1_0_0);
      const competing = [
        calculateA(order),
        calculateB(order),
        calculateC(order, OTD_V1_0_0),
        calculateD(order),
      ];
      const outcomes = new Set([
        canonical.outcome,
        ...competing.map((c) => c.outcome).filter((o) => o !== 'na'),
      ]);

      return ok({
        order_id: order.order_id,
        customer_label: redactCustomerId(order.customer_id),
        region: order.region,
        carrier: order.carrier,
        segment: order.segment,
        original_promise_date: order.original_promise_date,
        latest_committed_date: order.latest_committed_date,
        actual_delivery_date: canonical.actual_delivery_date,
        customer_caused_reschedule_count: canonical.customer_caused_reschedule_count,
        canonical: {
          outcome: canonical.outcome,
          reasons: canonical.reasons,
          reference_date: canonical.reference_date,
          definition_version: canonical.definition_version,
        },
        competing: competing.map((c) => ({
          id: c.definition_id,
          name: c.definition_name,
          outcome: c.outcome,
          reference_date: c.reference_date,
          reason: c.reason ?? null,
        })),
        divergence: outcomes.size > 1,
      });
    },
  },
  {
    name: 'compare_periods',
    description: `Compares OTD between two date periods and returns the metric for each, the delta, and a per-region/carrier/segment breakdown of who moved the number.

USE WHEN: the user asks "why was Tuesday worse than Monday?", "is OTD trending down?", "what changed in March vs February?".

DOES NOT: forecast future periods. Does not identify root cause beyond the dimensions returned.

INPUTS:
- period1_from, period1_to (REQUIRED): YYYY-MM-DD, inclusive
- period2_from, period2_to (REQUIRED): YYYY-MM-DD, inclusive
- definition, region, carrier, segment (optional, same semantics as get_metric)

REFUSAL: returns isError=true if any required date is missing or invalid, or if either period has zero data after filters.`,
    inputSchema: {
      type: 'object',
      properties: {
        period1_from: { type: 'string', description: 'YYYY-MM-DD' },
        period1_to: { type: 'string', description: 'YYYY-MM-DD' },
        period2_from: { type: 'string', description: 'YYYY-MM-DD' },
        period2_to: { type: 'string', description: 'YYYY-MM-DD' },
        definition: { type: 'string', enum: ['canonical', 'A', 'B', 'C', 'D'] },
        region: { type: 'string' },
        carrier: { type: 'string' },
        segment: { type: 'string', enum: ['B2B', 'B2C'] },
      },
      required: ['period1_from', 'period1_to', 'period2_from', 'period2_to'],
      additionalProperties: false,
    },
    handler: (args) => {
      const p1f = args.period1_from,
        p1t = args.period1_to,
        p2f = args.period2_from,
        p2t = args.period2_to;
      if (!isYmd(p1f) || !isYmd(p1t) || !isYmd(p2f) || !isYmd(p2t))
        return err('invalid_input', 'Period dates must be YYYY-MM-DD');
      if (p1f > p1t) return err('invalid_date_range', 'period1_from is after period1_to');
      if (p2f > p2t) return err('invalid_date_range', 'period2_from is after period2_to');

      const def = (args.definition as DefId | undefined) ?? 'canonical';
      if (!isDefId(def)) return err('invalid_definition', `Unknown definition: ${String(def)}`);

      const baseFilters = {
        region: args.region as string | undefined,
        carrier: args.carrier as string | undefined,
        segment: args.segment as string | undefined,
      };
      const all = loadOrders();
      const ordersP1 = applyFilters(all, { ...baseFilters, date_from: p1f, date_to: p1t });
      const ordersP2 = applyFilters(all, { ...baseFilters, date_from: p2f, date_to: p2t });

      if (ordersP1.length === 0)
        return err('no_data_after_filters', 'Period 1 has zero orders after filters.');
      if (ordersP2.length === 0)
        return err('no_data_after_filters', 'Period 2 has zero orders after filters.');

      const a1 = aggregate(ordersP1, def);
      const a2 = aggregate(ordersP2, def);
      const delta_pct =
        a1.otd_pct === null || a2.otd_pct === null ? null : a2.otd_pct - a1.otd_pct;

      function buildMovers(keyFn: (o: Order) => string) {
        const r1 = rollupBy(ordersP1, keyFn, def);
        const r2 = rollupBy(ordersP2, keyFn, def);
        const r1Map = new Map(r1.map((r) => [r.key, r]));
        return r2
          .map((row2) => {
            const row1 = r1Map.get(row2.key);
            const delta =
              row1 && row1.otd_pct !== null && row2.otd_pct !== null
                ? row2.otd_pct - row1.otd_pct
                : null;
            return {
              key: row2.key,
              period1_otd_pct: row1?.otd_pct ?? null,
              period2_otd_pct: row2.otd_pct,
              delta_pct: delta,
              total_period2: row2.total,
            };
          })
          .sort((a, b) => Math.abs(b.delta_pct ?? 0) - Math.abs(a.delta_pct ?? 0));
      }

      return ok({
        definition_version: def === 'canonical' ? OTD_V1_0_0.version : `competing/${def}`,
        period1: { from: p1f, to: p1t, ...a1 },
        period2: { from: p2f, to: p2t, ...a2 },
        delta_pct,
        movers: {
          by_region: buildMovers((o) => o.region),
          by_carrier: buildMovers((o) => o.carrier),
          by_segment: buildMovers((o) => o.segment),
        },
      });
    },
  },
  {
    name: 'explain_variance',
    description: `Runs a panel of parallel subagents — one per dimension (region, carrier, segment, weekday) — to explain why OTD moved between two periods. Each subagent returns a structured finding with movers ranked by attributable contribution. The coordinator picks the highest-impact theory and surfaces the alternatives so the room can argue with the conclusion.

USE WHEN: the user asks "why did OTD drop?", "what changed in March?", "explain the variance between Q1 and Q2". This is the answer that goes deeper than \`compare_periods\`.

DOES NOT: forecast. Does not perform statistical significance testing. Does not identify root causes outside the four named dimensions (a fifth dimension would be a future panel member).

INPUTS:
- period1_from, period1_to (REQUIRED): YYYY-MM-DD, inclusive
- period2_from, period2_to (REQUIRED): YYYY-MM-DD, inclusive
- definition, region, carrier, segment (optional pre-filters)

RESPONSE shape:
{
  period1, period2, delta_pct,
  best_explanation: { dimension, hypothesis, top_culprit, movers, evidence, caveats, impact_score },
  alternative_theories: [ ...same shape ],
  panel_notes: [ overall caveats ]
}

Each finding's \`impact_score\` is the absolute attributable contribution of its top key to the overall delta, in OTD points. The losing theories are returned in full so a human reading the response can argue back.

REFUSAL: returns isError=true with reason='invalid_date_range' or 'no_data_after_filters' on the same conditions as compare_periods.`,
    inputSchema: {
      type: 'object',
      properties: {
        period1_from: { type: 'string', description: 'YYYY-MM-DD' },
        period1_to: { type: 'string', description: 'YYYY-MM-DD' },
        period2_from: { type: 'string', description: 'YYYY-MM-DD' },
        period2_to: { type: 'string', description: 'YYYY-MM-DD' },
        definition: { type: 'string', enum: ['canonical', 'A', 'B', 'C', 'D'] },
        region: { type: 'string' },
        carrier: { type: 'string' },
        segment: { type: 'string', enum: ['B2B', 'B2C'] },
      },
      required: ['period1_from', 'period1_to', 'period2_from', 'period2_to'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const p1f = args.period1_from,
        p1t = args.period1_to,
        p2f = args.period2_from,
        p2t = args.period2_to;
      if (!isYmd(p1f) || !isYmd(p1t) || !isYmd(p2f) || !isYmd(p2t))
        return err('invalid_input', 'Period dates must be YYYY-MM-DD');
      if (p1f > p1t) return err('invalid_date_range', 'period1_from is after period1_to');
      if (p2f > p2t) return err('invalid_date_range', 'period2_from is after period2_to');

      const def = (args.definition as DefId | undefined) ?? 'canonical';
      if (!isDefId(def)) return err('invalid_definition', `Unknown definition: ${String(def)}`);

      const baseFilters = {
        region: args.region as string | undefined,
        carrier: args.carrier as string | undefined,
        segment: args.segment as string | undefined,
      };
      const all = loadOrders();
      const ordersP1 = applyFilters(all, { ...baseFilters, date_from: p1f, date_to: p1t });
      const ordersP2 = applyFilters(all, { ...baseFilters, date_from: p2f, date_to: p2t });

      if (ordersP1.length === 0)
        return err('no_data_after_filters', 'Period 1 has zero orders after filters.');
      if (ordersP2.length === 0)
        return err('no_data_after_filters', 'Period 2 has zero orders after filters.');

      const result = await runPanel({ ordersP1, ordersP2, def });
      return ok({
        definition_version: def === 'canonical' ? OTD_V1_0_0.version : `competing/${def}`,
        period1: { from: p1f, to: p1t, ...result.period1 },
        period2: { from: p2f, to: p2t, ...result.period2 },
        delta_pct: result.delta_pct,
        best_explanation: result.best_explanation,
        alternative_theories: result.alternative_theories,
        panel_notes: result.panel_notes,
      });
    },
  },
];

export async function callTool(
  name: string,
  args: Record<string, unknown>,
): Promise<CallResult> {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) return err('unknown_tool', `Tool not found: ${name}`);
  try {
    return await t.handler(args);
  } catch (e: unknown) {
    return err('handler_exception', e instanceof Error ? e.message : 'unknown');
  }
}
