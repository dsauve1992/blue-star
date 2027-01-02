import { DateTime } from 'luxon';
import { LocalDate } from '../../domain/value-objects/local-date';
import {
  MARKET_TIMEZONE,
  REGULAR_SESSION_CLOSE,
  REGULAR_SESSION_OPEN,
  getMarketDateKey,
  minuteOfDay,
} from '../../../../shared/utils/market-clock';

export { getMarketDateKey };

const INTRADAY_BAR_MINUTES = 5;

export function marketToday(now: Date = new Date()): LocalDate {
  return LocalDate.fromKey(getMarketDateKey(now));
}

export function getMarketOpenDateUtc(now: Date = new Date()): Date {
  return DateTime.fromJSDate(now, { zone: MARKET_TIMEZONE })
    .set({
      ...REGULAR_SESSION_OPEN,
      second: 0,
      millisecond: 0,
    })
    .toUTC()
    .toJSDate();
}

export function isWithinMarketHours(now: Date = new Date()): boolean {
  return isDuringMarketHours(now);
}

export function isDuringMarketHours(date: Date): boolean {
  const torontoTime = DateTime.fromJSDate(date, { zone: MARKET_TIMEZONE });
  const totalMinutes = minuteOfDay(torontoTime);
  return (
    totalMinutes >= minuteOfDay(REGULAR_SESSION_OPEN) &&
    totalMinutes <= minuteOfDay(REGULAR_SESSION_CLOSE)
  );
}

export function isSessionOpenBar(date: Date): boolean {
  const torontoTime = DateTime.fromJSDate(date, { zone: MARKET_TIMEZONE });
  return (
    torontoTime.hour === REGULAR_SESSION_OPEN.hour &&
    torontoTime.minute === REGULAR_SESSION_OPEN.minute
  );
}

export function isSessionCloseBar(date: Date): boolean {
  const torontoTime = DateTime.fromJSDate(date, { zone: MARKET_TIMEZONE });
  const lastBarOpen = minuteOfDay(REGULAR_SESSION_CLOSE) - INTRADAY_BAR_MINUTES;
  return minuteOfDay(torontoTime) === lastBarOpen;
}

export function isCompletedBar(barOpen: Date, now: Date): boolean {
  return barOpen.getTime() + INTRADAY_BAR_MINUTES * 60_000 <= now.getTime();
}
