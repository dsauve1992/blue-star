import {
  latestDueWeekdayKey,
  previousWeekdayKey,
} from "src/global/utils/market-clock";

const RUN_DEADLINE_OFFSET_MS = 18.5 * 60 * 60 * 1000;

export function isLeaderScanStale(scanDate: string, now: Date): boolean {
  return (
    scanDate <
    previousWeekdayKey(latestDueWeekdayKey(now, RUN_DEADLINE_OFFSET_MS))
  );
}
