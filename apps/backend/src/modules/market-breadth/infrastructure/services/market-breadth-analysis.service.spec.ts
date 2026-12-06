import { MarketBreadthAnalysisServiceImpl } from './market-breadth-analysis.service';
import { MarketBreadthUniverseService } from '../../domain/services/market-breadth-universe.service';
import { MarketBreadthRepository } from '../../domain/repositories/market-breadth.repository.interface';
import {
  GetCachedHistoricalDataUseCase,
  PricePoint,
} from '../../../market-data/market-data.module';
import { DateRange } from '../../../../shared/value-objects/date-range';
import { REQUIRED_TRAILING_SESSIONS } from '../../domain/services/symbol-breadth-evaluation.service';

const FAKE_DATE_RANGE = DateRange.of(
  new Date(2020, 0, 1),
  new Date(2020, 0, 2),
);

function buildDailyPricePoints(
  sessions: number,
  overrides: Record<number, { high?: number; low?: number }> = {},
  closeAt: (index: number) => number = () => 95,
): PricePoint[] {
  const points: PricePoint[] = [];
  for (let i = 0; i < sessions; i++) {
    const date = new Date(Date.UTC(2020, 0, 1 + i));
    const override = overrides[i] ?? {};
    const close = closeAt(i);
    points.push(
      PricePoint.of(
        date,
        close,
        override.high ?? Math.max(100, close),
        override.low ?? Math.min(90, close),
        close,
        1_000_000,
      ),
    );
  }
  return points;
}

describe('MarketBreadthAnalysisServiceImpl', () => {
  let universeService: jest.Mocked<MarketBreadthUniverseService>;
  let getCachedHistoricalData: jest.Mocked<GetCachedHistoricalDataUseCase>;
  let repository: jest.Mocked<MarketBreadthRepository>;
  let service: MarketBreadthAnalysisServiceImpl;

  const sessionCount = REQUIRED_TRAILING_SESSIONS + 5;
  const candles = buildDailyPricePoints(sessionCount, {
    [sessionCount - 1]: { high: 500, low: 1 },
  });
  const risingCandles = buildDailyPricePoints(sessionCount, {}, (i) => 100 + i);

  beforeEach(() => {
    universeService = {
      fetchUniverse: jest.fn().mockResolvedValue({
        scan_date: '2026-08-31',
        universe_size: 2,
        symbols: ['AAPL', 'MSFT'],
      }),
    };

    getCachedHistoricalData = {
      execute: jest.fn(),
    } as unknown as jest.Mocked<GetCachedHistoricalDataUseCase>;
    getCachedHistoricalData.execute.mockImplementation(({ symbol }) =>
      Promise.resolve({
        historicalData: {
          symbol,
          dateRange: FAKE_DATE_RANGE,
          pricePoints: candles,
        },
      }),
    );

    repository = {
      saveMembership: jest.fn().mockResolvedValue(undefined),
      getMembership: jest.fn(),
      saveAggregate: jest.fn().mockResolvedValue(undefined),
      getRecentAggregates: jest.fn(),
      deleteAll: jest.fn(),
    };

    service = new MarketBreadthAnalysisServiceImpl(
      universeService,
      getCachedHistoricalData,
      repository,
    );
  });

  it('persists membership for the fetched universe', async () => {
    await service.runDaily();

    expect(repository.saveMembership).toHaveBeenCalledTimes(1);
    const [date, symbols] = repository.saveMembership.mock.calls[0];
    expect(date.toISOString()).toBe('2026-08-31');
    expect(symbols).toEqual(['AAPL', 'MSFT']);
  });

  it('labels a UTC-midnight bar with its own date', async () => {
    const last = Date.UTC(2026, 11, 4);
    const points = Array.from(
      { length: REQUIRED_TRAILING_SESSIONS + 5 },
      (_, i) =>
        PricePoint.of(
          new Date(last - (REQUIRED_TRAILING_SESSIONS + 4 - i) * 86_400_000),
          95,
          100,
          90,
          95,
          1,
        ),
    );
    getCachedHistoricalData.execute.mockResolvedValue({
      historicalData: { pricePoints: points },
    } as Awaited<ReturnType<GetCachedHistoricalDataUseCase['execute']>>);

    const result = await service.runDaily();

    expect(result.sessionsRecomputed.at(-1)).toBe('2026-12-04');
  });

  it('recomputes exactly 5 sessions and saves one aggregate per session', async () => {
    const result = await service.runDaily();

    expect(result.sessionsRecomputed).toHaveLength(5);
    expect(repository.saveAggregate).toHaveBeenCalledTimes(5);
  });

  it('flags a new high and new low on the most recent session', async () => {
    await service.runDaily();

    const savedAggregates = repository.saveAggregate.mock.calls.map(
      (call) => call[0],
    );
    const latest = savedAggregates[savedAggregates.length - 1];

    expect(latest.newHighs).toBe(2);
    expect(latest.newLows).toBe(2);
    expect(latest.universeSize).toBe(2);
    expect(latest.backfilled).toBe(false);
  });

  it('carries the stacked count from the per-session aggregation into the saved aggregate', async () => {
    getCachedHistoricalData.execute.mockImplementation(({ symbol }) =>
      Promise.resolve({
        historicalData: {
          symbol,
          dateRange: FAKE_DATE_RANGE,
          pricePoints: symbol.value === 'MSFT' ? risingCandles : candles,
        },
      }),
    );

    await service.runDaily();

    const savedAggregates = repository.saveAggregate.mock.calls.map(
      (call) => call[0],
    );
    expect(savedAggregates.every((a) => a.stackedCount === 1)).toBe(true);
    expect(savedAggregates.every((a) => a.universeSize === 2)).toBe(true);
  });

  it('counts a young symbol in the universe and its stacked state', async () => {
    universeService.fetchUniverse.mockResolvedValue({
      scan_date: '2026-08-31',
      universe_size: 3,
      symbols: ['AAPL', 'MSFT', 'NEWCO'],
    });
    getCachedHistoricalData.execute.mockImplementation(({ symbol }) =>
      Promise.resolve({
        historicalData: {
          symbol,
          dateRange: FAKE_DATE_RANGE,
          pricePoints:
            symbol.value === 'NEWCO' ? risingCandles.slice(-120) : candles,
        },
      }),
    );

    await service.runDaily();

    const savedAggregates = repository.saveAggregate.mock.calls.map(
      (call) => call[0],
    );
    expect(savedAggregates).toHaveLength(5);
    expect(savedAggregates.every((a) => a.universeSize === 3)).toBe(true);
    expect(savedAggregates.every((a) => a.stackedCount === 1)).toBe(true);
  });

  it('marks missing symbols and flags the run partial above the 5% threshold', async () => {
    universeService.fetchUniverse.mockResolvedValue({
      scan_date: '2026-08-31',
      universe_size: 20,
      symbols: Array.from({ length: 20 }, (_, i) => `SYM${i}`),
    });

    getCachedHistoricalData.execute.mockImplementation(({ symbol }) => {
      if (symbol.value.startsWith('SYM') && Number(symbol.value.slice(3)) < 2) {
        return Promise.reject(new Error('Yahoo fetch failed'));
      }
      return Promise.resolve({
        historicalData: {
          symbol,
          dateRange: FAKE_DATE_RANGE,
          pricePoints: candles,
        },
      });
    });

    const result = await service.runDaily();

    const latest = result.aggregates[result.aggregates.length - 1];
    expect(latest.partial).toBe(true);
    expect(latest.missingSymbols.sort()).toEqual(['SYM0', 'SYM1']);
  });

  it('is idempotent: recomputing the same sessions upserts rather than duplicates', async () => {
    await service.runDaily();
    await service.runDaily();

    expect(repository.saveAggregate).toHaveBeenCalledTimes(10);
    const firstRunLatest = repository.saveAggregate.mock.calls[4][0];
    const secondRunLatest = repository.saveAggregate.mock.calls[9][0];
    expect(secondRunLatest.newHighs).toBe(firstRunLatest.newHighs);
    expect(secondRunLatest.date.toISOString()).toBe(
      firstRunLatest.date.toISOString(),
    );
  });

  it('still persists membership when every symbol fails to fetch candles', async () => {
    getCachedHistoricalData.execute.mockRejectedValue(
      new Error('Yahoo is down'),
    );

    await expect(service.runDaily()).rejects.toThrow(
      'Unable to determine trading sessions',
    );

    expect(repository.saveMembership).toHaveBeenCalledTimes(1);
    expect(repository.saveAggregate).not.toHaveBeenCalled();
  });

  it('skips a session the data provider has published for only a few symbols', async () => {
    const symbols = Array.from({ length: 20 }, (_, i) => `SYM${i}`);
    const aheadCandles = buildDailyPricePoints(sessionCount + 1);

    universeService.fetchUniverse.mockResolvedValue({
      scan_date: '2026-08-31',
      universe_size: symbols.length,
      symbols,
    });
    getCachedHistoricalData.execute.mockImplementation(({ symbol }) =>
      Promise.resolve({
        historicalData: {
          symbol,
          dateRange: FAKE_DATE_RANGE,
          pricePoints: symbol.value === 'SYM0' ? aheadCandles : candles,
        },
      }),
    );

    const result = await service.runDaily();

    expect(result.sessionsRecomputed).toHaveLength(4);
    expect(repository.saveAggregate).toHaveBeenCalledTimes(4);
    const savedAggregates = repository.saveAggregate.mock.calls.map(
      (call) => call[0],
    );
    expect(savedAggregates.every((a) => a.universeSize === 20)).toBe(true);
  });

  describe('runBackfill', () => {
    it('does not persist membership', async () => {
      await service.runBackfill(5);

      expect(repository.saveMembership).not.toHaveBeenCalled();
    });

    it('uses a longer candle lookback window than the daily run', async () => {
      await service.runDaily();
      const dailyRange =
        getCachedHistoricalData.execute.mock.calls[0][0].dateRange;

      getCachedHistoricalData.execute.mockClear();

      await service.runBackfill(5);
      const backfillRange =
        getCachedHistoricalData.execute.mock.calls[0][0].dateRange;

      const dailyDays = dailyRange.getDaysDifference();
      const backfillDays = backfillRange.getDaysDifference();
      expect(backfillDays).toBeGreaterThan(dailyDays);
      expect(backfillDays).toBeGreaterThanOrEqual(
        REQUIRED_TRAILING_SESSIONS + 60,
      );
    });

    it('recomputes the requested number of sessions and flags them backfilled', async () => {
      const result = await service.runBackfill(5);

      expect(result.sessionsRecomputed).toHaveLength(5);
      expect(repository.saveAggregate).toHaveBeenCalledTimes(5);
      const savedAggregates = repository.saveAggregate.mock.calls.map(
        (call) => call[0],
      );
      expect(savedAggregates.every((a) => a.backfilled)).toBe(true);
    });

    it('writes the stacked count through the same per-session path as the daily run', async () => {
      getCachedHistoricalData.execute.mockImplementation(({ symbol }) =>
        Promise.resolve({
          historicalData: {
            symbol,
            dateRange: FAKE_DATE_RANGE,
            pricePoints: symbol.value === 'MSFT' ? risingCandles : candles,
          },
        }),
      );

      await service.runBackfill(5);

      const savedAggregates = repository.saveAggregate.mock.calls.map(
        (call) => call[0],
      );
      expect(savedAggregates.every((a) => a.stackedCount === 1)).toBe(true);
    });
  });
});
