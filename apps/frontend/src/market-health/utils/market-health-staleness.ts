const MARKET_TIME_ZONE = 'America/Toronto';
const RUN_DEADLINE_OFFSET_MS = 8.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function torontoDateKey(date: Date): string {
  return date.toLocaleDateString('en-CA', { timeZone: MARKET_TIME_ZONE });
}

function expectedRunDayKey(now: Date): string {
  const day = new Date(
    `${torontoDateKey(new Date(now.getTime() - RUN_DEADLINE_OFFSET_MS))}T00:00:00Z`,
  );
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) {
    day.setTime(day.getTime() - DAY_MS);
  }
  return day.toISOString().slice(0, 10);
}

export function isMarketHealthStale(computedAt: Date, now: Date): boolean {
  return torontoDateKey(computedAt) < expectedRunDayKey(now);
}
