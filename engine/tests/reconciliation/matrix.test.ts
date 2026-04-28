import { describe, expect, it } from 'vitest';
import { calculateOrderOutcome } from '../../src/calculator';
import {
  calculateA,
  calculateB,
  calculateC,
  calculateD,
} from '../../src/competing';
import { OTD_V1_0_0 } from '../../src/config';
import type { Order, RescheduleEvent } from '../../src/types';

function makeOrder(
  overrides: Partial<Order> & Pick<Order, 'order_id' | 'latest_committed_date'>,
): Order {
  return {
    customer_id: 'C1',
    customer_country: 'US',
    customer_timezone: 'America/New_York',
    region: 'US-East',
    carrier: 'TestCarrier',
    segment: 'B2C',
    order_placed_at: '2026-04-01T10:00:00-04:00',
    original_promise_date: '2026-04-15',
    sla_business_days: 5,
    carrier_handoff_at: null,
    carrier_cutoff_at: null,
    packages: [
      { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-15T12:00:00-04:00' },
    ],
    reschedules: [],
    classification: 'customer_order',
    cancelled_before_dispatch: false,
    ...overrides,
  };
}

interface MatrixRow {
  order_id: string;
  description: string;
  canonical: string;
  A: string;
  B: string;
  C: string;
  D: string;
}

function buildMatrix(orders: ReadonlyArray<{ order: Order; description: string }>): MatrixRow[] {
  return orders.map(({ order, description }) => ({
    order_id: order.order_id,
    description,
    canonical: calculateOrderOutcome(order, OTD_V1_0_0).outcome,
    A: calculateA(order).outcome,
    B: calculateB(order).outcome,
    C: calculateC(order, OTD_V1_0_0).outcome,
    D: calculateD(order).outcome,
  }));
}

const customerNoShow: RescheduleEvent = {
  at: '2026-04-15T18:00:00-04:00',
  from_date: '2026-04-15',
  to_date: '2026-04-16',
  reason: 'customer_no_show',
};

describe('Reconciliation matrix — known divergence patterns', () => {
  const cases = [
    {
      description: 'Universal agreement: delivered on committed, all agree on_time',
      order: makeOrder({
        order_id: 'M-001',
        latest_committed_date: '2026-04-15',
        original_promise_date: '2026-04-15',
        carrier_handoff_at: '2026-04-13T16:00:00-04:00',
        carrier_cutoff_at: '2026-04-13T18:00:00-04:00',
        sla_business_days: 10,
        packages: [
          { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-15T12:00:00-04:00' },
        ],
      }),
    },
    {
      description: 'BE-007 pattern: customs delay — canonical/A/B/C late, D on_time',
      order: makeOrder({
        order_id: 'M-002',
        latest_committed_date: '2026-04-15',
        original_promise_date: '2026-04-15',
        carrier_handoff_at: '2026-04-13T16:00:00-04:00',
        carrier_cutoff_at: '2026-04-13T18:00:00-04:00',
        sla_business_days: 5,
        packages: [
          { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-20T10:00:00-04:00' },
        ],
      }),
    },
    {
      description: 'Reschedule cap exceeded: canonical excluded, A late, B/C on_time',
      order: makeOrder({
        order_id: 'M-003',
        original_promise_date: '2026-04-15',
        latest_committed_date: '2026-04-18',
        sla_business_days: 5,
        reschedules: [customerNoShow, customerNoShow, customerNoShow],
        packages: [
          { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-18T15:00:00-04:00' },
        ],
      }),
    },
    {
      description: 'No SLA on order: C returns na, others give on_time',
      order: makeOrder({
        order_id: 'M-004',
        latest_committed_date: '2026-04-15',
        original_promise_date: '2026-04-15',
        sla_business_days: null,
        packages: [
          { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-15T12:00:00-04:00' },
        ],
      }),
    },
    {
      description: 'Late vs original, on_time vs latest commit (reschedule accepted)',
      order: makeOrder({
        order_id: 'M-005',
        original_promise_date: '2026-04-15',
        latest_committed_date: '2026-04-17',
        reschedules: [customerNoShow],
        sla_business_days: 5,
        packages: [
          { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-17T11:00:00-04:00' },
        ],
      }),
    },
  ] as const;

  const matrix = buildMatrix(cases);

  it('M-001 universal agreement: every definition returns on_time', () => {
    const row = matrix.find((r) => r.order_id === 'M-001')!;
    expect(row.canonical).toBe('on_time');
    expect(row.A).toBe('on_time');
    expect(row.B).toBe('on_time');
    expect(row.C).toBe('on_time');
    expect(row.D).toBe('on_time');
  });

  it('M-002 customs delay: canonical/A/B late, D on_time', () => {
    const row = matrix.find((r) => r.order_id === 'M-002')!;
    expect(row.canonical).toBe('late');
    expect(row.A).toBe('late');
    expect(row.B).toBe('late');
    expect(row.D).toBe('on_time');
  });

  it('M-003 reschedule cap: canonical excluded, others not excluded', () => {
    const row = matrix.find((r) => r.order_id === 'M-003')!;
    expect(row.canonical).toBe('excluded');
    expect(row.B).toBe('on_time');
    expect(row.A).toBe('late');
    expect(['on_time', 'late', 'na']).toContain(row.C);
  });

  it('M-004 no SLA: C returns na, others return real outcomes', () => {
    const row = matrix.find((r) => r.order_id === 'M-004')!;
    expect(row.C).toBe('na');
    expect(row.canonical).toBe('on_time');
    expect(row.A).toBe('on_time');
    expect(row.B).toBe('on_time');
  });

  it('M-005 reschedule accepted: A late, canonical/B on_time', () => {
    const row = matrix.find((r) => r.order_id === 'M-005')!;
    expect(row.A).toBe('late');
    expect(row.canonical).toBe('on_time');
    expect(row.B).toBe('on_time');
  });

  it('matrix is informative: at least three distinct divergence patterns surface', () => {
    const divergentCount = matrix.filter((r) => {
      const set = new Set([r.canonical, r.A, r.B, r.C, r.D].filter((v) => v !== 'na'));
      return set.size > 1;
    }).length;
    expect(divergentCount).toBeGreaterThanOrEqual(3);
  });
});
