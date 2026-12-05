import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { DatabaseService } from '../../../../../config/database.service';
import { Symbol } from '../../../../../shared/value-objects/symbol';
import { PricePoint } from '../../../domain/value-objects/price-point';
import { MarketDataCacheRepository } from '../../../domain/repositories/market-data-cache.repository.interface';
import { MarketDataCacheRepositoryImpl } from '../market-data-cache.repository';
import { MARKET_DATA_CACHE_REPOSITORY } from '../../../constants/tokens';

describe('MarketDataCacheRepository Integration', () => {
  let module: TestingModule;
  let repository: MarketDataCacheRepository;
  let databaseService: DatabaseService;
  const symbol = Symbol.of('AAPL');

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [await ConfigModule.forRoot({ isGlobal: true })],
      providers: [
        DatabaseService,
        {
          provide: MARKET_DATA_CACHE_REPOSITORY,
          useClass: MarketDataCacheRepositoryImpl,
        },
      ],
    }).compile();

    await module.init();

    repository = module.get<MarketDataCacheRepository>(
      MARKET_DATA_CACHE_REPOSITORY,
    );
    databaseService = module.get<DatabaseService>(DatabaseService);
  });

  afterAll(async () => {
    if (module) await module.close();
  });

  beforeEach(async () => {
    await databaseService.query('DELETE FROM market_data_cache');
  });

  it('reads a saved daily bar back at UTC midnight of the same date', async () => {
    await repository.savePricePoints(
      symbol,
      [
        PricePoint.of(
          new Date('2026-11-02T00:00:00.000Z'),
          100,
          110,
          95,
          105,
          1000,
        ),
      ],
      '1d',
    );

    const bars = await repository.findBySymbolAndDateRange(
      symbol,
      new Date('2026-11-01T00:00:00.000Z'),
      new Date('2026-11-03T00:00:00.000Z'),
      '1d',
    );

    expect(bars.map((bar) => bar.date.toISOString())).toEqual([
      '2026-11-02T00:00:00.000Z',
    ]);
  });
});
