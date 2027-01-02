import { GetOrFetchStockClassificationUseCase } from './get-or-fetch-stock-classification.use-case';
import { InvariantError } from '../domain/domain-errors';
import { StockClassification } from '../domain/entities/stock-classification.entity';
import type { StockClassificationRepository } from '../domain/repositories/stock-classification.repository.interface';
import type {
  RawStockClassification,
  StockClassifierService,
} from '../domain/services/stock-classifier.service';

const HOUR_MS = 60 * 60 * 1000;

function cachedRow(overrides: {
  industryKey?: string | null;
  industryGroup?: string | null;
  ageMs?: number;
}): StockClassification {
  return StockClassification.fromData({
    ticker: 'AAPL',
    sector: 'Technology',
    industry: 'Consumer Electronics',
    industryKey: overrides.industryKey ?? null,
    industryGroup: overrides.industryGroup ?? null,
    classifiedAt: new Date(Date.now() - (overrides.ageMs ?? 0)),
  });
}

describe('GetOrFetchStockClassificationUseCase', () => {
  let repository: jest.Mocked<StockClassificationRepository>;
  let classifier: jest.Mocked<StockClassifierService>;
  let useCase: GetOrFetchStockClassificationUseCase;

  const classifierReturns = (raw: Partial<RawStockClassification>) =>
    classifier.classify.mockResolvedValue({
      ticker: 'AAPL',
      sector: '',
      industry: '',
      industryKey: '',
      ...raw,
    });

  beforeEach(() => {
    repository = {
      findByTicker: jest.fn(),
      save: jest.fn(),
    } as unknown as jest.Mocked<StockClassificationRepository>;
    classifier = { classify: jest.fn() };
    useCase = new GetOrFetchStockClassificationUseCase(repository, classifier);
  });

  it.each(['^GSPC', 'NYSE:CIEN'])(
    'rejects %s with an InvariantError before touching the repository or classifier',
    async (ticker) => {
      await expect(useCase.execute(ticker)).rejects.toBeInstanceOf(
        InvariantError,
      );
      expect(repository.findByTicker).not.toHaveBeenCalled();
      expect(classifier.classify).not.toHaveBeenCalled();
    },
  );

  it('passes a leading-digit ticker to the classifier', async () => {
    repository.findByTicker.mockResolvedValue(null);
    classifierReturns({});

    await useCase.execute('0700.hk');

    expect(classifier.classify).toHaveBeenCalledWith('0700.HK');
  });

  it('returns a cached row with a group without calling the classifier', async () => {
    const cached = cachedRow({
      industryKey: 'specialty-chemicals',
      industryGroup: 'Materials',
    });
    repository.findByTicker.mockResolvedValue(cached);

    await expect(useCase.execute('aapl')).resolves.toBe(cached);
    expect(classifier.classify).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('re-classifies a null-group row older than the retry window and saves the result', async () => {
    repository.findByTicker.mockResolvedValue(
      cachedRow({ ageMs: 25 * HOUR_MS }),
    );
    classifierReturns({
      sector: 'Basic Materials',
      industry: 'Specialty Chemicals',
      industryKey: 'specialty-chemicals',
    });

    const result = await useCase.execute('AAPL');

    expect(classifier.classify).toHaveBeenCalledWith('AAPL');
    expect(result.industryGroup).toBe('Materials');
    expect(repository.save).toHaveBeenCalledWith(result);
  });

  it('returns a null-group row inside the retry window without calling the classifier', async () => {
    const cached = cachedRow({ ageMs: HOUR_MS });
    repository.findByTicker.mockResolvedValue(cached);

    await expect(useCase.execute('AAPL')).resolves.toBe(cached);
    expect(classifier.classify).not.toHaveBeenCalled();
  });

  it('re-stamps the cached row when the classifier returns an empty industryKey so the next retry waits another window', async () => {
    const cached = cachedRow({ ageMs: 25 * HOUR_MS });
    repository.findByTicker.mockResolvedValue(cached);
    classifierReturns({});

    await useCase.execute('AAPL');

    expect(repository.save).toHaveBeenCalledTimes(1);
    const saved = repository.save.mock.calls[0][0];
    expect(saved.sector).toBe(cached.sector);
    expect(saved.industry).toBe(cached.industry);
    expect(Date.now() - saved.classifiedAt.getTime()).toBeLessThan(1000);

    repository.findByTicker.mockResolvedValue(saved);
    classifier.classify.mockClear();

    await useCase.execute('AAPL');

    expect(classifier.classify).not.toHaveBeenCalled();
  });

  it('saves an empty classification when nothing is cached', async () => {
    repository.findByTicker.mockResolvedValue(null);
    classifierReturns({});

    const result = await useCase.execute('AAPL');

    expect(result.industryGroup).toBeNull();
    expect(repository.save).toHaveBeenCalledWith(result);
  });

  it('heals a cached row whose industryKey is mapped, without calling the classifier', async () => {
    repository.findByTicker.mockResolvedValue(
      cachedRow({ industryKey: 'specialty-chemicals', ageMs: HOUR_MS }),
    );

    const result = await useCase.execute('AAPL');

    expect(classifier.classify).not.toHaveBeenCalled();
    expect(result.industryGroup).toBe('Materials');
    expect(repository.save).toHaveBeenCalledWith(result);
  });

  it('stores a null industryGroup for an unmapped non-empty industryKey and saves it', async () => {
    repository.findByTicker.mockResolvedValue(null);
    classifierReturns({ industryKey: 'not-a-real-industry' });

    const result = await useCase.execute('AAPL');

    expect(result.industryKey).toBe('not-a-real-industry');
    expect(result.industryGroup).toBeNull();
    expect(repository.save).toHaveBeenCalledWith(result);
  });

  describe('when the classifier fails', () => {
    const failure = new Error('yfinance down');

    beforeEach(() => {
      classifier.classify.mockRejectedValue(failure);
    });

    it('rejects without saving when nothing is cached', async () => {
      repository.findByTicker.mockResolvedValue(null);

      await expect(useCase.execute('AAPL')).rejects.toBe(failure);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('rejects without re-stamping a null-group row older than the retry window', async () => {
      repository.findByTicker.mockResolvedValue(
        cachedRow({ ageMs: 25 * HOUR_MS }),
      );

      await expect(useCase.execute('AAPL')).rejects.toBe(failure);
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('retries the classifier on every call and never saves', async () => {
      repository.findByTicker.mockResolvedValue(
        cachedRow({ ageMs: 25 * HOUR_MS }),
      );

      await expect(useCase.execute('AAPL')).rejects.toBe(failure);
      await expect(useCase.execute('AAPL')).rejects.toBe(failure);

      expect(classifier.classify).toHaveBeenCalledTimes(2);
      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  describe('executeMany', () => {
    beforeEach(() => {
      repository.findByTicker.mockResolvedValue(null);
    });

    it('returns the other tickers when one ticker fails to classify', async () => {
      classifier.classify.mockImplementation((ticker) =>
        ticker === 'BAD'
          ? Promise.reject(new Error('yfinance down'))
          : Promise.resolve({
              ticker,
              sector: '',
              industry: '',
              industryKey: '',
            }),
      );

      const result = await useCase.executeMany(['BAD', 'GOOD']);

      expect([...result.keys()]).toEqual(['GOOD']);
      expect(repository.save).toHaveBeenCalledTimes(1);
    });

    it('keys results by the upper-cased ticker', async () => {
      classifierReturns({});

      const result = await useCase.executeMany(['aapl']);

      expect(result.has('AAPL')).toBe(true);
      expect(result.has('aapl')).toBe(false);
    });
  });
});
