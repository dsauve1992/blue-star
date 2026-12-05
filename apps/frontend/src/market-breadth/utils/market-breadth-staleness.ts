import { marketDateKey } from "src/global/utils/market-clock";

const RUN_DEADLINE_OFFSET_MS = 23.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function walkBackOverWeekend(day: Date): void {
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) {
    day.setTime(day.getTime() - DAY_MS);
  }
}

function oldestAcceptableSessionKey(now: Date): string {
  const day = new Date(
    `${marketDateKey(new Date(now.getTime() - RUN_DEADLINE_OFFSET_MS))}T00:00:00Z`,
  );
  walkBackOverWeekend(day);
  day.setTime(day.getTime() - DAY_MS);
  walkBackOverWeekend(day);
  return day.toISOString().slice(0, 10);
}

export function isMarketBreadthStale(
  latestSessionDate: string,
  now: Date,
): boolean {
  return latestSessionDate < oldestAcceptableSessionKey(now);
}
