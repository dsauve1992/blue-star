import { useMemo, useState } from "react";
import {
  leaderTickerFullName,
  type MomentumLeader,
} from "../api/momentum-leaders.client";
import {
  MAIN_CHART_TIMEFRAME_OPTIONS,
  type ChartInterval,
} from "src/market-data/api/chart-data.client";
import { TechnicalChart } from "src/market-data/components/TechnicalChart";
import { useRsBenchmarkChart } from "src/market-data/hooks/use-rs-benchmark-chart";
import { useIndustryGroupSymbol } from "src/sector-rotation/hooks/use-industry-group-symbol";
import { getDefaultMovingAverages } from "src/market-data/utils/chart-utils";
import { LoadingSpinner } from "src/global/design-system";
import { MomentumLeadersChartHeader } from "./MomentumLeadersChartHeader";
import { CollapsibleFinancials } from "src/fundamental/components/CollapsibleFinancials";
import { ChartLoadError } from "src/global/components/ChartLoadError";

interface LeaderDetailProps {
  leader: MomentumLeader;
}

export function LeaderDetail({ leader }: LeaderDetailProps) {
  const tickerFullName = leaderTickerFullName(leader);

  const [interval, setInterval] = useState<ChartInterval>("D");
  const [includeExtendedHours, setIncludeExtendedHours] = useState(true);
  const movingAverages = useMemo(
    () => getDefaultMovingAverages(interval),
    [interval],
  );

  const groupSymbol = useIndustryGroupSymbol(leader.industryGroup);
  const {
    candles,
    isLoading: chartLoading,
    error: chartError,
    refetch: refetchChart,
    loadMore,
    isLoadingMore,
    rs,
    visibleBars,
  } = useRsBenchmarkChart({
    symbol: leader.symbol,
    exchange: leader.exchange,
    groupSymbol,
    groupLabel: leader.industryGroup,
    interval,
    includeExtendedHours,
  });

  return (
    <div className="h-full flex flex-col min-h-0 min-w-0">
      <MomentumLeadersChartHeader
        selectedTicker={tickerFullName}
        selectedLeader={leader}
      />
      <div className="flex-1 flex flex-col min-h-0 px-4 pt-3 pb-1 gap-1 overflow-y-auto md:overflow-hidden">
        <div className="flex-1 min-h-[400px] md:min-h-0 rounded-2xl overflow-hidden border border-slate-700/50 bg-slate-800/30">
          {chartLoading ? (
            <div className="h-full flex items-center justify-center">
              <LoadingSpinner />
            </div>
          ) : chartError ? (
            <ChartLoadError
              symbol={leader.symbol}
              onRetry={() => refetchChart()}
            />
          ) : candles ? (
            <TechnicalChart
              candles={candles}
              ticker={leader.symbol}
              exchange={leader.exchange}
              movingAverages={movingAverages}
              visibleBars={visibleBars}
              volume={{ show: true }}
              showTradingView
              rs={rs}
              timeframe={{
                value: interval,
                onChange: setInterval,
                options: MAIN_CHART_TIMEFRAME_OPTIONS,
              }}
              extendedHours={{
                includeExtendedHours,
                onIncludeExtendedHoursChange: setIncludeExtendedHours,
              }}
              onLoadMore={loadMore}
              isLoadingMore={isLoadingMore}
            />
          ) : null}
        </div>
        <div className="flex-shrink-0">
          <CollapsibleFinancials symbol={leader.symbol} />
        </div>
      </div>
    </div>
  );
}
