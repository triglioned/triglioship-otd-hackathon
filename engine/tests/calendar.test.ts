import { describe, expect, it } from 'vitest';
import { addBusinessDays, effectiveOrderDate, isBusinessDay } from '../src/calendar';
import { OTD_V1_0_0 } from '../src/config';
import { DateTime } from 'luxon';

describe('calendar', () => {
  it('Saturday is not a business day', () => {
    const sat = DateTime.fromISO('2026-04-18');
    expect(isBusinessDay(sat, 'US', OTD_V1_0_0.weekend_days)).toBe(false);
  });

  it('Italian Liberation Day (April 25) is a holiday in IT', () => {
    const d = DateTime.fromISO('2026-04-25');
    expect(isBusinessDay(d, 'IT', OTD_V1_0_0.weekend_days)).toBe(false);
  });

  it('addBusinessDays skips weekends', () => {
    expect(addBusinessDays('2026-04-16', 2, 'US', OTD_V1_0_0.weekend_days)).toBe('2026-04-20');
  });

  it('BE-006: Friday 17:30 customer-local + "next business day" → next Monday', () => {
    const target = effectiveOrderDate(
      '2026-04-17T17:30:00-04:00',
      'America/New_York',
      OTD_V1_0_0.order_cutoff_local,
      'US',
      OTD_V1_0_0.weekend_days,
    );
    expect(target).toBe('2026-04-20');
  });

  it('order placed before cutoff stays on the same business day', () => {
    const target = effectiveOrderDate(
      '2026-04-15T16:30:00-04:00',
      'America/New_York',
      OTD_V1_0_0.order_cutoff_local,
      'US',
      OTD_V1_0_0.weekend_days,
    );
    expect(target).toBe('2026-04-15');
  });
});
