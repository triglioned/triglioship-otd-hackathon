import type { OtdConfig } from './config';
import { customerLocalDate } from './calendar';
import { customerCausedRescheduleCount, lastDeliveredAt } from './helpers';
import type { MetricBreakdown, MetricResult, Order, OrderOutcomeResult } from './types';

export function isInScope(order: Order): boolean {
  if (order.classification === 'internal_transfer') return false;
  if (order.cancelled_before_dispatch) return false;
  return true;
}

export function calculateOrderOutcome(order: Order, config: OtdConfig): OrderOutcomeResult {
  if (!isInScope(order)) {
    return {
      order_id: order.order_id,
      outcome: 'excluded',
      reference_date: null,
      actual_delivery_date: null,
      customer_caused_reschedule_count: 0,
      reasons: ['out_of_scope'],
      definition_version: config.version,
    };
  }

  const ccCount = customerCausedRescheduleCount(order, config.customer_caused_reasons);

  if (ccCount > config.max_customer_reschedules) {
    return {
      order_id: order.order_id,
      outcome: 'excluded',
      reference_date: order.latest_committed_date,
      actual_delivery_date: null,
      customer_caused_reschedule_count: ccCount,
      reasons: ['reschedule_cap_exceeded'],
      definition_version: config.version,
    };
  }

  const lastTs = lastDeliveredAt(order);
  if (lastTs === null) {
    return {
      order_id: order.order_id,
      outcome: 'pending',
      reference_date: order.latest_committed_date,
      actual_delivery_date: null,
      customer_caused_reschedule_count: ccCount,
      reasons: ['not_all_packages_delivered'],
      definition_version: config.version,
    };
  }

  const actualLocal = customerLocalDate(lastTs, order.customer_timezone);
  const refDate = order.latest_committed_date;

  return {
    order_id: order.order_id,
    outcome: actualLocal <= refDate ? 'on_time' : 'late',
    reference_date: refDate,
    actual_delivery_date: actualLocal,
    customer_caused_reschedule_count: ccCount,
    reasons: [],
    definition_version: config.version,
  };
}

export function calculateMetric(orders: ReadonlyArray<Order>, config: OtdConfig): MetricResult {
  const outcomes = orders.map((o) => calculateOrderOutcome(o, config));
  const breakdown: MetricBreakdown = { on_time: 0, late: 0, excluded: 0, pending: 0 };
  for (const r of outcomes) breakdown[r.outcome]++;

  const denominator = breakdown.on_time + breakdown.late;
  const numerator = breakdown.on_time;
  const value_pct = denominator === 0 ? null : (numerator / denominator) * 100;

  return {
    definition_version: config.version,
    numerator,
    denominator,
    value_pct,
    breakdown,
  };
}
