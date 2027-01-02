import {
  latestDueWeekdayKey,
  previousWeekdayKey,
} from "src/global/utils/market-clock";

const RUN_DEADLINE_OFFSET_MS = 23.5 * 60 * 60 * 1000;

export function isMarketBreadthStale(
  latestSessionDate: string,
  now: Date,
): boolean {
  return (
    latestSessionDate <
    previousWeekdayKey(latestDueWeekdayKey(now, RUN_DEADLINE_OFFSET_MS))
  );
}
