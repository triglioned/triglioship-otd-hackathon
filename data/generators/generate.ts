import * as fs from 'node:fs';
import * as path from 'node:path';
import { DateTime } from 'luxon';
import type { Order, Package, RescheduleEvent, RescheduleReason } from '../../engine/src/types';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const REGIONS = [
  { region: 'US-East', country: 'US', tz: 'America/New_York' },
  { region: 'US-West', country: 'US', tz: 'America/Los_Angeles' },
  { region: 'IT-North', country: 'IT', tz: 'Europe/Rome' },
  { region: 'DE', country: 'DE', tz: 'Europe/Berlin' },
  { region: 'GB', country: 'GB', tz: 'Europe/London' },
  { region: 'FR', country: 'FR', tz: 'Europe/Paris' },
] as const;

const CARRIERS = ['TriglioExpress', 'FedEx', 'UPS', 'DHL', 'BRT'] as const;

const CC_REASONS: RescheduleReason[] = [
  'customer_no_show',
  'delivery_refused_by_customer',
  'wrong_address_provided_by_customer',
  'customer_requested_reschedule',
];
const NON_CC_REASONS: RescheduleReason[] = ['carrier_strike', 'weather', 'customs', 'ops_capacity'];

function pick<T>(r: () => number, arr: ReadonlyArray<T>): T {
  return arr[Math.floor(r() * arr.length)]!;
}

function generate(n: number, seed = 42): Order[] {
  const r = rng(seed);
  const start = DateTime.fromISO('2026-01-01', { zone: 'utc' });
  const end = DateTime.fromISO('2026-04-28', { zone: 'utc' });
  const totalDays = Math.floor(end.diff(start, 'days').days);

  const orders: Order[] = [];
  for (let i = 0; i < n; i++) {
    const region = pick(r, REGIONS);
    const segment = r() < 0.4 ? 'B2B' : 'B2C';
    const carrier = pick(r, CARRIERS);
    const custIdx = Math.floor(r() * 12);
    const customer_id = `CUST-${region.region.replace('-', '')}-${segment}-${String(custIdx).padStart(2, '0')}`;

    const orderDayOffset = Math.floor(r() * totalDays);
    const orderBaseDate = DateTime.fromObject(
      { year: start.year, month: start.month, day: start.day },
      { zone: region.tz },
    ).plus({ days: orderDayOffset });
    const orderHour = Math.floor(r() * 24);
    const orderMin = Math.floor(r() * 60);
    const orderDate = orderBaseDate.set({ hour: orderHour, minute: orderMin, second: 0 });
    const order_placed_at = orderDate.toISO()!;

    const baseSlaDays = segment === 'B2B' ? 5 : 3 + Math.floor(r() * 5);
    const original_promise_date = orderBaseDate
      .plus({ days: baseSlaDays + Math.floor(r() * 2) })
      .toFormat('yyyy-LL-dd');

    const reschedules: RescheduleEvent[] = [];
    let extraDays = 0;
    let ccCount = 0;

    const rDie = r();
    if (rDie < 0.05) {
      const count = 3 + Math.floor(r() * 2);
      for (let j = 0; j < count; j++) {
        reschedules.push({
          at: orderBaseDate.plus({ days: baseSlaDays + j }).toISO()!,
          from_date: orderBaseDate.plus({ days: baseSlaDays + j - 1 }).toFormat('yyyy-LL-dd'),
          to_date: orderBaseDate.plus({ days: baseSlaDays + j }).toFormat('yyyy-LL-dd'),
          reason: pick(r, CC_REASONS),
        });
        ccCount++;
        extraDays++;
      }
    } else if (rDie < 0.2) {
      const count = 1 + Math.floor(r() * 2);
      for (let j = 0; j < count; j++) {
        reschedules.push({
          at: orderBaseDate.plus({ days: baseSlaDays + j }).toISO()!,
          from_date: orderBaseDate.plus({ days: baseSlaDays + j - 1 }).toFormat('yyyy-LL-dd'),
          to_date: orderBaseDate.plus({ days: baseSlaDays + j }).toFormat('yyyy-LL-dd'),
          reason: pick(r, CC_REASONS),
        });
        ccCount++;
        extraDays++;
      }
    } else if (rDie < 0.3) {
      reschedules.push({
        at: orderBaseDate.plus({ days: baseSlaDays }).toISO()!,
        from_date: original_promise_date,
        to_date: orderBaseDate.plus({ days: baseSlaDays + 1 }).toFormat('yyyy-LL-dd'),
        reason: pick(r, NON_CC_REASONS),
      });
      extraDays++;
    }

    const latest_committed_date = orderBaseDate
      .plus({ days: baseSlaDays + extraDays })
      .toFormat('yyyy-LL-dd');

    const isPending = orderDayOffset > totalDays - 4 && r() < 0.6;

    let actualOffset: number;
    if (ccCount > 2) {
      actualOffset = 1 + Math.floor(r() * 5);
    } else if (r() < 0.18) {
      actualOffset = 1 + Math.floor(r() * 4);
    } else {
      actualOffset = -Math.floor(r() * 3);
    }
    const deliveredBaseDate = DateTime.fromObject(
      DateTime.fromISO(latest_committed_date).toObject(),
      { zone: region.tz },
    )
      .plus({ days: actualOffset })
      .set({ hour: 8 + Math.floor(r() * 14), minute: Math.floor(r() * 60) });
    const delivered_at_iso = deliveredBaseDate.toISO();

    const pkgCount = r() < 0.2 ? 2 + Math.floor(r() * 2) : 1;
    const packages: Package[] = [];
    for (let p = 0; p < pkgCount; p++) {
      if (isPending) {
        packages.push({
          package_id: `ORD-${String(i).padStart(5, '0')}-P${p + 1}`,
          status: p < pkgCount - 1 ? 'delivered' : 'in_transit',
          delivered_at: p < pkgCount - 1 ? delivered_at_iso : null,
        });
      } else {
        let ts = delivered_at_iso!;
        if (p === pkgCount - 1 && pkgCount > 1 && r() < 0.3) {
          ts = DateTime.fromISO(ts).plus({ days: 1 + Math.floor(r() * 2) }).toISO()!;
        }
        packages.push({
          package_id: `ORD-${String(i).padStart(5, '0')}-P${p + 1}`,
          status: 'delivered',
          delivered_at: ts,
        });
      }
    }

    let carrier_handoff_at: string | null = null;
    let carrier_cutoff_at: string | null = null;
    if (r() < 0.7) {
      const handoffDate = orderBaseDate.plus({ days: 1 });
      const handoffHour = 14 + Math.floor(r() * 4);
      carrier_handoff_at = handoffDate.set({ hour: handoffHour, minute: 0 }).toISO()!;
      carrier_cutoff_at = handoffDate.set({ hour: 18, minute: 0 }).toISO()!;
    }

    const hasSla = (segment === 'B2B' && r() < 0.8) || (segment === 'B2C' && r() < 0.4);
    const sla_business_days = hasSla ? baseSlaDays + Math.floor(r() * 2) : null;

    const internalRoll = r();
    const classification: 'customer_order' | 'internal_transfer' =
      internalRoll < 0.02 ? 'internal_transfer' : 'customer_order';
    const cancelled = r() < 0.01 && classification === 'customer_order';

    orders.push({
      order_id: `ORD-${String(i).padStart(5, '0')}`,
      customer_id,
      customer_country: region.country,
      customer_timezone: region.tz,
      region: region.region,
      carrier,
      segment,
      order_placed_at,
      original_promise_date,
      latest_committed_date,
      sla_business_days,
      carrier_handoff_at,
      carrier_cutoff_at,
      packages,
      reschedules,
      classification,
      cancelled_before_dispatch: cancelled,
    });
  }
  return orders;
}

const SIZE = Number(process.env.GENERATE_SIZE ?? 500);
const SEED = Number(process.env.GENERATE_SEED ?? 42);
const orders = generate(SIZE, SEED);

const outDir = path.resolve(process.cwd(), 'data', 'samples');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'orders.json');
fs.writeFileSync(outPath, JSON.stringify(orders, null, 2));
console.log(`Generated ${orders.length} orders → ${outPath}`);
