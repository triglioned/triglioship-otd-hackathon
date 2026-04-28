import type { Order, RescheduleReason } from './types';

export function lastDeliveredAt(order: Order): string | null {
  const allDelivered = order.packages.every(
    (p) => p.status === 'delivered' && p.delivered_at !== null,
  );
  if (!allDelivered) return null;
  const timestamps = order.packages
    .map((p) => p.delivered_at)
    .filter((ts): ts is string => ts !== null)
    .sort();
  return timestamps.at(-1) ?? null;
}

export function customerCausedRescheduleCount(
  order: Order,
  customerCausedReasons: ReadonlyArray<RescheduleReason>,
): number {
  return order.reschedules.filter((r) => customerCausedReasons.includes(r.reason)).length;
}
