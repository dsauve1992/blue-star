import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { DatabaseService } from '../../../../../config/database.service';
import { RsRatingRepository } from '../../../domain/repositories/rs-rating.repository.interface';
import { RsRatingRepositoryImpl } from '../rs-rating.repository';
import { RsRating } from '../../../domain/value-objects/rs-rating';
import { RS_RATING_REPOSITORY } from '../../../constants/tokens';

describe('RsRatingRepository Integration', () => {
  let module: TestingModule;
  let repository: RsRatingRepository;
  let databaseService: DatabaseService;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [await ConfigModule.forRoot({ isGlobal: true })],
      providers: [
        DatabaseService,
        {
          provide: RS_RATING_REPOSITORY,
          useClass: RsRatingRepositoryImpl,
        },
      ],
    }).compile();

    await module.init();

    repository = module.get<RsRatingRepository>(RS_RATING_REPOSITORY);
    databaseService = module.get<DatabaseService>(DatabaseService);
  });

  afterAll(async () => {
    if (module) await module.close();
  });

  beforeEach(async () => {
    await databaseService.query('DELETE FROM rs_ratings');
  });

  const rating = (
    symbol: string,
    rsRating: number,
    weightedScore: number,
    computedAt: string,
  ) =>
    RsRating.of({
      symbol,
      rsRating,
      weightedScore,
      computedAt: new Date(computedAt),
    });

  it('reads back ratings ordered by rs_rating DESC with weightedScore as a number', async () => {
    await repository.saveRatings([
      rating('AMD', 88, 9.5, '2026-05-24'),
      rating('NVDA', 95, 12.3456, '2026-05-24'),
    ]);

    const result = await repository.getLatestRatings(['AMD', 'NVDA']);

    expect(result.map((r) => r.symbol)).toEqual(['NVDA', 'AMD']);
    expect(result.map((r) => r.rsRating)).toEqual([95, 88]);
    expect(typeof result[0].weightedScore).toBe('number');
    expect(result[0].weightedScore).toBeCloseTo(12.3456, 4);
    expect(result[1].weightedScore).toBeCloseTo(9.5, 4);
  });

  it('upserts on (symbol, computed_at) instead of duplicating', async () => {
    await repository.saveRatings([rating('NVDA', 50, 5.0, '2026-05-24')]);
    await repository.saveRatings([rating('NVDA', 90, 11.0, '2026-05-24')]);

    const result = await repository.getLatestRatings(['NVDA']);

    expect(result).toHaveLength(1);
    expect(result[0].rsRating).toBe(90);
    expect(result[0].weightedScore).toBeCloseTo(11.0, 4);
  });

  describe('when a symbol is missing from the latest run', () => {
    beforeEach(async () => {
      await repository.saveRatings([
        rating('NVDA', 60, 6.0, '2026-05-17'),
        rating('AMD', 70, 7.0, '2026-05-17'),
        rating('NVDA', 95, 12.0, '2026-05-24'),
      ]);
    });

    it('getLatestRatings returns only the latest run and never falls back to an older rating', async () => {
      const result = await repository.getLatestRatings(['NVDA', 'AMD']);

      expect(result).toHaveLength(1);
      expect(result[0].symbol).toBe('NVDA');
      expect(result[0].rsRating).toBe(95);
    });

    it('getAllForLatestDate returns only the latest run', async () => {
      const result = await repository.getAllForLatestDate();

      expect(result).toHaveLength(1);
      expect(result[0].symbol).toBe('NVDA');
      expect(result[0].rsRating).toBe(95);
    });
  });

  it('getLatestRatings resolves to [] without querying for an empty symbol list', async () => {
    const querySpy = jest.spyOn(databaseService, 'query');

    await expect(repository.getLatestRatings([])).resolves.toEqual([]);

    expect(querySpy).not.toHaveBeenCalled();
    querySpy.mockRestore();
  });
});
