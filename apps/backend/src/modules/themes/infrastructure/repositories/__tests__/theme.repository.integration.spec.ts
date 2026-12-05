import { Test, TestingModule } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { DatabaseService } from '../../../../../config/database.service';
import { ThemeRepository } from '../../../domain/repositories/theme.repository.interface';
import { ThemeRepositoryImpl } from '../theme.repository';
import { ThemeEntity } from '../../../domain/entities/theme.entity';
import { ThemeTickerEntity } from '../../../domain/entities/theme-ticker.entity';
import { THEME_REPOSITORY } from '../../../constants/tokens';

function makeTicker(
  themeId: string,
  ticker: string,
  id = randomUUID(),
): ThemeTickerEntity {
  return ThemeTickerEntity.of({
    id,
    themeId,
    ticker,
    createdAt: new Date(),
  });
}

describe('ThemeRepository Integration', () => {
  let module: TestingModule;
  let repository: ThemeRepository;
  let databaseService: DatabaseService;
  let themeId: string;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [await ConfigModule.forRoot({ isGlobal: true })],
      providers: [
        DatabaseService,
        { provide: THEME_REPOSITORY, useClass: ThemeRepositoryImpl },
      ],
    }).compile();

    await module.init();

    repository = module.get<ThemeRepository>(THEME_REPOSITORY);
    databaseService = module.get<DatabaseService>(DatabaseService);
  });

  afterAll(async () => {
    if (module) await module.close();
  });

  beforeEach(async () => {
    await databaseService.query('DELETE FROM theme_tickers');
    await databaseService.query('DELETE FROM themes');
    themeId = randomUUID();
    const now = new Date();
    await repository.saveTheme(
      ThemeEntity.of({
        id: themeId,
        name: 'AI',
        createdAt: now,
        updatedAt: now,
      }),
    );
  });

  it('replaces the existing tickers', async () => {
    await repository.replaceThemeTickers(themeId, [makeTicker(themeId, 'OLD')]);

    await repository.replaceThemeTickers(themeId, [
      makeTicker(themeId, 'NVDA'),
      makeTicker(themeId, 'AMD'),
    ]);

    const tickers = await repository.findTickersByThemeId(themeId);
    expect(tickers.map((t) => t.ticker)).toEqual(['AMD', 'NVDA']);
  });

  it('keeps the previous tickers when an insert fails midway', async () => {
    await repository.replaceThemeTickers(themeId, [makeTicker(themeId, 'OLD')]);
    const duplicateId = randomUUID();

    await expect(
      repository.replaceThemeTickers(themeId, [
        makeTicker(themeId, 'NVDA', duplicateId),
        makeTicker(themeId, 'AMD', duplicateId),
      ]),
    ).rejects.toThrow();

    const tickers = await repository.findTickersByThemeId(themeId);
    expect(tickers.map((t) => t.ticker)).toEqual(['OLD']);
  });

  it('deletes only the themes not updated since the cutoff, with their tickers', async () => {
    const staleId = randomUUID();
    const longAgo = new Date('2020-01-01');
    await repository.saveTheme(
      ThemeEntity.of({
        id: staleId,
        name: 'Retired',
        createdAt: longAgo,
        updatedAt: longAgo,
      }),
    );
    await repository.replaceThemeTickers(staleId, [makeTicker(staleId, 'OLD')]);
    await repository.replaceThemeTickers(themeId, [
      makeTicker(themeId, 'NVDA'),
    ]);

    const deleted = await repository.deleteThemesNotUpdatedSince(
      new Date('2025-01-01'),
    );

    expect(deleted).toEqual(['Retired']);
    expect(await repository.findThemeByName('Retired')).toBeNull();
    expect(await repository.findTickersByThemeId(staleId)).toEqual([]);
    expect(await repository.findTickersByThemeId(themeId)).toHaveLength(1);
    const byTicker = await repository.findThemesByTickers(['OLD', 'NVDA']);
    expect(byTicker.has('OLD')).toBe(false);
    expect(byTicker.has('NVDA')).toBe(true);
  });

  describe('findThemesByTickers', () => {
    let semiconductorsId: string;

    beforeEach(async () => {
      semiconductorsId = randomUUID();
      const now = new Date();
      await repository.saveTheme(
        ThemeEntity.of({
          id: semiconductorsId,
          name: 'AA Semiconductors',
          createdAt: now,
          updatedAt: now,
        }),
      );
      await repository.replaceThemeTickers(themeId, [
        makeTicker(themeId, 'NVDA'),
      ]);
      await repository.replaceThemeTickers(semiconductorsId, [
        makeTicker(semiconductorsId, 'NVDA'),
      ]);
    });

    it('maps a ticker in several themes to all of them, ordered by name', async () => {
      const byTicker = await repository.findThemesByTickers(['NVDA']);

      expect(byTicker.get('NVDA')?.map((t) => t.name)).toEqual([
        'AA Semiconductors',
        'AI',
      ]);
    });

    it('keys a lower-case request by the upper-case ticker', async () => {
      const byTicker = await repository.findThemesByTickers(['nvda']);

      expect(byTicker.get('NVDA')).toHaveLength(2);
    });

    it('omits a requested ticker that belongs to no theme', async () => {
      const byTicker = await repository.findThemesByTickers(['NVDA', 'TSLA']);

      expect(byTicker.has('NVDA')).toBe(true);
      expect(byTicker.has('TSLA')).toBe(false);
    });

    it('returns an empty map for an empty request', async () => {
      const byTicker = await repository.findThemesByTickers([]);

      expect(byTicker.size).toBe(0);
    });

    it('keys a ticker stored in lower case by the upper-case ticker', async () => {
      await repository.replaceThemeTickers(semiconductorsId, [
        makeTicker(semiconductorsId, 'amd'),
      ]);

      const byTicker = await repository.findThemesByTickers(['AMD']);

      expect(byTicker.get('AMD')?.map((t) => t.name)).toEqual([
        'AA Semiconductors',
      ]);
      expect(byTicker.has('amd')).toBe(false);
    });
  });
});
