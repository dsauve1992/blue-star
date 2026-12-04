import { Inject, Injectable, Logger } from '@nestjs/common';
import { DateTime } from 'luxon';
import {
  MARKET_DATA_CACHE_REPOSITORY,
  MARKET_DATA_SERVICE,
} from '../../constants/tokens';
import type { MarketDataCacheRepository } from '../../domain/repositories/market-data-cache.repository.interface';
import type {
  HistoricalData,
  HistoricalDataFetchOptions,
  Interval,
  MarketDataService,
} from '../../domain/services/market-data.service';
import {
  deduplicatePricePoints,
  determineInterval,
  isCacheableHistoricalInterval,
} from '../../domain/services/market-data.service';
import { DateRange } from '../../../../shared/value-objects/date-range';
import { PricePoint } from '../../domain/value-objects/price-point';
import { Symbol } from '../../../../shared/value-objects/symbol';
import { MARKET_TIMEZONE } from '../../../../shared/utils/market-clock';

const MAX_END_GAP_DAYS = 1;

@Injectable()
export class CachedMarketDataService implements MarketDataService {
  private readonly logger = new Logger(CachedMarketDataService.name);

  constructor(
    @Inject(MARKET_DATA_SERVICE)
    private readonly marketDataService: MarketDataService,
    @Inject(MARKET_DATA_CACHE_REPOSITORY)
    private readonly cacheRepository: MarketDataCacheRepository,
  ) {}

  async getHistoricalData(
    symbol: Symbol,
    dateRange: DateRange,
    _interval?: Interval,
    options?: HistoricalDataFetchOptions,
  ): Promise<HistoricalData> {
    const interval = _interval ?? determineInterval(dateRange);

    if (!isCacheableHistoricalInterval(interval)) {
      return this.marketDataService.getHistoricalData(
        symbol,
        dateRange,
        interval,
        options,
      );
    }

    const cachedPricePoints =
      await this.cacheRepository.findBySymbolAndDateRange(
        symbol,
        dateRange.startDate,
        dateRange.endDate,
        interval,
      );
    const hasCompleteCache = this.isCacheComplete(
      cachedPricePoints,
      dateRange,
      interval,
    );

    let fetchedPricePoints: PricePoint[] = [];

    if (!hasCompleteCache) {
      try {
        const historicalData = await this.marketDataService.getHistoricalData(
          symbol,
          dateRange,
          interval,
          options,
        );
        fetchedPricePoints = historicalData.pricePoints;

        if (fetchedPricePoints.length > 0) {
          await this.cacheRepository.savePricePoints(
            symbol,
            fetchedPricePoints,
            interval,
          );
        }
      } catch (error) {
        this.logger.error(
          `Failed to fetch historical data for ${symbol.value}:`,
          error,
        );

        if (cachedPricePoints.length === 0) {
          throw new Error(
            `Failed to fetch historical data for ${symbol.value} and no cached data available`,
          );
        }
      }
    }

    const allPricePoints = [...cachedPricePoints, ...fetchedPricePoints]
      .filter((point) => {
        const pointTime = point.date.getTime();
        return (
          pointTime >= dateRange.startDate.getTime() &&
          pointTime <= dateRange.endDate.getTime()
        );
      })
      .sort((a, b) => a.date.getTime() - b.date.getTime());

    const uniquePricePoints = deduplicatePricePoints(allPricePoints, interval);

    if (uniquePricePoints.length === 0) {
      throw new Error(`No historical data found for symbol ${symbol.value}`);
    }

    return {
      symbol,
      dateRange,
      pricePoints: uniquePricePoints,
    };
  }

  private isCacheComplete(
    cachedPricePoints: PricePoint[],
    dateRange: DateRange,
    interval: '1d' | '1wk' | '1mo',
  ): boolean {
    if (cachedPricePoints.length === 0) {
      return false;
    }

    const sortedCache = [...cachedPricePoints].sort(
      (a, b) => a.date.getTime() - b.date.getTime(),
    );
    const earliestCachedDate = sortedCache[0].date;
    const latestCachedDate = sortedCache[sortedCache.length - 1].date;
    const startDateTime = dateRange.startDate.getTime();
    const endDateTime = dateRange.endDate.getTime();

    if (earliestCachedDate.getTime() > startDateTime) {
      return false;
    }

    const maxStalenessDays = this.maxStalenessDaysFor(interval);
    const now = new Date();
    const daysSinceLatestCache = Math.floor(
      (now.getTime() - latestCachedDate.getTime()) / (1000 * 60 * 60 * 24),
    );

    if (daysSinceLatestCache > maxStalenessDays) {
      return false;
    }

    if (interval === '1d') {
      return (
        latestCachedDate.toISOString().split('T')[0] >=
        this.latestClosedSessionDate(dateRange.endDate)
      );
    }

    const latestCacheTime = latestCachedDate.getTime();
    if (latestCacheTime < endDateTime) {
      const daysGap = Math.floor(
        (endDateTime - latestCacheTime) / (1000 * 60 * 60 * 24),
      );
      if (daysGap > MAX_END_GAP_DAYS) {
        return false;
      }
    }

    return true;
  }

  private latestClosedSessionDate(endDate: Date): string {
    let close = DateTime.fromJSDate(endDate, { zone: MARKET_TIMEZONE }).set({
      hour: 16,
      minute: 0,
      second: 0,
      millisecond: 0,
    });
    if (close.toMillis() > endDate.getTime()) {
      close = close.minus({ days: 1 });
    }
    while (close.weekday > 5) {
      close = close.minus({ days: 1 });
    }
    return close.toISODate()!;
  }

  private maxStalenessDaysFor(interval: '1d' | '1wk' | '1mo'): number {
    if (interval === '1d') {
      return 3;
    }
    if (interval === '1wk') {
      return 7;
    }
    return 30;
  }
}
