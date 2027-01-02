import {
  latestDueWeekdayKey,
  marketDateKey,
} from "src/global/utils/market-clock";

const RUN_DEADLINE_OFFSET_MS = 8.5 * 60 * 60 * 1000;

export function isMarketHealthStale(computedAt: Date, now: Date): boolean {
  return (
    marketDateKey(computedAt) < latestDueWeekdayKey(now, RUN_DEADLINE_OFFSET_MS)
  );
}
