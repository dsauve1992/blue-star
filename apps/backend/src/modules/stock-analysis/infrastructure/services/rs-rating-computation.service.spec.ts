import { RsRatingComputationServiceImpl } from './rs-rating-computation.service';
import { RsRatingScreenerService } from '../../domain/services/rs-rating-screener.service';
import { RsRatingRepository } from '../../domain/repositories/rs-rating.repository.interface';
import { RsRating } from '../../domain/value-objects/rs-rating';

describe('RsRatingComputationServiceImpl', () => {
  let screener: jest.Mocked<RsRatingScreenerService>;
  let repository: jest.Mocked<RsRatingRepository>;
  let service: RsRatingComputationServiceImpl;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-05T10:00:00Z'));
    screener = { fetchRsRatings: jest.fn() };
    repository = {
      saveRatings: jest.fn(),
      getLatestRatings: jest.fn(),
      getAllForLatestDate: jest.fn(),
    };
    service = new RsRatingComputationServiceImpl(screener, repository);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('rejects an empty scan without saving any ratings', async () => {
    screener.fetchRsRatings.mockResolvedValue([]);

    await expect(service.computeRsRatings()).rejects.toThrow(
      'RS rating scan returned no ratings',
    );
    expect(repository.saveRatings).not.toHaveBeenCalled();
  });

  it('saves the screened ratings with one shared computedAt', async () => {
    screener.fetchRsRatings.mockResolvedValue([
      { symbol: 'NVDA', rsRating: 99, weightedScore: 1.8 },
      { symbol: 'AVGO', rsRating: 95, weightedScore: 1.5 },
    ]);

    await service.computeRsRatings();

    const computedAt = new Date('2026-12-05T10:00:00Z');
    expect(repository.saveRatings).toHaveBeenCalledWith([
      RsRating.of({
        symbol: 'NVDA',
        rsRating: 99,
        weightedScore: 1.8,
        computedAt,
      }),
      RsRating.of({
        symbol: 'AVGO',
        rsRating: 95,
        weightedScore: 1.5,
        computedAt,
      }),
    ]);
    const [saved] = repository.saveRatings.mock.calls[0];
    expect(saved[0].computedAt).toBe(saved[1].computedAt);
  });
});
