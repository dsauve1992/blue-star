import { useMemo, useRef, type RefObject } from "react";
import { cn, LoadingSpinner } from "src/global/design-system";
import { ChartGridCardFrame } from "src/global/components/ChartGridCardFrame";
import { ChartLoadError } from "src/global/components/ChartLoadError";
import { useInViewOnce } from "src/global/hooks/use-in-view-once";
import { TechnicalChart } from "src/market-data/components/TechnicalChart";
import { useChartData } from "src/market-data/hooks/use-chart-data";
import type { ClusterMemberDetail } from "../api/potent-scan.client";
import {
  CHART_EXCHANGE,
  MEMBER_MOVING_AVERAGES,
} from "../constants/member-chart";
import { formatTimestampDate } from "../utils/format";
import { joinMarkers } from "../utils/join-marker";
import { formatPercent, memberId, returnClass } from "../utils/member-stats";
import { MemberActionMenu } from "./MemberActionMenu";
import { TierBadge } from "./TierBadge";

const CHART_BARS = 200;
const VISIBLE_BARS = 130;

interface ClusterMemberCardProps {
  member: ClusterMemberDetail;
  canRemove: boolean;
  isRemoving: boolean;
  scrollRootRef: RefObject<HTMLElement | null>;
  isSelected: boolean;
  onOpen: (id: string) => void;
  onRemove: (ticker: string) => void;
}

export function ClusterMemberCard({
  member,
  canRemove,
  isRemoving,
  scrollRootRef,
  isSelected,
  onOpen,
  onRemove,
}: ClusterMemberCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const inView = useInViewOnce(cardRef, scrollRootRef);
  const { candles, error, refetch } = useChartData(
    inView ? member.ticker : null,
    inView ? CHART_EXCHANGE : null,
    "D",
    CHART_BARS,
  );
  const markers = useMemo(
    () => (candles ? joinMarkers(candles, member) : []),
    [candles, member],
  );
  const isRemoved = member.removedAt !== null;
  const latestTier = member.tiers.at(-1)?.tier;
  const joined = formatTimestampDate(member.joinedAt);
  const returnTitle =
    member.returnSinceJoinPct === null
      ? undefined
      : isRemoved
        ? `Return from joined ${joined} to removed ${formatTimestampDate(member.removedAt!)}`
        : `Return since joined ${joined}`;

  return (
    <ChartGridCardFrame
      cardRef={cardRef}
      symbol={member.ticker}
      tickerId={memberId(member)}
      isSelected={isSelected}
      onOpen={onOpen}
      header={
        <>
          <span
            className={cn(
              "shrink-0 font-mono text-sm font-semibold",
              isRemoved
                ? "text-slate-500 dark:text-slate-400"
                : "text-slate-900 dark:text-white",
            )}
          >
            {member.ticker}
          </span>
          {isRemoved ? (
            <span className="truncate text-slate-500 dark:text-slate-400">
              Removed {formatTimestampDate(member.removedAt!)}
            </span>
          ) : (
            latestTier && <TierBadge tier={latestTier} />
          )}
          <span
            className="shrink-0 whitespace-nowrap font-mono tabular-nums"
            title={returnTitle}
          >
            <span className="text-slate-500 dark:text-slate-400">Join </span>
            <span
              className={cn(
                !isRemoved && returnClass(member.returnSinceJoinPct),
              )}
            >
              {formatPercent(member.returnSinceJoinPct)}
            </span>
          </span>
          <span className="shrink-0 whitespace-nowrap font-mono text-slate-500 dark:text-slate-400">
            ADR {formatPercent(member.adrPct)}
          </span>
          {canRemove && !isRemoved && (
            <MemberActionMenu
              ticker={member.ticker}
              disabled={isRemoving}
              onRemove={() => onRemove(member.ticker)}
            />
          )}
        </>
      }
    >
      {error ? (
        <ChartLoadError symbol={member.ticker} onRetry={() => refetch()} />
      ) : candles ? (
        <TechnicalChart
          candles={candles}
          ticker={member.ticker}
          movingAverages={MEMBER_MOVING_AVERAGES}
          visibleBars={VISIBLE_BARS}
          volume={{ show: true }}
          markers={markers}
          showLegend={false}
          showTooltip={false}
          showExport={false}
        />
      ) : (
        <div className="flex h-full items-center justify-center">
          <LoadingSpinner />
        </div>
      )}
    </ChartGridCardFrame>
  );
}
