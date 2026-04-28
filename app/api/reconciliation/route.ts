import { NextResponse } from 'next/server';
import {
  OTD_V1_0_0,
  calculateOrderOutcome,
  calculateA,
  calculateB,
  calculateC,
  calculateD,
} from '@engine/index';
import { loadOrders } from '../../../data/dataset';

export async function GET() {
  const orders = loadOrders();
  const rows = orders.map((o) => {
    const canonical = calculateOrderOutcome(o, OTD_V1_0_0);
    return {
      order_id: o.order_id,
      region: o.region,
      carrier: o.carrier,
      segment: o.segment,
      committed: o.latest_committed_date,
      canonical: canonical.outcome,
      canonical_reason: canonical.reasons.join(',') || undefined,
      A: calculateA(o).outcome,
      B: calculateB(o).outcome,
      C: calculateC(o, OTD_V1_0_0).outcome,
      D: calculateD(o).outcome,
      reschedule_count: canonical.customer_caused_reschedule_count,
      actual_delivery_date: canonical.actual_delivery_date,
    };
  });

  const divergent = rows.filter((r) => {
    const set = new Set([r.canonical, r.A, r.B, r.C, r.D].filter((x) => x !== 'na'));
    return set.size > 1;
  });

  return NextResponse.json({
    definition_version: 'otd@v1.0.0',
    total: rows.length,
    divergent_count: divergent.length,
    rows,
  });
}
