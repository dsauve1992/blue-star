import { useState, useEffect } from "react";
import { TrendingUp } from "lucide-react";
import { Badge } from "src/global/design-system";
import type { MomentumLeader } from "../api/momentum-leaders.client";
import { AddToWatchlistButton } from "src/watchlist/components/AddToWatchlistButton";
import { useLatestSectorStatus } from "src/sector-rotation/hooks/use-latest-sector-status";
import {
  getIndustryGroupQuadrant,
  INDUSTRY_GROUP_UNIVERSE_ID,
} from "src/sector-rotation/utils/industry-group-utils";
import { getQuadrantColor } from "src/sector-rotation/utils/sector-utils";
import { useStockClassification } from "src/stock-classification/hooks/use-stock-classification";

function extractSymbol(ticker: string): string {
  const parts = ticker.split(":");
  return parts.length > 1 ? parts[1] : parts[0];
}

function getTickerLogoUrl(symbol: string): string {
  return `https://images.financialmodelingprep.com/symbol/${symbol}.png`;
}

interface MomentumLeadersChartHeaderProps {
  selectedTicker: string | null;
  selectedLeader: MomentumLeader | undefined;
}

export function MomentumLeadersChartHeader({
  selectedTicker,
  selectedLeader,
}: MomentumLeadersChartHeaderProps) {
  const [logoFailed, setLogoFailed] = useState(false);
  const { data: industryGroupStatusData } = useLatestSectorStatus(
    INDUSTRY_GROUP_UNIVERSE_ID,
  );
  const { data: classificationData } = useStockClassification(
    selectedLeader?.symbol ?? null,
  );
  const industryGroup = selectedLeader?.industryGroup ?? null;
  const quadrant =
    industryGroup && industryGroupStatusData?.sectors
      ? getIndustryGroupQuadrant(industryGroup, industryGroupStatusData.sectors)
      : null;

  // Reset logo failure when ticker changes
  useEffect(() => {
    setLogoFailed(false);
  }, [selectedTicker]);

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 border-b border-slate-700/50 bg-slate-800/30 backdrop-blur-xl">
      <div className="flex items-center gap-2 flex-wrap">
        {selectedTicker ? (
          <>
            <div className="mr-2 flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-slate-700/50 overflow-hidden border border-slate-600/50 shadow-lg flex items-center justify-center">
                {logoFailed ? (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-500 to-teal-600">
                    <TrendingUp className="w-6 h-6 text-white" />
                  </div>
                ) : (
                  <img
                    src={getTickerLogoUrl(extractSymbol(selectedTicker))}
                    alt={extractSymbol(selectedTicker)}
                    className="w-full h-full object-contain p-1"
                    onError={() => setLogoFailed(true)}
                  />
                )}
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">
                  {extractSymbol(selectedTicker)}
                </h2>
              </div>
            </div>
            {classificationData?.sector && (
              <span className="text-xs text-slate-400">
                {classificationData.sector}
                {classificationData.industry && (
                  <span className="text-slate-500">
                    {" "}
                    · {classificationData.industry}
                  </span>
                )}
              </span>
            )}
            {industryGroup && (
              <span className="inline-flex items-center gap-1.5">
                <span className="text-xs text-slate-400">
                  Group: <span className="text-slate-300">{industryGroup}</span>
                </span>
                {quadrant && (
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getQuadrantColor(quadrant)}`}
                  >
                    {quadrant}
                  </span>
                )}
              </span>
            )}
            {selectedLeader?.consolidatingDaily && (
              <Badge
                variant="default"
                className="bg-purple-500/20 text-purple-300 border-purple-500/30"
              >
                Consolidating (D)
              </Badge>
            )}
            {selectedLeader?.consolidatingWeekly && (
              <Badge
                variant="default"
                className="bg-purple-500/20 text-purple-300 border-purple-500/30"
              >
                Consolidating (W)
              </Badge>
            )}
            {selectedLeader && (
              <Badge
                variant="default"
                className="bg-slate-500/20 text-slate-300 border-slate-500/30"
                title="Average daily range (14d)"
              >
                ADR {selectedLeader.adrPct.toFixed(1)}%
              </Badge>
            )}
            {selectedLeader?.themes && selectedLeader.themes.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedLeader.themes.map((theme) => (
                  <Badge
                    key={theme}
                    variant="default"
                    className="bg-blue-500/10 text-blue-400 border-blue-500/20 hover:bg-blue-500/20"
                  >
                    {theme}
                  </Badge>
                ))}
              </div>
            )}
          </>
        ) : (
          <div>
            <h2 className="text-xl font-bold text-white">Chart View</h2>
            <p className="text-sm text-slate-400">
              Select a ticker to view chart
            </p>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {selectedTicker && <AddToWatchlistButton ticker={selectedTicker} />}
      </div>
    </header>
  );
}
