export const MARKET_TIME_ZONE = "America/Toronto";

const DAY_MS = 24 * 60 * 60 * 1000;

export function marketDateKey(instant: Date): string {
  return instant.toLocaleDateString("en-CA", { timeZone: MARKET_TIME_ZONE });
}

export function formatMarketDate(dateKey: string): string {
  return new Date(`${dateKey}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function stepBackToWeekday(day: Date): void {
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) {
    day.setTime(day.getTime() - DAY_MS);
  }
}

export function latestDueWeekdayKey(
  now: Date,
  runDeadlineOffsetMs: number,
): string {
  const day = new Date(
    `${marketDateKey(new Date(now.getTime() - runDeadlineOffsetMs))}T00:00:00Z`,
  );
  stepBackToWeekday(day);
  return day.toISOString().slice(0, 10);
}

export function previousWeekdayKey(dayKey: string): string {
  const day = new Date(`${dayKey}T00:00:00Z`);
  day.setTime(day.getTime() - DAY_MS);
  stepBackToWeekday(day);
  return day.toISOString().slice(0, 10);
}
