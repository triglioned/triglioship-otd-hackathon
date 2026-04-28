import { describe, expect, it } from 'vitest';
import { calculateOrderOutcome } from '../src/calculator';
import { calculateD } from '../src/competing';
import { OTD_V1_0_0 } from '../src/config';
import type { Order, Package, RescheduleEvent } from '../src/types';

function makeOrder(overrides: Partial<Order> & Pick<Order, 'order_id' | 'latest_committed_date'>): Order {
  return {
    customer_id: 'C1',
    customer_country: 'US',
    customer_timezone: 'America/New_York',
    region: 'US-East',
    carrier: 'TestCarrier',
    segment: 'B2C',
    order_placed_at: '2026-04-01T10:00:00-04:00',
    original_promise_date: '2026-04-15',
    sla_business_days: null,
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

const customerNoShow: RescheduleEvent = {
  at: '2026-04-15T18:00:00-04:00',
  from_date: '2026-04-15',
  to_date: '2026-04-16',
  reason: 'customer_no_show',
};
const carrierStrike: RescheduleEvent = {
  at: '2026-04-15T18:00:00-04:00',
  from_date: '2026-04-15',
  to_date: '2026-04-16',
  reason: 'carrier_strike',
};
const wrongAddress: RescheduleEvent = {
  at: '2026-04-15T18:00:00-04:00',
  from_date: '2026-04-15',
  to_date: '2026-04-16',
  reason: 'wrong_address_provided_by_customer',
};

describe('OTD canonical v1.0.0 — boundary examples', () => {
  it('BE-001: delivered exactly on committed date at 23:59 customer-local → on_time', () => {
    const order = makeOrder({
      order_id: 'BE-001',
      latest_committed_date: '2026-04-15',
      packages: [
        { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-15T23:59:00-04:00' },
      ],
    });
    const r = calculateOrderOutcome(order, OTD_V1_0_0);
    expect(r.outcome).toBe('on_time');
    expect(r.actual_delivery_date).toBe('2026-04-15');
    expect(r.definition_version).toBe('otd@v1.0.0');
  });

  it('BE-002: delivered at 00:01 customer-local on day after committed → late', () => {
    const order = makeOrder({
      order_id: 'BE-002',
      latest_committed_date: '2026-04-15',
      packages: [
        { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-16T00:01:00-04:00' },
      ],
    });
    const r = calculateOrderOutcome(order, OTD_V1_0_0);
    expect(r.outcome).toBe('late');
    expect(r.actual_delivery_date).toBe('2026-04-16');
  });

  it('BE-003: 3-package order with last package late → late (last-package-wins)', () => {
    const packages: Package[] = [
      { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-15T10:00:00-04:00' },
      { package_id: 'P2', status: 'delivered', delivered_at: '2026-04-15T14:00:00-04:00' },
      { package_id: 'P3', status: 'delivered', delivered_at: '2026-04-16T09:00:00-04:00' },
    ];
    const order = makeOrder({
      order_id: 'BE-003',
      latest_committed_date: '2026-04-15',
      packages,
    });
    const r = calculateOrderOutcome(order, OTD_V1_0_0);
    expect(r.outcome).toBe('late');
    expect(r.actual_delivery_date).toBe('2026-04-16');
  });

  it('BE-004: customer no-show rescheduled twice (count = 2 = cap), delivered within new commit → on_time', () => {
    const order = makeOrder({
      order_id: 'BE-004',
      latest_committed_date: '2026-04-17',
      reschedules: [customerNoShow, customerNoShow],
      packages: [
        { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-17T15:00:00-04:00' },
      ],
    });
    const r = calculateOrderOutcome(order, OTD_V1_0_0);
    expect(r.outcome).toBe('on_time');
    expect(r.customer_caused_reschedule_count).toBe(2);
  });

  it('BE-005: customer no-show rescheduled three times (count = 3 > cap) → excluded', () => {
    const order = makeOrder({
      order_id: 'BE-005',
      latest_committed_date: '2026-04-18',
      reschedules: [customerNoShow, customerNoShow, customerNoShow],
      packages: [
        { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-18T15:00:00-04:00' },
      ],
    });
    const r = calculateOrderOutcome(order, OTD_V1_0_0);
    expect(r.outcome).toBe('excluded');
    expect(r.reasons).toContain('reschedule_cap_exceeded');
    expect(r.customer_caused_reschedule_count).toBe(3);
  });

  it('BE-007: customs delay 5 days (carrier handoff was on time) → late under canonical', () => {
    const order = makeOrder({
      order_id: 'BE-007',
      latest_committed_date: '2026-04-15',
      carrier_handoff_at: '2026-04-13T16:00:00-04:00',
      carrier_cutoff_at: '2026-04-13T18:00:00-04:00',
      packages: [
        { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-20T10:00:00-04:00' },
      ],
    });
    const canonical = calculateOrderOutcome(order, OTD_V1_0_0);
    expect(canonical.outcome).toBe('late');

    const dResult = calculateD(order);
    expect(dResult.outcome).toBe('on_time');
  });

  it('BE-008: wrong address (customer-caused, count = 1), delivered against new commit → on_time', () => {
    const order = makeOrder({
      order_id: 'BE-008',
      latest_committed_date: '2026-04-17',
      reschedules: [wrongAddress],
      packages: [
        { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-17T11:00:00-04:00' },
      ],
    });
    const r = calculateOrderOutcome(order, OTD_V1_0_0);
    expect(r.outcome).toBe('on_time');
    expect(r.customer_caused_reschedule_count).toBe(1);
  });

  it('BE-009: timezone normalization — 23:30 customer-local on committed, regardless of warehouse TZ → on_time', () => {
    const order = makeOrder({
      order_id: 'BE-009',
      customer_timezone: 'America/New_York',
      latest_committed_date: '2026-04-15',
      packages: [
        { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-16T03:30:00+00:00' },
      ],
    });
    const r = calculateOrderOutcome(order, OTD_V1_0_0);
    expect(r.actual_delivery_date).toBe('2026-04-15');
    expect(r.outcome).toBe('on_time');
  });

  it('BE-010: 2 customer-caused (= cap) + 1 carrier strike, delivered late → late (strike does not increment cap)', () => {
    const order = makeOrder({
      order_id: 'BE-010',
      latest_committed_date: '2026-04-17',
      reschedules: [customerNoShow, customerNoShow, carrierStrike],
      packages: [
        { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-19T10:00:00-04:00' },
      ],
    });
    const r = calculateOrderOutcome(order, OTD_V1_0_0);
    expect(r.outcome).toBe('late');
    expect(r.customer_caused_reschedule_count).toBe(2);
  });

  it('out-of-scope: internal_transfer → excluded with out_of_scope reason', () => {
    const order = makeOrder({
      order_id: 'OOS-1',
      classification: 'internal_transfer',
      latest_committed_date: '2026-04-15',
    });
    const r = calculateOrderOutcome(order, OTD_V1_0_0);
    expect(r.outcome).toBe('excluded');
    expect(r.reasons).toContain('out_of_scope');
  });

  it('pending: not all packages delivered → pending', () => {
    const order = makeOrder({
      order_id: 'PND-1',
      latest_committed_date: '2026-04-15',
      packages: [
        { package_id: 'P1', status: 'delivered', delivered_at: '2026-04-15T12:00:00-04:00' },
        { package_id: 'P2', status: 'in_transit', delivered_at: null },
      ],
    });
    const r = calculateOrderOutcome(order, OTD_V1_0_0);
    expect(r.outcome).toBe('pending');
  });
});
