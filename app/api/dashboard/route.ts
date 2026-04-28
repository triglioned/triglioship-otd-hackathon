import { NextRequest, NextResponse } from 'next/server';
import { DateTime } from 'luxon';
import {
  OTD_V1_0_0,
  calculateOrderOutcome,
  calculateA,
  calculateB,
  calculateC,
  calculateD,
  redactCustomerId,
} from '@engine/index';
import type { Order } from '@engine/types';
import { loadOrders } from '../../../data/dataset';

type DefId = 'canonical' | 'A' | 'B' | 'C' | 'D';

const DEF_LABELS: Record<DefId, string> = {
  canonical: 'Latest committed date · with reschedule cap',
  A: 'Original promise date',
  B: 'Latest committed date',
  C: 'Contractual SLA window',
  D: 'Carrier handoff on-time',
};

interface RollupRow {
  key: string;
  total: number;
  on_time: number;
  late: number;
  excluded: number;
  pending: number;
  na: number;
  otd_pct: number | null;
}

interface SeriesPoint {
  week: string;
  label: string;
  total: number;
  on_time: number;
  late: number;
  otd_pct: number | null;
}

function applyFilters(orders: Order[], params: URLSearchParams): Order[] {
  const region = params.get('region');
  const carrier = params.get('carrier');
  const segment = params.get('segment');
  const dateFrom = params.get('dateFrom');
  const dateTo = params.get('dateTo');
  return orders.filter((o) => {
    if (region && region !== 'all' && o.region !== region) return false;
    if (carrier && carrier !== 'all' && o.carrier !== carrier) return false;
    if (segment && segment !== 'all' && o.segment !== segment) return false;
    if (dateFrom && o.latest_committed_date < dateFrom) return false;
    if (dateTo && o.latest_committed_date > dateTo) return false;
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

function emptyRow(key: string): RollupRow {
  return { key, total: 0, on_time: 0, late: 0, excluded: 0, pending: 0, na: 0, otd_pct: null };
}

function tally(row: RollupRow, outcome: string): void {
  row.total++;
  if (outcome === 'on_time') row.on_time++;
  else if (outcome === 'late') row.late++;
  else if (outcome === 'excluded') row.excluded++;
  else if (outcome === 'pending') row.pending++;
  else if (outcome === 'na') row.na++;
}

function finalizePct(row: RollupRow): void {
  const denom = row.on_time + row.late;
  row.otd_pct = denom === 0 ? null : (row.on_time / denom) * 100;
}

function rollupBy(
  orders: Order[],
  keyFn: (o: Order) => string,
  def: DefId,
): RollupRow[] {
  const map = new Map<string, RollupRow>();
  for (const o of orders) {
    const k = keyFn(o);
    const row = map.get(k) ?? emptyRow(k);
    tally(row, outcomeFor(o, def));
    map.set(k, row);
  }
  for (const row of map.values()) finalizePct(row);
  return Array.from(map.values()).sort((a, b) => b.total - a.total);
}

function buildSeries(orders: Order[], def: DefId): SeriesPoint[] {
  const map = new Map<string, SeriesPoint>();
  for (const o of orders) {
    const dt = DateTime.fromISO(o.latest_committed_date);
    const key = `${dt.weekYear}-W${String(dt.weekNumber).padStart(2, '0')}`;
    const point = map.get(key) ?? {
      week: key,
      label: dt.startOf('week').toFormat('MMM d'),
      total: 0,
      on_time: 0,
      late: 0,
      otd_pct: null,
    };
    point.total++;
    const outcome = outcomeFor(o, def);
    if (outcome === 'on_time') point.on_time++;
    else if (outcome === 'late') point.late++;
    map.set(key, point);
  }
  for (const p of map.values()) {
    const denom = p.on_time + p.late;
    p.otd_pct = denom === 0 ? null : (p.on_time / denom) * 100;
  }
  return Array.from(map.values()).sort((a, b) => a.week.localeCompare(b.week));
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const def = (params.get('definition') ?? 'canonical') as DefId;
  if (!(def in DEF_LABELS)) {
    return NextResponse.json({ error: 'invalid definition' }, { status: 400 });
  }

  const all = loadOrders();
  const filtered = applyFilters(all, params);

  const total = emptyRow('__all__');
  for (const o of filtered) tally(total, outcomeFor(o, def));
  finalizePct(total);

  const dataset_min_date = all
    .map((o) => o.latest_committed_date)
    .reduce((a, b) => (a < b ? a : b), '9999-99-99');
  const dataset_max_date = all
    .map((o) => o.latest_committed_date)
    .reduce((a, b) => (a > b ? a : b), '');

  return NextResponse.json({
    definition: def,
    definition_label: DEF_LABELS[def],
    metric: total,
    series: buildSeries(filtered, def),
    rollups: {
      region: rollupBy(filtered, (o) => o.region, def),
      carrier: rollupBy(filtered, (o) => o.carrier, def),
      segment: rollupBy(filtered, (o) => o.segment, def),
      customer: rollupBy(filtered, (o) => redactCustomerId(o.customer_id), def).slice(0, 10),
    },
    filters: {
      region: params.get('region') ?? 'all',
      carrier: params.get('carrier') ?? 'all',
      segment: params.get('segment') ?? 'all',
      definition: def,
      dateFrom: params.get('dateFrom') ?? '',
      dateTo: params.get('dateTo') ?? '',
    },
    options: {
      regions: Array.from(new Set(all.map((o) => o.region))).sort(),
      carriers: Array.from(new Set(all.map((o) => o.carrier))).sort(),
      segments: ['B2B', 'B2C'],
      definitions: ['canonical', 'A', 'B', 'C', 'D'],
      dataset_min_date,
      dataset_max_date,
    },
    counts: {
      total_in_dataset: all.length,
      total_after_filters: filtered.length,
    },
  });
}
