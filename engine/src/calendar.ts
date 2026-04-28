import { DateTime } from 'luxon';

const HOLIDAYS: Record<string, ReadonlyArray<string>> = {
  US: ['01-01', '07-04', '11-27', '12-25'],
  IT: ['01-01', '01-06', '04-25', '05-01', '06-02', '08-15', '11-01', '12-08', '12-25', '12-26'],
  DE: ['01-01', '05-01', '10-03', '12-25', '12-26'],
  GB: ['01-01', '12-25', '12-26'],
  FR: ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'],
};

export function isWeekend(date: DateTime, weekend: ReadonlyArray<number>): boolean {
  return weekend.includes(date.weekday);
}

export function isHoliday(date: DateTime, country: string): boolean {
  const md = date.toFormat('MM-dd');
  return (HOLIDAYS[country] ?? []).includes(md);
}

export function isBusinessDay(
  date: DateTime,
  country: string,
  weekend: ReadonlyArray<number>,
): boolean {
  return !isWeekend(date, weekend) && !isHoliday(date, country);
}

export function customerLocalDate(timestamp: string, tz: string): string {
  return DateTime.fromISO(timestamp, { setZone: true }).setZone(tz).toFormat('yyyy-LL-dd');
}

export function addBusinessDays(
  startDate: string,
  n: number,
  country: string,
  weekend: ReadonlyArray<number>,
): string {
  let d = DateTime.fromISO(startDate);
  let added = 0;
  while (added < n) {
    d = d.plus({ days: 1 });
    if (isBusinessDay(d, country, weekend)) added++;
  }
  return d.toFormat('yyyy-LL-dd');
}

export function effectiveOrderDate(
  orderPlacedAt: string,
  customerTz: string,
  cutoffHHMM: string,
  country: string,
  weekend: ReadonlyArray<number>,
): string {
  const local = DateTime.fromISO(orderPlacedAt, { setZone: true }).setZone(customerTz);
  const parts = cutoffHHMM.split(':').map(Number);
  const hh = parts[0] ?? 17;
  const mm = parts[1] ?? 0;
  const cutoff = local.set({ hour: hh, minute: mm, second: 0, millisecond: 0 });
  let effective = local >= cutoff ? local.plus({ days: 1 }) : local;
  while (!isBusinessDay(effective, country, weekend)) effective = effective.plus({ days: 1 });
  return effective.toFormat('yyyy-LL-dd');
}
