import { DateTime } from 'luxon';
import type { Order, RescheduleEvent } from '../../engine/src/types';

interface QuickOrder {
  id: string;
  customer: string;
  region: string;
  country: string;
  tz: string;
  carrier: string;
  segment: 'B2B' | 'B2C';
  committed: string;
  delivered: string | null;
  ccReschedules?: number;
  carrierStrike?: number;
  internal?: boolean;
  cancelled?: boolean;
  packages?: number;
  lastPkgDelayDays?: number;
  slaDays?: number | null;
  carrierHandoffOnTime?: boolean;
}

const NO_SHOW: Omit<RescheduleEvent, 'at' | 'from_date' | 'to_date'> = { reason: 'customer_no_show' };
const STRIKE: Omit<RescheduleEvent, 'at' | 'from_date' | 'to_date'> = { reason: 'carrier_strike' };

function build(q: QuickOrder): Order {
  const pkgCount = q.packages ?? 1;
  const packages = Array.from({ length: pkgCount }).map((_, i) => {
    const isLast = i === pkgCount - 1;
    if (q.delivered === null) {
      return {
        package_id: `${q.id}-P${i + 1}`,
        status: 'in_transit' as const,
        delivered_at: null,
      };
    }
    let ts = q.delivered;
    if (isLast && q.lastPkgDelayDays && q.lastPkgDelayDays > 0) {
      ts = DateTime.fromISO(q.delivered).plus({ days: q.lastPkgDelayDays }).toISO()!;
    }
    return {
      package_id: `${q.id}-P${i + 1}`,
      status: 'delivered' as const,
      delivered_at: ts,
    };
  });

  const reschedules: RescheduleEvent[] = [];
  for (let i = 0; i < (q.ccReschedules ?? 0); i++) {
    reschedules.push({
      at: `${q.committed}T18:00:00+00:00`,
      from_date: q.committed,
      to_date: q.committed,
      ...NO_SHOW,
    });
  }
  for (let i = 0; i < (q.carrierStrike ?? 0); i++) {
    reschedules.push({
      at: `${q.committed}T18:00:00+00:00`,
      from_date: q.committed,
      to_date: q.committed,
      ...STRIKE,
    });
  }

  return {
    order_id: q.id,
    customer_id: q.customer,
    customer_country: q.country,
    customer_timezone: q.tz,
    region: q.region,
    carrier: q.carrier,
    segment: q.segment,
    order_placed_at: '2026-04-01T10:00:00+00:00',
    original_promise_date: q.committed,
    latest_committed_date: q.committed,
    sla_business_days: q.slaDays === undefined ? 5 : q.slaDays,
    carrier_handoff_at:
      q.carrierHandoffOnTime === undefined ? null : '2026-04-13T16:00:00+00:00',
    carrier_cutoff_at:
      q.carrierHandoffOnTime === undefined
        ? null
        : q.carrierHandoffOnTime
          ? '2026-04-13T18:00:00+00:00'
          : '2026-04-13T15:00:00+00:00',
    packages,
    reschedules,
    classification: q.internal ? 'internal_transfer' : 'customer_order',
    cancelled_before_dispatch: q.cancelled ?? false,
  };
}

const RAW: QuickOrder[] = [
  // US-East — TriglioExpress (in-house) — B2C
  { id: 'ORD-0001', customer: 'CUST-100', region: 'US-East', country: 'US', tz: 'America/New_York', carrier: 'TriglioExpress', segment: 'B2C', committed: '2026-04-15', delivered: '2026-04-15T18:00:00-04:00' },
  { id: 'ORD-0002', customer: 'CUST-100', region: 'US-East', country: 'US', tz: 'America/New_York', carrier: 'TriglioExpress', segment: 'B2C', committed: '2026-04-16', delivered: '2026-04-17T10:00:00-04:00' },
  { id: 'ORD-0003', customer: 'CUST-101', region: 'US-East', country: 'US', tz: 'America/New_York', carrier: 'FedEx',          segment: 'B2C', committed: '2026-04-17', delivered: '2026-04-17T20:00:00-04:00' },
  { id: 'ORD-0004', customer: 'CUST-102', region: 'US-East', country: 'US', tz: 'America/New_York', carrier: 'FedEx',          segment: 'B2C', committed: '2026-04-18', delivered: '2026-04-18T11:00:00-04:00', ccReschedules: 1 },
  { id: 'ORD-0005', customer: 'CUST-103', region: 'US-East', country: 'US', tz: 'America/New_York', carrier: 'FedEx',          segment: 'B2C', committed: '2026-04-15', delivered: '2026-04-19T11:00:00-04:00', ccReschedules: 3 },

  // US-West
  { id: 'ORD-0006', customer: 'CUST-110', region: 'US-West', country: 'US', tz: 'America/Los_Angeles', carrier: 'TriglioExpress', segment: 'B2B', committed: '2026-04-15', delivered: '2026-04-15T22:00:00-07:00', slaDays: 7 },
  { id: 'ORD-0007', customer: 'CUST-111', region: 'US-West', country: 'US', tz: 'America/Los_Angeles', carrier: 'UPS',            segment: 'B2B', committed: '2026-04-16', delivered: '2026-04-16T16:00:00-07:00', slaDays: 7 },
  { id: 'ORD-0008', customer: 'CUST-111', region: 'US-West', country: 'US', tz: 'America/Los_Angeles', carrier: 'UPS',            segment: 'B2B', committed: '2026-04-17', delivered: '2026-04-18T09:00:00-07:00', carrierStrike: 1 },
  { id: 'ORD-0009', customer: 'CUST-112', region: 'US-West', country: 'US', tz: 'America/Los_Angeles', carrier: 'UPS',            segment: 'B2C', committed: '2026-04-15', delivered: null },
  { id: 'ORD-0010', customer: 'CUST-113', region: 'US-West', country: 'US', tz: 'America/Los_Angeles', carrier: 'FedEx',          segment: 'B2C', committed: '2026-04-15', delivered: '2026-04-15T17:00:00-07:00', packages: 3, lastPkgDelayDays: 1 },

  // IT-North
  { id: 'ORD-0011', customer: 'CUST-200', region: 'IT-North', country: 'IT', tz: 'Europe/Rome', carrier: 'BRT',            segment: 'B2B', committed: '2026-04-14', delivered: '2026-04-14T11:00:00+02:00' },
  { id: 'ORD-0012', customer: 'CUST-200', region: 'IT-North', country: 'IT', tz: 'Europe/Rome', carrier: 'BRT',            segment: 'B2B', committed: '2026-04-15', delivered: '2026-04-15T15:00:00+02:00' },
  { id: 'ORD-0013', customer: 'CUST-201', region: 'IT-North', country: 'IT', tz: 'Europe/Rome', carrier: 'BRT',            segment: 'B2C', committed: '2026-04-16', delivered: '2026-04-17T10:00:00+02:00' },
  { id: 'ORD-0014', customer: 'CUST-202', region: 'IT-North', country: 'IT', tz: 'Europe/Rome', carrier: 'TriglioExpress', segment: 'B2C', committed: '2026-04-17', delivered: '2026-04-17T18:00:00+02:00', ccReschedules: 2 },
  { id: 'ORD-0015', customer: 'CUST-203', region: 'IT-North', country: 'IT', tz: 'Europe/Rome', carrier: 'TriglioExpress', segment: 'B2C', committed: '2026-04-18', delivered: '2026-04-22T18:00:00+02:00', ccReschedules: 4 },

  // DE
  { id: 'ORD-0016', customer: 'CUST-300', region: 'DE',        country: 'DE', tz: 'Europe/Berlin', carrier: 'DHL',            segment: 'B2B', committed: '2026-04-15', delivered: '2026-04-15T16:00:00+02:00' },
  { id: 'ORD-0017', customer: 'CUST-301', region: 'DE',        country: 'DE', tz: 'Europe/Berlin', carrier: 'DHL',            segment: 'B2B', committed: '2026-04-16', delivered: '2026-04-16T10:00:00+02:00', carrierHandoffOnTime: true },
  { id: 'ORD-0018', customer: 'CUST-301', region: 'DE',        country: 'DE', tz: 'Europe/Berlin', carrier: 'DHL',            segment: 'B2C', committed: '2026-04-17', delivered: '2026-04-19T10:00:00+02:00', carrierHandoffOnTime: true },
  { id: 'ORD-0019', customer: 'CUST-302', region: 'DE',        country: 'DE', tz: 'Europe/Berlin', carrier: 'TriglioExpress', segment: 'B2C', committed: '2026-04-15', delivered: '2026-04-15T20:00:00+02:00' },

  // GB
  { id: 'ORD-0020', customer: 'CUST-400', region: 'GB',        country: 'GB', tz: 'Europe/London', carrier: 'DHL',            segment: 'B2B', committed: '2026-04-15', delivered: '2026-04-15T17:00:00+01:00' },
  { id: 'ORD-0021', customer: 'CUST-401', region: 'GB',        country: 'GB', tz: 'Europe/London', carrier: 'DHL',            segment: 'B2C', committed: '2026-04-16', delivered: '2026-04-17T11:00:00+01:00' },
  { id: 'ORD-0022', customer: 'CUST-401', region: 'GB',        country: 'GB', tz: 'Europe/London', carrier: 'DHL',            segment: 'B2C', committed: '2026-04-17', delivered: null },
  { id: 'ORD-0023', customer: 'CUST-402', region: 'GB',        country: 'GB', tz: 'Europe/London', carrier: 'UPS',            segment: 'B2C', committed: '2026-04-18', delivered: '2026-04-18T22:00:00+01:00', ccReschedules: 1 },

  // Edge: internal transfer + cancelled
  { id: 'ORD-0024', customer: 'CUST-999', region: 'US-East',  country: 'US', tz: 'America/New_York', carrier: 'TriglioExpress', segment: 'B2B', committed: '2026-04-15', delivered: '2026-04-15T10:00:00-04:00', internal: true },
  { id: 'ORD-0025', customer: 'CUST-104', region: 'US-East',  country: 'US', tz: 'America/New_York', carrier: 'FedEx',          segment: 'B2C', committed: '2026-04-15', delivered: null, cancelled: true },
];

export const SEED_ORDERS: Order[] = RAW.map(build);
