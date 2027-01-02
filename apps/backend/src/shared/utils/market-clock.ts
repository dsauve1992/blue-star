import { DateTime } from 'luxon';

export const MARKET_TIMEZONE = 'America/Toronto';

export const REGULAR_SESSION_OPEN = { hour: 9, minute: 30 };
export const REGULAR_SESSION_CLOSE = { hour: 16, minute: 0 };

export function minuteOfDay(time: { hour: number; minute: number }): number {
  return time.hour * 60 + time.minute;
}

export function getMarketDateKey(now: Date = new Date()): string {
  return DateTime.fromJSDate(now, { zone: MARKET_TIMEZONE }).toFormat(
    'yyyy-LL-dd',
  );
}

export function getMarketWeekStartKey(now: Date = new Date()): string {
  return DateTime.fromJSDate(now, { zone: MARKET_TIMEZONE })
    .startOf('week')
    .toFormat('yyyy-LL-dd');
}

export function lastClosedSessionDate(instant: Date): string {
  const marketTime = DateTime.fromJSDate(instant, { zone: MARKET_TIMEZONE });
  let closed =
    minuteOfDay(marketTime) >= minuteOfDay(REGULAR_SESSION_CLOSE)
      ? marketTime
      : marketTime.minus({ days: 1 });
  while (closed.weekday > 5) {
    closed = closed.minus({ days: 1 });
  }
  return closed.toFormat('yyyy-LL-dd');
}

export function lastClosedWeekEndDate(instant: Date): string {
  let closed = DateTime.fromISO(lastClosedSessionDate(instant), {
    zone: MARKET_TIMEZONE,
  });
  while (closed.weekday !== 5) {
    closed = closed.minus({ days: 1 });
  }
  return closed.toFormat('yyyy-LL-dd');
}
