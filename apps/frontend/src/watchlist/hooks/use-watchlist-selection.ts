import { useState, useEffect, useMemo, useCallback } from "react";
import type { ListWatchlistsResponse } from "../api/watchlist.client";

interface UseWatchlistSelectionParams {
  data: ListWatchlistsResponse | undefined;
}

export function useWatchlistSelection({ data }: UseWatchlistSelectionParams) {
  const [selectedWatchlistId, setSelectedWatchlistId] = useState<string | null>(
    null,
  );
  const [selectedTicker, setSelectedTickerState] = useState<string | null>(
    null,
  );
  const [pending, setPending] = useState<{
    watchlistId: string;
    ticker: string;
  } | null>(null);

  const setSelectedTicker = useCallback((ticker: string | null) => {
    setPending(null);
    setSelectedTickerState(ticker);
  }, []);

  const selectedWatchlist = data?.watchlists.find(
    (w) => w.id === selectedWatchlistId,
  );
  const tickers = useMemo(
    () => selectedWatchlist?.tickers || [],
    [selectedWatchlist],
  );

  // Auto-select first watchlist when data loads
  useEffect(() => {
    if (
      data?.watchlists &&
      data.watchlists.length > 0 &&
      !selectedWatchlistId
    ) {
      setSelectedWatchlistId(data.watchlists[0].id);
    }
  }, [data, selectedWatchlistId]);

  // Auto-select first ticker when watchlist changes
  useEffect(() => {
    if (selectedWatchlist && tickers.length > 0) {
      if (!selectedTicker || !tickers.includes(selectedTicker)) {
        setSelectedTickerState(tickers[0]);
      }
    } else {
      setSelectedTickerState(null);
    }
  }, [selectedWatchlist, tickers, selectedTicker]);

  useEffect(() => {
    if (!pending) return;
    if (pending.watchlistId !== selectedWatchlistId) {
      setPending(null);
    } else if (tickers.includes(pending.ticker)) {
      setSelectedTickerState(pending.ticker);
      setPending(null);
    }
  }, [pending, selectedWatchlistId, tickers]);

  const selectTickerWhenListed = useCallback(
    (watchlistId: string, ticker: string) =>
      setPending({ watchlistId, ticker }),
    [],
  );

  return {
    selectedWatchlistId,
    setSelectedWatchlistId,
    selectedTicker,
    setSelectedTicker,
    selectTickerWhenListed,
    selectedWatchlist,
    tickers,
  };
}
