import { DateTime } from 'luxon';
import { addBusinessDays, customerLocalDate, effectiveOrderDate } from './calendar';
import type { OtdConfig } from './config';
import { lastDeliveredAt } from './helpers';
import type { Order } from './types';

export type CompetingDefinitionId = 'A' | 'B' | 'C' | 'D';

export type CompetingOutcome = 'on_time' | 'late' | 'na' | 'pending';

export interface CompetingResult {
  definition_id: CompetingDefinitionId;
  definition_name: string;
  outcome: CompetingOutcome;
  reference_date: string | null;
  reason?: string;
}

const DEF_NAMES: Record<CompetingDefinitionId, string> = {
  A: 'Original Promise Date',
  B: 'Latest Committed Date',
  C: 'Contractual SLA Window',
  D: 'Carrier Handoff On-Time',
};

export function calculateA(order: Order): CompetingResult {
  const lastTs = lastDeliveredAt(order);
  if (lastTs === null) {
    return {
      definition_id: 'A',
      definition_name: DEF_NAMES.A,
      outcome: 'pending',
      reference_date: order.original_promise_date,
    };
  }
  const actualLocal = customerLocalDate(lastTs, order.customer_timezone);
  return {
    definition_id: 'A',
    definition_name: DEF_NAMES.A,
    outcome: actualLocal <= order.original_promise_date ? 'on_time' : 'late',
    reference_date: order.original_promise_date,
  };
}

export function calculateB(order: Order): CompetingResult {
  const lastTs = lastDeliveredAt(order);
  if (lastTs === null) {
    return {
      definition_id: 'B',
      definition_name: DEF_NAMES.B,
      outcome: 'pending',
      reference_date: order.latest_committed_date,
    };
  }
  const actualLocal = customerLocalDate(lastTs, order.customer_timezone);
  return {
    definition_id: 'B',
    definition_name: DEF_NAMES.B,
    outcome: actualLocal <= order.latest_committed_date ? 'on_time' : 'late',
    reference_date: order.latest_committed_date,
  };
}

export function calculateC(order: Order, config: OtdConfig): CompetingResult {
  if (order.sla_business_days === null) {
    return {
      definition_id: 'C',
      definition_name: DEF_NAMES.C,
      outcome: 'na',
      reference_date: null,
      reason: 'no_sla_on_order',
    };
  }
  const effOrder = effectiveOrderDate(
    order.order_placed_at,
    order.customer_timezone,
    config.order_cutoff_local,
    order.customer_country,
    config.weekend_days,
  );
  const target = addBusinessDays(
    effOrder,
    order.sla_business_days,
    order.customer_country,
    config.weekend_days,
  );
  const lastTs = lastDeliveredAt(order);
  if (lastTs === null) {
    return {
      definition_id: 'C',
      definition_name: DEF_NAMES.C,
      outcome: 'pending',
      reference_date: target,
    };
  }
  const actualLocal = customerLocalDate(lastTs, order.customer_timezone);
  return {
    definition_id: 'C',
    definition_name: DEF_NAMES.C,
    outcome: actualLocal <= target ? 'on_time' : 'late',
    reference_date: target,
  };
}

export function calculateD(order: Order): CompetingResult {
  if (order.carrier_handoff_at === null || order.carrier_cutoff_at === null) {
    return {
      definition_id: 'D',
      definition_name: DEF_NAMES.D,
      outcome: 'na',
      reference_date: null,
      reason: 'missing_carrier_timestamps',
    };
  }
  const handoff = DateTime.fromISO(order.carrier_handoff_at);
  const cutoff = DateTime.fromISO(order.carrier_cutoff_at);
  return {
    definition_id: 'D',
    definition_name: DEF_NAMES.D,
    outcome: handoff <= cutoff ? 'on_time' : 'late',
    reference_date: customerLocalDate(order.carrier_cutoff_at, order.customer_timezone),
  };
}

export function calculateAllCompeting(order: Order, config: OtdConfig): CompetingResult[] {
  return [calculateA(order), calculateB(order), calculateC(order, config), calculateD(order)];
}
