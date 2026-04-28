import type { RescheduleReason } from './types';

export interface OtdConfig {
  version: string;
  reference_date_source: 'latest_committed' | 'original_promise' | 'sla_window' | 'carrier_handoff';
  max_customer_reschedules: number;
  customer_caused_reasons: ReadonlyArray<RescheduleReason>;
  partial_shipment_treatment: 'last_package_wins' | 'first_package_wins';
  weekend_days: ReadonlyArray<number>;
  order_cutoff_local: string;
}

export const OTD_V1_0_0: OtdConfig = {
  version: 'otd@v1.0.0',
  reference_date_source: 'latest_committed',
  max_customer_reschedules: 2,
  customer_caused_reasons: [
    'customer_no_show',
    'delivery_refused_by_customer',
    'wrong_address_provided_by_customer',
    'customer_requested_reschedule',
  ],
  partial_shipment_treatment: 'last_package_wins',
  weekend_days: [6, 7],
  order_cutoff_local: '17:00',
} as const;
