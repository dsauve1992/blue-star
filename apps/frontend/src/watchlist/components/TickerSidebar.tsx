import { useCallback, useEffect, useMemo } from "react";
import { Bookmark, ChevronUp, ChevronDown } from "lucide-react";
import { LoadingSpinner } from "src/global/design-system";
import { Alert, AlertDescription } from "src/global/design-system";
import { TickerListItem } from "./TickerListItem";
import { TickerSearchCombobox } from "./TickerSearchCombobox";
import { useRsRatings } from "src/rs-rating/hooks/use-rs-ratings";

const US_EXCHANGES = new Set(["NASDAQ", "NYSE", "AMEX", "CBOE", "OTC"]);

function toRsSymbol(ticker: string): string | null {
  const [first, second] = ticker.split(":");
  if (second === undefined) return first;
  return US_EXCHANGES.has(first) ? second : null;
}

interface WatchlistOption {
  id: string;
  name: string;
}

interface TickerSidebarProps {
  tickers: string[];
  selectedTicker: string | null;
  isLoading: boolean;
  error: Error | null;
  isAddingTicker: boolean;
  sourceWatchlistId: string;
  otherWatchlists: WatchlistOption[];
  onTickerSelect: (ticker: string) => void;
  onRemoveTicker: (ticker: string) => void;
  onAddTicker: (ticker: string) => Promise<void>;
  onMoveTicker: (ticker: string, targetWatchlistId: string) => void;
  onCopyTicker: (ticker: string, targetWatchlistId: string) => void;
  tickerRefs: React.MutableRefObject<Map<string, HTMLDivElement>>;
  listContainerRef: React.RefObject<HTMLDivElement | null>;
}

export function TickerSidebar({
  tickers,
  selectedTicker,
  isLoading,
  error,
  isAddingTicker,
  sourceWatchlistId,
  otherWatchlists,
  onTickerSelect,
  onRemoveTicker,
  onAddTicker,
  onMoveTicker,
  onCopyTicker,
  tickerRefs,
  listContainerRef,
}: TickerSidebarProps) {
  const rsSymbols = useMemo(
    () =>
      tickers
        .map(toRsSymbol)
        .filter((symbol): symbol is string => symbol !== null),
    [tickers],
  );

  const { data: rsData } = useRsRatings(rsSymbols);

  const rsRatingMap = useMemo(() => {
    const map = new Map<string, number>();
    if (rsData?.ratings) {
      for (const r of rsData.ratings) {
        map.set(r.symbol, r.rsRating);
      }
    }
    return map;
  }, [rsData]);

  const industryGroupRsMap = useMemo(() => {
    const map = new Map<
      string,
      { rsRating: number | null; industryGroup: string | null }
    >();
    if (rsData?.ratings) {
      for (const r of rsData.ratings) {
        map.set(r.symbol, {
          rsRating: r.industryGroupRsRating,
          industryGroup: r.industryGroup,
        });
      }
    }
    return map;
  }, [rsData]);

  const currentIndex = tickers.findIndex((t) => t === selectedTicker);

  const handleTickerSelect = useCallback(
    (ticker: string) => {
      onTickerSelect(ticker);
      const tickerElement = tickerRefs.current.get(ticker);
      if (tickerElement && listContainerRef.current) {
        tickerElement.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      }
    },
    [onTickerSelect, tickerRefs, listContainerRef],
  );

  const selectedSymbol = selectedTicker ? toRsSymbol(selectedTicker) : null;
  const selectedRowHasRsLine =
    selectedSymbol != null &&
    (rsRatingMap.has(selectedSymbol) ||
      industryGroupRsMap.get(selectedSymbol)?.rsRating != null);

  useEffect(() => {
    const row = selectedTicker && tickerRefs.current.get(selectedTicker);
    const list = listContainerRef.current;
    if (!row || !list) return;
    const rowRect = row.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    const overflow =
      rowRect.top < listRect.top
        ? rowRect.top - listRect.top
        : Math.max(rowRect.bottom - listRect.bottom, 0);
    if (overflow !== 0) list.scrollBy({ top: overflow, behavior: "smooth" });
  }, [selectedTicker, selectedRowHasRsLine, tickerRefs, listContainerRef]);

  const navigateTicker = (direction: "up" | "down") => {
    if (tickers.length === 0) return;
    let newIndex: number;
    if (currentIndex === -1) {
      newIndex = 0;
    } else if (direction === "down") {
      newIndex = Math.min(currentIndex + 1, tickers.length - 1);
    } else {
      newIndex = Math.max(currentIndex - 1, 0);
    }
    handleTickerSelect(tickers[newIndex]);
  };

  const setTickerRef = useCallback(
    (ticker: string, el: HTMLDivElement | null) => {
      if (el) {
        tickerRefs.current.set(ticker, el);
      } else {
        tickerRefs.current.delete(ticker);
      }
    },
    [tickerRefs],
  );

  return (
    <aside className="w-full max-h-[35vh] md:w-56 md:max-h-none flex-shrink-0 border-b md:border-b-0 md:border-r border-slate-700/50 bg-slate-800/30 backdrop-blur-xl flex flex-col">
      {/* Add Ticker Search */}
      <div className="px-3 py-2 border-b border-slate-700/50">
        <TickerSearchCombobox
          isAddingTicker={isAddingTicker}
          onAddTicker={onAddTicker}
        />
      </div>

      {/* Ticker List */}
      <div
        ref={listContainerRef}
        className="flex-1 overflow-y-auto py-1 scrollbar-thin scrollbar-thumb-slate-600 scrollbar-track-transparent"
        tabIndex={0}
      >
        {isLoading && (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <LoadingSpinner />
            <span className="text-sm text-slate-400">
              Loading watchlists...
            </span>
          </div>
        )}

        {error && (
          <div className="p-3">
            <Alert variant="danger">
              <AlertDescription>
                Failed to load watchlists. Please try again.
              </AlertDescription>
            </Alert>
          </div>
        )}

        {!isLoading && !error && tickers.length === 0 && (
          <div className="hidden md:flex flex-col items-center justify-center h-full text-center px-4">
            <div className="p-3 rounded-full bg-slate-700/50 mb-3">
              <Bookmark className="w-6 h-6 text-slate-500" />
            </div>
            <p className="text-slate-400 text-xs">
              No tickers yet. Use the input above to add one.
            </p>
          </div>
        )}

        {!isLoading &&
          !error &&
          tickers.map((ticker) => {
            const rsSymbol = toRsSymbol(ticker);
            const industryGroupRs =
              rsSymbol === null ? undefined : industryGroupRsMap.get(rsSymbol);
            return (
              <div key={ticker} ref={(el) => setTickerRef(ticker, el)}>
                <TickerListItem
                  ticker={ticker}
                  isSelected={selectedTicker === ticker}
                  rsRating={
                    rsSymbol === null ? undefined : rsRatingMap.get(rsSymbol)
                  }
                  industryGroupRsRating={industryGroupRs?.rsRating ?? null}
                  industryGroup={industryGroupRs?.industryGroup ?? null}
                  sourceWatchlistId={sourceWatchlistId}
                  otherWatchlists={otherWatchlists}
                  onSelect={handleTickerSelect}
                  onRemove={onRemoveTicker}
                  onMoveTicker={onMoveTicker}
                  onCopyTicker={onCopyTicker}
                />
              </div>
            );
          })}
      </div>

      {/* Compact Navigation Footer */}
      {tickers.length > 0 && (
        <div className="px-3 py-2 border-t border-slate-700/50 bg-slate-900/30">
          <div className="flex items-center justify-between gap-1">
            <button
              onClick={() => navigateTicker("up")}
              aria-label="Previous ticker"
              title="Previous ticker"
              disabled={currentIndex <= 0}
              className="flex items-center justify-center w-8 h-8 rounded text-slate-400 hover:text-white hover:bg-slate-700/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs text-slate-400 tabular-nums">
              {currentIndex + 1} of {tickers.length}
            </span>
            <button
              onClick={() => navigateTicker("down")}
              aria-label="Next ticker"
              title="Next ticker"
              disabled={currentIndex >= tickers.length - 1}
              className="flex items-center justify-center w-8 h-8 rounded text-slate-400 hover:text-white hover:bg-slate-700/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
