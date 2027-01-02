import { cn } from "src/global/design-system";
import type { MemberTierPoint, Tier } from "../api/potent-scan.client";
import { formatMarketDate } from "src/global/utils/market-clock";
import { formatShortSessionDate } from "../utils/format";

const TIER_CELL_CLASS: Record<Tier, string> = {
  Lead: "bg-success-500 dark:bg-success-400",
  Mediocre: "bg-warning-400 dark:bg-warning-500",
  Lag: "bg-danger-500 dark:bg-danger-400",
};

const MAX_VISIBLE_RUNS = 4;

interface TierRun {
  tier: Tier | undefined;
  start: string;
  end: string;
}

function collapseRuns(
  dates: string[],
  tierByDate: Map<string, Tier>,
): TierRun[] {
  const runs: TierRun[] = [];
  for (const date of dates) {
    const tier = tierByDate.get(date);
    const last = runs[runs.length - 1];
    if (last && last.tier === tier) {
      last.end = date;
    } else {
      runs.push({ tier, start: date, end: date });
    }
  }
  return runs;
}

function formatRun({ tier, start, end }: TierRun): string {
  const range =
    start === end
      ? formatShortSessionDate(start)
      : `${formatShortSessionDate(start)} – ${formatShortSessionDate(end)}`;
  return `${tier ?? "No data"} ${range}`;
}

interface TierPathProps {
  dates: string[];
  tiers: MemberTierPoint[];
}

export function TierPath({ dates, tiers }: TierPathProps) {
  const tierByDate = new Map(tiers.map((point) => [point.date, point.tier]));

  const runs = collapseRuns(dates, tierByDate);
  const summary = [
    ...(runs.length > MAX_VISIBLE_RUNS ? ["…"] : []),
    ...runs.slice(-MAX_VISIBLE_RUNS).map(formatRun),
  ].join(" → ");

  return (
    <div>
      <div className="flex gap-0.5">
        {dates.map((date) => {
          const tier = tierByDate.get(date);
          const label = `${formatMarketDate(date)}: ${tier ?? "no data"}`;
          return (
            <span
              key={date}
              title={label}
              role="img"
              aria-label={label}
              data-date={date}
              data-tier={tier ?? ""}
              className={cn(
                "h-5 w-3 shrink-0 rounded-sm",
                tier
                  ? TIER_CELL_CLASS[tier]
                  : "border border-dashed border-slate-300 dark:border-slate-600",
              )}
            />
          );
        })}
      </div>
      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
        {summary}
      </p>
    </div>
  );
}
