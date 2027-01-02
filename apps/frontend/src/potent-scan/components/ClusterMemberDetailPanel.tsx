import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn, LoadingSpinner } from "src/global/design-system";
import { FinancialReportChartFooter } from "src/fundamental/components/FinancialReportChartFooter";
import { useFinancialReport } from "src/fundamental/hooks/use-financial-report";
import { ChartLoadError } from "src/global/components/ChartLoadError";
import { TechnicalChart } from "src/market-data/components/TechnicalChart";
import { useChartData } from "src/market-data/hooks/use-chart-data";
import type { ClusterMemberDetail } from "../api/potent-scan.client";
import {
  CHART_EXCHANGE,
  MEMBER_MOVING_AVERAGES,
} from "../constants/member-chart";
import { formatMarketDate } from "src/global/utils/market-clock";
import { formatTimestampDate } from "../utils/format";
import { joinMarkers } from "../utils/join-marker";
import { formatPercent, returnClass } from "../utils/member-stats";
import { SourceLink } from "./SourceLink";
import { TierBadge } from "./TierBadge";
import { TierPath } from "./TierPath";

const CHART_BARS = 520;
const VISIBLE_BARS = 130;

const LABEL_CLASS =
  "text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400";

interface ClusterMemberDetailPanelProps {
  member: ClusterMemberDetail;
  tierDates: string[];
}

export function ClusterMemberDetailPanel({
  member,
  tierDates,
}: ClusterMemberDetailPanelProps) {
  const { candles, isLoading, error, refetch, loadMore, isLoadingMore } =
    useChartData(member.ticker, CHART_EXCHANGE, "D", CHART_BARS);
  const markers = useMemo(
    () => (candles ? joinMarkers(candles, member) : []),
    [candles, member],
  );
  const financials = useFinancialReport(member.ticker);
  const [showFinancials, setShowFinancials] = useState(true);
  const isRemoved = member.removedAt !== null;
  const latestTier = member.tiers.at(-1)?.tier;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-slate-200 px-4 py-3 dark:border-slate-700/50">
        <div className="flex items-center gap-3">
          <h2 className="font-mono text-xl font-semibold text-slate-900 dark:text-slate-50">
            {member.ticker}
          </h2>
          {isRemoved ? (
            <span className="text-xs text-slate-600 dark:text-slate-400">
              Removed {formatTimestampDate(member.removedAt!)}
            </span>
          ) : (
            latestTier && <TierBadge tier={latestTier} />
          )}
        </div>
        <dl className="flex gap-6">
          <div>
            <dt className={LABEL_CLASS}>Joined</dt>
            <dd className="text-sm">{formatTimestampDate(member.joinedAt)}</dd>
          </div>
          <div>
            <dt className={LABEL_CLASS}>Since join</dt>
            <dd
              className={cn(
                "font-mono text-sm tabular-nums",
                !isRemoved && returnClass(member.returnSinceJoinPct),
              )}
            >
              {formatPercent(member.returnSinceJoinPct)}
            </dd>
          </div>
          <div>
            <dt className={LABEL_CLASS}>ADR %</dt>
            <dd className="font-mono text-sm tabular-nums">
              {formatPercent(member.adrPct)}
            </dd>
          </div>
        </dl>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3 md:overflow-hidden">
        <div className="min-h-[280px] flex-1 overflow-hidden rounded-2xl border border-slate-700/50 bg-slate-900 md:min-h-0">
          {isLoading ? (
            <div className="flex h-full items-center justify-center">
              <LoadingSpinner />
            </div>
          ) : error ? (
            <ChartLoadError symbol={member.ticker} onRetry={() => refetch()} />
          ) : candles ? (
            <TechnicalChart
              candles={candles}
              ticker={member.ticker}
              movingAverages={MEMBER_MOVING_AVERAGES}
              visibleBars={VISIBLE_BARS}
              volume={{ show: true }}
              markers={markers}
              onLoadMore={loadMore}
              isLoadingMore={isLoadingMore}
            />
          ) : null}
        </div>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setShowFinancials(!showFinancials)}
            aria-expanded={showFinancials}
            className="flex w-full items-center justify-center gap-1.5 py-1 text-xs text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          >
            {showFinancials ? "Hide" : "Show"} Financials
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform",
                showFinancials && "rotate-180",
              )}
            />
          </button>
          {showFinancials && (
            <FinancialReportChartFooter
              report={financials.data?.report ?? null}
              isLoading={financials.isLoading}
              error={financials.error}
              onRetry={() => financials.refetch()}
            />
          )}
        </div>

        <div className="shrink-0 space-y-3">
          {tierDates.length > 0 && (
            <div>
              <div className={LABEL_CLASS}>
                Tier path
                <span className="ml-1 font-normal normal-case tracking-normal">
                  ({formatMarketDate(tierDates[0])} →{" "}
                  {formatMarketDate(tierDates[tierDates.length - 1])})
                </span>
              </div>
              <div
                className={cn(
                  "mt-1 overflow-x-auto",
                  isRemoved && "opacity-50",
                )}
              >
                <TierPath dates={tierDates} tiers={member.tiers} />
              </div>
            </div>
          )}
          {(member.reason || member.source) && (
            <div className="text-sm text-slate-700 dark:text-slate-300">
              {member.reason}
              {member.source && (
                <div className="break-all text-xs">
                  <SourceLink source={member.source} />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
