import { DateRange } from '../../../../shared/value-objects/date-range';
import type {
  HistoricalData,
  MarketDataService,
} from '../../domain/services/market-data.service';
import type { MarketDataCacheRepository } from '../../domain/repositories/market-data-cache.repository.interface';
import { PricePoint } from '../../domain/value-objects/price-point';
import { Symbol } from '../../../../shared/value-objects/symbol';
import { CachedMarketDataService } from './cached-market-data.service';

describe('CachedMarketDataService', () => {
  let service: CachedMarketDataService;
  let marketDataService: jest.Mocked<MarketDataService>;
  let cacheRepository: jest.Mocked<MarketDataCacheRepository>;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2025-02-04T12:00:00.000Z'));

    marketDataService = {
      getHistoricalData: jest.fn(),
    };

    cacheRepository = {
      findBySymbolAndDateRange: jest.fn(),
      savePricePoints: jest.fn(),
    };

    service = new CachedMarketDataService(marketDataService, cacheRepository);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function point(date: string, close: number): PricePoint {
    return PricePoint.of(
      new Date(date),
      close - 1,
      close + 1,
      close - 2,
      close,
      1000,
    );
  }

  function historicalData(
    symbol: Symbol,
    dateRange: DateRange,
    pricePoints: PricePoint[],
  ): HistoricalData {
    return {
      symbol,
      dateRange,
      pricePoints,
    };
  }

  it('should return cached weekly data without fetching when cache is complete and fresh', async () => {
    const symbol = Symbol.of('XLK');
    const dateRange = DateRange.of(
      new Date('2025-01-01T00:00:00.000Z'),
      new Date('2025-01-31T00:00:00.000Z'),
    );
    const cachedPricePoints = [
      point('2025-01-01T00:00:00.000Z', 100),
      point('2025-01-08T00:00:00.000Z', 101),
      point('2025-01-15T00:00:00.000Z', 102),
      point('2025-01-22T00:00:00.000Z', 103),
      point('2025-01-30T00:00:00.000Z', 104),
    ];
    cacheRepository.findBySymbolAndDateRange.mockResolvedValue(
      cachedPricePoints,
    );

    const result = await service.getHistoricalData(symbol, dateRange, '1wk');

    expect(cacheRepository.findBySymbolAndDateRange).toHaveBeenNthCalledWith(
      1,
      symbol,
      dateRange.startDate,
      dateRange.endDate,
      '1wk',
    );
    expect(marketDataService.getHistoricalData).not.toHaveBeenCalled();
    expect(result).toEqual(
      historicalData(symbol, dateRange, cachedPricePoints),
    );
  });

  it('should fetch and persist weekly data when the cache is incomplete', async () => {
    const symbol = Symbol.of('XLF');
    const dateRange = DateRange.of(
      new Date('2025-01-01T00:00:00.000Z'),
      new Date('2025-01-31T00:00:00.000Z'),
    );
    const cachedPricePoints = [
      point('2025-01-01T00:00:00.000Z', 200),
      point('2025-01-08T00:00:00.000Z', 201),
    ];
    const fetchedPricePoints = [
      point('2025-01-15T00:00:00.000Z', 202),
      point('2025-01-22T00:00:00.000Z', 203),
      point('2025-01-29T00:00:00.000Z', 204),
    ];
    cacheRepository.findBySymbolAndDateRange.mockResolvedValue(
      cachedPricePoints,
    );
    marketDataService.getHistoricalData.mockResolvedValue(
      historicalData(symbol, dateRange, fetchedPricePoints),
    );

    const result = await service.getHistoricalData(symbol, dateRange, '1wk');

    expect(marketDataService.getHistoricalData).toHaveBeenNthCalledWith(
      1,
      symbol,
      dateRange,
      '1wk',
      undefined,
    );
    expect(cacheRepository.savePricePoints).toHaveBeenNthCalledWith(
      1,
      symbol,
      fetchedPricePoints,
      '1wk',
    );
    expect(result).toEqual(
      historicalData(symbol, dateRange, [
        ...cachedPricePoints,
        ...fetchedPricePoints,
      ]),
    );
  });

  it('should return stale cache data when fetch fails but partial cache exists', async () => {
    const symbol = Symbol.of('XLV');
    const dateRange = DateRange.of(
      new Date('2025-01-01T00:00:00.000Z'),
      new Date('2025-01-31T00:00:00.000Z'),
    );
    const cachedPricePoints = [
      point('2025-01-01T00:00:00.000Z', 150),
      point('2025-01-08T00:00:00.000Z', 151),
    ];
    cacheRepository.findBySymbolAndDateRange.mockResolvedValue(
      cachedPricePoints,
    );
    marketDataService.getHistoricalData.mockRejectedValue(
      new Error('Network error'),
    );

    const result = await service.getHistoricalData(symbol, dateRange, '1wk');

    expect(result.pricePoints).toEqual(cachedPricePoints);
  });

  it('should throw when fetch fails and cache is empty', async () => {
    const symbol = Symbol.of('XLE');
    const dateRange = DateRange.of(
      new Date('2025-01-01T00:00:00.000Z'),
      new Date('2025-01-31T00:00:00.000Z'),
    );
    cacheRepository.findBySymbolAndDateRange.mockResolvedValue([]);
    marketDataService.getHistoricalData.mockRejectedValue(
      new Error('Network error'),
    );

    await expect(
      service.getHistoricalData(symbol, dateRange, '1wk'),
    ).rejects.toThrow(
      `Failed to fetch historical data for ${symbol.value} and no cached data available`,
    );
  });

  it('should re-fetch when cache is stale', async () => {
    const symbol = Symbol.of('XLB');
    const dateRange = DateRange.of(
      new Date('2025-01-01T00:00:00.000Z'),
      new Date('2025-01-31T00:00:00.000Z'),
    );
    // Latest cached point is 10 days ago — exceeds 7-day staleness for '1wk'
    const stalePoint = point('2025-01-25T00:00:00.000Z', 200);
    const freshPoints = [
      point('2025-01-01T00:00:00.000Z', 200),
      point('2025-01-08T00:00:00.000Z', 201),
      point('2025-01-15T00:00:00.000Z', 202),
      point('2025-01-22T00:00:00.000Z', 203),
      point('2025-01-29T00:00:00.000Z', 204),
    ];
    cacheRepository.findBySymbolAndDateRange.mockResolvedValue([stalePoint]);
    marketDataService.getHistoricalData.mockResolvedValue(
      historicalData(symbol, dateRange, freshPoints),
    );

    await service.getHistoricalData(symbol, dateRange, '1wk');

    expect(marketDataService.getHistoricalData).toHaveBeenCalled();
    expect(cacheRepository.savePricePoints).toHaveBeenCalled();
  });

  it('should bypass cache for non-cacheable intervals like 3mo', async () => {
    const symbol = Symbol.of('SPY');
    const dateRange = DateRange.of(
      new Date('2024-01-01T00:00:00.000Z'),
      new Date('2025-01-01T00:00:00.000Z'),
    );
    const points = [point('2024-04-01T00:00:00.000Z', 500)];
    marketDataService.getHistoricalData.mockResolvedValue(
      historicalData(symbol, dateRange, points),
    );

    const result = await service.getHistoricalData(symbol, dateRange, '3mo');

    expect(cacheRepository.findBySymbolAndDateRange).not.toHaveBeenCalled();
    expect(result.pricePoints).toEqual(points);
  });

  it('should bypass cache for intraday intervals', async () => {
    const symbol = Symbol.of('QQQ');
    const dateRange = DateRange.of(
      new Date('2025-01-01T00:00:00.000Z'),
      new Date('2025-01-02T00:00:00.000Z'),
    );
    const intradayPoints = [
      point('2025-01-02T14:30:00.000Z', 300),
      point('2025-01-02T14:35:00.000Z', 301),
    ];
    marketDataService.getHistoricalData.mockResolvedValue(
      historicalData(symbol, dateRange, intradayPoints),
    );

    const result = await service.getHistoricalData(symbol, dateRange, '5m');

    expect(cacheRepository.findBySymbolAndDateRange).not.toHaveBeenCalled();
    expect(cacheRepository.savePricePoints).not.toHaveBeenCalled();
    expect(marketDataService.getHistoricalData).toHaveBeenNthCalledWith(
      1,
      symbol,
      dateRange,
      '5m',
      undefined,
    );
    expect(result).toEqual(historicalData(symbol, dateRange, intradayPoints));
  });

  it('should re-fetch when the cache ends more than one day before the requested end date', async () => {
    const symbol = Symbol.of('XLE');
    const dateRange = DateRange.of(
      new Date('2025-01-01T00:00:00.000Z'),
      new Date('2025-02-04T00:00:00.000Z'),
    );
    const cachedPricePoints = [
      point('2025-01-01T00:00:00.000Z', 100),
      point('2025-02-01T00:00:00.000Z', 101),
    ];
    const fetchedPricePoints = [point('2025-02-03T00:00:00.000Z', 102)];
    cacheRepository.findBySymbolAndDateRange.mockResolvedValue(
      cachedPricePoints,
    );
    marketDataService.getHistoricalData.mockResolvedValue(
      historicalData(symbol, dateRange, fetchedPricePoints),
    );

    await service.getHistoricalData(symbol, dateRange, '1d');

    expect(marketDataService.getHistoricalData).toHaveBeenCalledTimes(1);
  });

  describe('daily cache end completeness', () => {
    const symbol = Symbol.of('SPY');

    function requestDaily(
      newestCachedBar: string,
      endDate: string,
    ): Promise<unknown> {
      jest.setSystemTime(new Date(endDate));
      const dateRange = DateRange.of(
        new Date('2026-11-01T00:00:00.000Z'),
        new Date(endDate),
      );
      cacheRepository.findBySymbolAndDateRange.mockResolvedValue([
        point('2026-11-01T00:00:00.000Z', 100),
        point(newestCachedBar, 101),
      ]);
      marketDataService.getHistoricalData.mockResolvedValue(
        historicalData(symbol, dateRange, [point(endDate, 102)]),
      );
      return service.getHistoricalData(symbol, dateRange, '1d');
    }

    it('should re-fetch when the close after the newest cached bar has passed', async () => {
      await requestDaily(
        '2026-11-23T00:00:00.000Z',
        '2026-11-24T22:50:00.000Z',
      );

      expect(marketDataService.getHistoricalData).toHaveBeenCalledTimes(1);
    });

    it('should not re-fetch before the next close when the newest bar is the last close', async () => {
      await requestDaily(
        '2026-11-23T00:00:00.000Z',
        '2026-11-24T13:00:00.000Z',
      );

      expect(marketDataService.getHistoricalData).not.toHaveBeenCalled();
    });

    it('should not re-fetch on a weekend when the newest bar is Friday', async () => {
      await requestDaily(
        '2026-11-27T00:00:00.000Z',
        '2026-11-29T15:00:00.000Z',
      );

      expect(marketDataService.getHistoricalData).not.toHaveBeenCalled();
    });
  });

  describe('cache start off a bar date', () => {
    const symbol = Symbol.of('SPY');
    const now = '2026-11-24T15:00:00.000Z';

    function request(
      interval: '1d' | '1wk' | '1mo',
      start: string,
      cachedBars: string[],
      requestTime = now,
    ): Promise<unknown> {
      jest.setSystemTime(new Date(requestTime));
      const dateRange = DateRange.of(new Date(start), new Date(requestTime));
      cacheRepository.findBySymbolAndDateRange.mockResolvedValue(
        cachedBars.map((bar) => point(`${bar}T00:00:00.000Z`, 100)),
      );
      marketDataService.getHistoricalData.mockResolvedValue(
        historicalData(symbol, dateRange, [point(requestTime, 102)]),
      );
      return service.getHistoricalData(symbol, dateRange, interval);
    }

    it.each([
      [
        '1wk start Mon (control)',
        '1wk',
        '2026-06-08T00:00:00.000Z',
        ['2026-06-08', '2026-06-15', '2026-11-23'],
      ],
      [
        '1wk start Wed',
        '1wk',
        '2026-06-03T00:00:00.000Z',
        ['2026-06-08', '2026-06-15', '2026-11-23'],
      ],
      [
        '1d start Mon (control)',
        '1d',
        '2026-11-02T00:00:00.000Z',
        ['2026-11-02', '2026-11-23'],
      ],
      [
        '1d start Sun',
        '1d',
        '2026-11-01T00:00:00.000Z',
        ['2026-11-02', '2026-11-23'],
      ],
    ] as const)(
      '%s is served from cache',
      async (_label, interval, start, bars) => {
        await request(interval, start, [...bars]);

        expect(marketDataService.getHistoricalData).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['1mo start mid-month', '2026-06-15T00:00:00.000Z'],
      ['1mo start on the 1st', '2026-07-01T00:00:00.000Z'],
    ])('%s is served from cache', async (_label, start) => {
      await request(
        '1mo',
        start,
        ['2026-07-01', '2026-11-01'],
        '2026-11-02T15:00:00.000Z',
      );

      expect(marketDataService.getHistoricalData).not.toHaveBeenCalled();
    });

    it('should re-fetch a daily cache whose earliest bar is Tuesday when the start is Monday', async () => {
      await request('1d', '2026-11-02T00:00:00.000Z', [
        '2026-11-03',
        '2026-11-23',
      ]);

      expect(marketDataService.getHistoricalData).toHaveBeenCalledTimes(1);
    });

    it('should still re-fetch a weekly cache on Wednesday when the newest bar is Monday', async () => {
      await request(
        '1wk',
        '2026-06-03T00:00:00.000Z',
        ['2026-06-08', '2026-11-23'],
        '2026-11-25T15:00:00.000Z',
      );

      expect(marketDataService.getHistoricalData).toHaveBeenCalledTimes(1);
    });
  });

  describe('in-progress daily bar', () => {
    const symbol = Symbol.of('SPY');
    const bars = ['2026-11-27', '2026-11-30', '2026-12-01'];

    function fetchDaily(
      requestTime: string,
      fetchedBars: string[],
    ): Promise<HistoricalData> {
      jest.setSystemTime(new Date(requestTime));
      const dateRange = DateRange.of(
        new Date('2026-11-02T00:00:00.000Z'),
        new Date(requestTime),
      );
      cacheRepository.findBySymbolAndDateRange.mockResolvedValue([]);
      marketDataService.getHistoricalData.mockResolvedValue(
        historicalData(
          symbol,
          dateRange,
          fetchedBars.map((bar, index) =>
            point(`${bar}T14:30:00.000Z`, 100 + index),
          ),
        ),
      );
      return service.getHistoricalData(symbol, dateRange, '1d');
    }

    function savedDates(): string[] {
      return cacheRepository.savePricePoints.mock.calls[0][1].map((saved) =>
        saved.date.toISOString().slice(0, 10),
      );
    }

    it('should not persist the bar of a session still in progress and still return it', async () => {
      const result = await fetchDaily('2026-12-01T15:00:00.000Z', bars);

      expect(savedDates()).toEqual(['2026-11-27', '2026-11-30']);
      expect(result.pricePoints.at(-1)?.date).toEqual(
        new Date('2026-12-01T14:30:00.000Z'),
      );
    });

    it('should persist the session bar once the close has passed', async () => {
      await fetchDaily('2026-12-01T22:00:00.000Z', bars);

      expect(savedDates()).toEqual(bars);
    });

    it('should persist Friday bar on the weekend', async () => {
      await fetchDaily('2026-12-05T15:00:00.000Z', ['2026-12-04']);

      expect(savedDates()).toEqual(['2026-12-04']);
    });

    it('should not save when only the in-progress bar is returned', async () => {
      await fetchDaily('2026-12-01T15:00:00.000Z', ['2026-12-01']);

      expect(cacheRepository.savePricePoints).not.toHaveBeenCalled();
    });

    it.each(['1wk', '1mo'] as const)(
      'should persist an in-progress %s bar unfiltered',
      async (interval) => {
        jest.setSystemTime(new Date('2026-12-01T15:00:00.000Z'));
        const dateRange = DateRange.of(
          new Date('2026-06-01T00:00:00.000Z'),
          new Date('2026-12-01T15:00:00.000Z'),
        );
        const fetched = [point('2026-12-01T00:00:00.000Z', 100)];
        cacheRepository.findBySymbolAndDateRange.mockResolvedValue([]);
        marketDataService.getHistoricalData.mockResolvedValue(
          historicalData(symbol, dateRange, fetched),
        );

        await service.getHistoricalData(symbol, dateRange, interval);

        expect(cacheRepository.savePricePoints).toHaveBeenCalledWith(
          symbol,
          fetched,
          interval,
        );
      },
    );

    it('should refetch the final close in the evening after a mid-session read', async () => {
      const stored = new Map<string, PricePoint>();
      const dateKey = (pricePoint: PricePoint): string =>
        pricePoint.date.toISOString().slice(0, 10);
      [
        point('2026-11-02T00:00:00.000Z', 99),
        point('2026-11-26T14:30:00.000Z', 99),
        point('2026-11-27T14:30:00.000Z', 100),
      ].forEach((seed) => stored.set(dateKey(seed), seed));
      cacheRepository.findBySymbolAndDateRange.mockImplementation(
        (_symbol, start, end) =>
          Promise.resolve(
            [...stored.values()].filter(
              (candidate) => candidate.date >= start && candidate.date <= end,
            ),
          ),
      );
      cacheRepository.savePricePoints.mockImplementation(
        (_symbol, pricePoints) => {
          pricePoints.forEach((saved) => stored.set(dateKey(saved), saved));
          return Promise.resolve();
        },
      );
      const rangeEndingAt = (end: string): DateRange =>
        DateRange.of(new Date('2026-11-02T00:00:00.000Z'), new Date(end));

      jest.setSystemTime(new Date('2026-12-01T15:00:00.000Z'));
      marketDataService.getHistoricalData.mockResolvedValueOnce(
        historicalData(symbol, rangeEndingAt('2026-12-01T15:00:00.000Z'), [
          point('2026-11-27T14:30:00.000Z', 100),
          point('2026-11-30T14:30:00.000Z', 101),
          point('2026-12-01T14:30:00.000Z', 150),
        ]),
      );
      await service.getHistoricalData(
        symbol,
        rangeEndingAt('2026-12-01T15:00:00.000Z'),
        '1d',
      );

      jest.setSystemTime(new Date('2026-12-02T01:00:00.000Z'));
      marketDataService.getHistoricalData.mockResolvedValueOnce(
        historicalData(symbol, rangeEndingAt('2026-12-02T01:00:00.000Z'), [
          point('2026-12-01T14:30:00.000Z', 103),
        ]),
      );
      const evening = await service.getHistoricalData(
        symbol,
        rangeEndingAt('2026-12-02T01:00:00.000Z'),
        '1d',
      );

      expect(marketDataService.getHistoricalData).toHaveBeenCalledTimes(2);
      expect(evening.pricePoints.at(-1)?.close).toBe(103);
    });
  });
});
