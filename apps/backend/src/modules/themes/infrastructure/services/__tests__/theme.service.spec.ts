import { ThemeServiceImpl } from '../theme.service';
import { ThemeRepository } from '../../../domain/repositories/theme.repository.interface';
import { ThemeEntity } from '../../../domain/entities/theme.entity';
import { PythonThemeExtractorService } from '../python-theme-extractor.service';

describe('ThemeServiceImpl', () => {
  let repository: jest.Mocked<ThemeRepository>;
  let extractor: jest.Mocked<
    Pick<PythonThemeExtractorService, 'extractThemes'>
  >;
  let service: ThemeServiceImpl;

  beforeEach(() => {
    repository = {
      saveTheme: jest.fn().mockResolvedValue(undefined),
      findThemeByName: jest.fn().mockResolvedValue(null),
      findAllThemes: jest.fn(),
      replaceThemeTickers: jest.fn().mockResolvedValue(undefined),
      findTickersByThemeId: jest.fn(),
      findThemesByTickers: jest.fn(),
      deleteThemesNotUpdatedSince: jest.fn().mockResolvedValue([]),
    };
    extractor = { extractThemes: jest.fn() };
    service = new ThemeServiceImpl(
      repository,
      extractor as unknown as PythonThemeExtractorService,
    );
  });

  it('creates a new theme with uppercased tickers', async () => {
    extractor.extractThemes.mockResolvedValue([
      { theme: 'AI', tickers: ['nvda', 'amd'] },
    ] as never);

    await service.extractAndSaveThemes();

    expect(repository.saveTheme).toHaveBeenCalledTimes(1);
    const [themeId, tickers] = repository.replaceThemeTickers.mock.calls[0];
    expect(themeId).toBe(repository.saveTheme.mock.calls[0][0].id);
    expect(tickers.map((t) => t.ticker)).toEqual(['NVDA', 'AMD']);
  });

  it('updates an existing theme keeping its id', async () => {
    const existing = ThemeEntity.of({
      id: 'theme-1',
      name: 'AI',
      createdAt: new Date('2025-01-01'),
      updatedAt: new Date('2025-01-01'),
    });
    repository.findThemeByName.mockResolvedValue(existing);
    extractor.extractThemes.mockResolvedValue([
      { theme: 'AI', tickers: ['msft'] },
    ] as never);

    await service.extractAndSaveThemes();

    const saved = repository.saveTheme.mock.calls[0][0];
    expect(saved.id).toBe('theme-1');
    expect(saved.createdAt).toEqual(existing.createdAt);
    expect(saved.updatedAt.getTime()).toBeGreaterThan(
      existing.updatedAt.getTime(),
    );
    expect(repository.replaceThemeTickers).toHaveBeenCalledWith(
      'theme-1',
      expect.any(Array),
    );
  });

  it('replaces tickers once per theme', async () => {
    extractor.extractThemes.mockResolvedValue([
      { theme: 'AI', tickers: ['nvda'] },
      { theme: 'Energy', tickers: ['xom'] },
    ] as never);

    await service.extractAndSaveThemes();

    expect(repository.replaceThemeTickers).toHaveBeenCalledTimes(2);
  });

  it('leaves an existing theme untouched when it returns no tickers', async () => {
    const existing = ThemeEntity.of({
      id: 'theme-1',
      name: 'AI',
      createdAt: new Date('2025-01-01'),
      updatedAt: new Date('2025-01-01'),
    });
    repository.findThemeByName.mockImplementation((name) =>
      Promise.resolve(name === 'AI' ? existing : null),
    );
    extractor.extractThemes.mockResolvedValue([
      { theme: 'AI', tickers: [] },
      { theme: 'Energy', tickers: ['xom'] },
    ] as never);

    await service.extractAndSaveThemes();

    expect(repository.saveTheme).toHaveBeenCalledTimes(1);
    expect(repository.saveTheme.mock.calls[0][0].name).toBe('Energy');
    expect(repository.replaceThemeTickers).toHaveBeenCalledTimes(1);
  });

  it('skips only the empty theme in a mixed batch', async () => {
    extractor.extractThemes.mockResolvedValue([
      { theme: 'AI', tickers: [] },
      { theme: 'Energy', tickers: ['xom'] },
    ] as never);

    const summary = await service.extractAndSaveThemes();

    expect(summary).toEqual({ refreshed: 1, skipped: ['AI'], pruned: [] });
    expect(repository.replaceThemeTickers).toHaveBeenCalledTimes(1);
    const [themeId, tickers] = repository.replaceThemeTickers.mock.calls[0];
    expect(repository.saveTheme).toHaveBeenCalledTimes(1);
    const savedTheme = repository.saveTheme.mock.calls[0][0];
    expect(savedTheme.name).toBe('Energy');
    expect(themeId).toBe(savedTheme.id);
    expect(tickers.map((t) => t.ticker)).toEqual(['XOM']);
  });

  it('does not create a new theme that returns no tickers', async () => {
    repository.findThemeByName.mockResolvedValue(null);
    extractor.extractThemes.mockResolvedValue([
      { theme: 'Quantum', tickers: [] },
      { theme: 'Energy', tickers: ['xom'] },
    ] as never);

    await service.extractAndSaveThemes();

    expect(repository.saveTheme).toHaveBeenCalledTimes(1);
    expect(repository.saveTheme.mock.calls[0][0].name).toBe('Energy');
  });

  it('rejects without writing when every theme returns no tickers', async () => {
    extractor.extractThemes.mockResolvedValue([
      { theme: 'AI', tickers: [] },
      { theme: 'Energy', tickers: [] },
    ] as never);

    await expect(service.extractAndSaveThemes()).rejects.toThrow(
      /No themes refreshed/,
    );
    expect(repository.replaceThemeTickers).not.toHaveBeenCalled();
    expect(repository.deleteThemesNotUpdatedSince).not.toHaveBeenCalled();
  });

  it('rethrows when the extractor fails', async () => {
    extractor.extractThemes.mockRejectedValue(new Error('python failed'));

    await expect(service.extractAndSaveThemes()).rejects.toThrow(
      'python failed',
    );
    expect(repository.replaceThemeTickers).not.toHaveBeenCalled();
  });

  it('reports the names of the pruned themes in the summary', async () => {
    extractor.extractThemes.mockResolvedValue([
      { theme: 'AI', tickers: ['nvda'] },
    ] as never);
    repository.deleteThemesNotUpdatedSince.mockResolvedValue(['Retired']);

    const summary = await service.extractAndSaveThemes();

    expect(summary.pruned).toEqual(['Retired']);
  });

  it('prunes themes not refreshed in the last 21 days', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-03-22T00:00:00Z'));
    extractor.extractThemes.mockResolvedValue([
      { theme: 'AI', tickers: ['nvda'] },
    ] as never);

    try {
      await service.extractAndSaveThemes();
    } finally {
      jest.useRealTimers();
    }

    expect(repository.deleteThemesNotUpdatedSince).toHaveBeenCalledTimes(1);
    expect(repository.deleteThemesNotUpdatedSince).toHaveBeenCalledWith(
      new Date('2026-03-01T00:00:00Z'),
    );
  });

  it('does not prune when the extractor fails', async () => {
    extractor.extractThemes.mockRejectedValue(new Error('python failed'));

    await expect(service.extractAndSaveThemes()).rejects.toThrow();

    expect(repository.deleteThemesNotUpdatedSince).not.toHaveBeenCalled();
  });
});
