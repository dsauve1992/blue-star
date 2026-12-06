export const MARKET_DATA_QUERY_KEYS = {
  all: ["market-data"] as const,
  charts: () => [...MARKET_DATA_QUERY_KEYS.all, "chart"] as const,
  chart: (
    symbol: string,
    exchange: string,
    interval: string,
    bars: number,
    includeExtendedHours: boolean,
  ) =>
    [
      ...MARKET_DATA_QUERY_KEYS.charts(),
      symbol,
      exchange,
      interval,
      bars,
      includeExtendedHours,
    ] as const,
} as const;
