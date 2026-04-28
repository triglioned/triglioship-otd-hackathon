import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
const isoDateTime = z.string().datetime({ offset: true });

export const RescheduleReason = z.enum([
  'customer_no_show',
  'delivery_refused_by_customer',
  'wrong_address_provided_by_customer',
  'customer_requested_reschedule',
  'carrier_strike',
  'weather',
  'customs',
  'ops_capacity',
  'other_non_customer',
]);
export type RescheduleReason = z.infer<typeof RescheduleReason>;

export const RescheduleEvent = z.object({
  at: isoDateTime,
  from_date: isoDate,
  to_date: isoDate,
  reason: RescheduleReason,
});
export type RescheduleEvent = z.infer<typeof RescheduleEvent>;

export const DeliveryStatus = z.enum(['delivered', 'in_transit', 'failed', 'returned']);
export type DeliveryStatus = z.infer<typeof DeliveryStatus>;

export const Package = z.object({
  package_id: z.string().min(1),
  status: DeliveryStatus,
  delivered_at: isoDateTime.nullable(),
});
export type Package = z.infer<typeof Package>;

export const OrderClassification = z.enum(['customer_order', 'internal_transfer']);
export type OrderClassification = z.infer<typeof OrderClassification>;

export const CustomerSegment = z.enum(['B2B', 'B2C']);
export type CustomerSegment = z.infer<typeof CustomerSegment>;

export const Order = z.object({
  order_id: z.string().min(1),
  customer_id: z.string().min(1),
  customer_country: z.string().length(2),
  customer_timezone: z.string().min(1),
  region: z.string().min(1),
  carrier: z.string().min(1),
  segment: CustomerSegment,
  order_placed_at: isoDateTime,
  original_promise_date: isoDate,
  latest_committed_date: isoDate,
  sla_business_days: z.number().int().nonnegative().nullable(),
  carrier_handoff_at: isoDateTime.nullable(),
  carrier_cutoff_at: isoDateTime.nullable(),
  packages: z.array(Package).min(1),
  reschedules: z.array(RescheduleEvent),
  classification: OrderClassification,
  cancelled_before_dispatch: z.boolean(),
});
export type Order = z.infer<typeof Order>;

export const Outcome = z.enum(['on_time', 'late', 'excluded', 'pending']);
export type Outcome = z.infer<typeof Outcome>;

export interface OrderOutcomeResult {
  order_id: string;
  outcome: Outcome;
  reference_date: string | null;
  actual_delivery_date: string | null;
  customer_caused_reschedule_count: number;
  reasons: string[];
  definition_version: string;
}

export interface MetricBreakdown {
  on_time: number;
  late: number;
  excluded: number;
  pending: number;
}

export interface MetricResult {
  definition_version: string;
  numerator: number;
  denominator: number;
  value_pct: number | null;
  breakdown: MetricBreakdown;
}
