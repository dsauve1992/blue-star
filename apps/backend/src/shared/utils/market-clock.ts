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
