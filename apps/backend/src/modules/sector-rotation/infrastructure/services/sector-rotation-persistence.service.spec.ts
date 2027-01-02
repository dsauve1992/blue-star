import { DateRange } from '../../../../shared/value-objects/date-range';
import { RotationMember } from '../../domain/value-objects/rotation-member';
import { RotationUniverse } from '../../domain/value-objects/rotation-universe';
import { SectorRotationDataPoint } from '../../domain/value-objects/sector-rotation-data-point';
import { Quadrant } from '../../domain/value-objects/quadrant';
import { SectorRotationResult } from '../../domain/value-objects/sector-rotation-result';
import {
  SectorRotationCalculationService,
  SectorRotationCalculationParams,
} from '../../domain/services/sector-rotation-calculation.service';
import { SectorRotationDataReadRepository } from '../../domain/repositories/sector-rotation-data-read.repository.interface';
import { SectorRotationDataWriteRepository } from '../../domain/repositories/sector-rotation-data-write.repository.interface';
import { SectorRotationPersistenceServiceImpl } from './sector-rotation-persistence.service';
import { lastClosedWeekEndDate } from '../../../../shared/utils/market-clock';
import { RRG_PARAMETERS } from '../../constants/rrg-parameters';

const UNIVERSE_ID = 'gics-sector';

const TECHNOLOGY_UNIVERSE = RotationUniverse.of({
  id: UNIVERSE_ID,
  label: 'GICS Sectors',
  members: [RotationMember.of('Technology', 'XLK')],
  benchmarkSymbol: 'SPY',
});

const TECH_AND_FIN_UNIVERSE = RotationUniverse.of({
  id: UNIVERSE_ID,
  label: 'GICS Sectors',
  members: [
    RotationMember.of('Technology', 'XLK'),
    RotationMember.of('Financial', 'XLF'),
  ],
  benchmarkSymbol: 'SPY',
});

function makePoint(
  date: string,
  sector: string,
  x = 105,
  y = 105,
): SectorRotationDataPoint {
  return SectorRotationDataPoint.of(
    new Date(date),
    sector,
    100,
    102,
    x,
    y,
    Quadrant.fromCoordinates(x, y),
  );
}

describe('SectorRotationPersistenceServiceImpl', () => {
  let service: SectorRotationPersistenceServiceImpl;
  let calculation: jest.Mocked<SectorRotationCalculationService>;
  let readRepo: jest.Mocked<SectorRotationDataReadRepository>;
  let writeRepo: jest.Mocked<SectorRotationDataWriteRepository>;

  beforeEach(() => {
    calculation = {
      calculate: jest.fn(),
    };
    readRepo = {
      findByDateRange: jest.fn(),
      findBySectorAndDateRange: jest.fn(),
      findLatestDate: jest.fn(),
      findLatestDateBySector: jest.fn(),
      findExistingDates: jest.fn(),
    };
    writeRepo = {
      save: jest.fn(),
      saveMany: jest.fn(),
      deleteByDateRange: jest.fn(),
    };
    service = new SectorRotationPersistenceServiceImpl(
      calculation,
      readRepo,
      writeRepo,
    );
  });

  describe('initializeLast52Weeks', () => {
    it('asks the calculation service for the most-recent 52 weeks and saves all returned data points under the universe id', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-08-23T21:00:00.000Z')); // Friday
      try {
        const expectedEnd = new Date(
          `${lastClosedWeekEndDate(new Date())}T00:00:00.000Z`,
        );
        const expectedStart = new Date(expectedEnd);
        expectedStart.setDate(expectedStart.getDate() - 52 * 7);

        const dataPoints = [
          makePoint('2024-08-19T00:00:00.000Z', 'XLK'),
          makePoint('2024-08-19T00:00:00.000Z', 'XLF', 95, 95),
        ];
        calculation.calculate.mockResolvedValue(
          SectorRotationResult.of(
            expectedStart,
            expectedEnd,
            dataPoints,
            ['XLK', 'XLF'],
            ['XLE'],
          ),
        );

        const skipped = await service.initializeLast52Weeks(
          TECH_AND_FIN_UNIVERSE,
        );

        expect(skipped).toEqual(['XLE']);

        expect(calculation.calculate).toHaveBeenCalledTimes(1);
        const [universe, dateRange, params] =
          calculation.calculate.mock.calls[0];
        expect(universe).toBe(TECH_AND_FIN_UNIVERSE);
        expect(dateRange.endDate.getTime()).toBe(expectedEnd.getTime());
        expect(dateRange.startDate.getTime()).toBe(expectedStart.getTime());
        expect(params).toEqual<SectorRotationCalculationParams>({
          momentumWeeks: RRG_PARAMETERS.MOMENTUM_WEEKS,
          normalizationWindowWeeks: RRG_PARAMETERS.NORMALIZATION_WINDOW_WEEKS,
        });
        expect(writeRepo.saveMany).toHaveBeenCalledWith(
          UNIVERSE_ID,
          dataPoints,
        );
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('computeAndSaveIncremental', () => {
    const LOOKBACK_WEEKS = Math.max(
      RRG_PARAMETERS.NORMALIZATION_WINDOW_WEEKS,
      RRG_PARAMETERS.MOMENTUM_WEEKS,
      RRG_PARAMETERS.RS_SMOOTHING_PERIOD,
    );

    const keyOf = (point: SectorRotationDataPoint) =>
      `${point.sectorSymbol}@${point.date.toISOString().slice(0, 10)}`;
    const daysBefore = (date: Date, days: number) => {
      const result = new Date(date);
      result.setDate(result.getDate() - days);
      return result;
    };
    const lookbackStart = (latest: string) =>
      daysBefore(new Date(`${latest}T00:00:00.000Z`), LOOKBACK_WEEKS * 7);
    const savedKeys = () =>
      writeRepo.saveMany.mock.calls.flatMap(([, points]) => points.map(keyOf));

    async function runOnSaturday(
      latestBySymbol: Record<string, string | null>,
      points: Array<[string, string]>,
      skippedMembers: string[] = ['XLU'],
    ) {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-08-24T18:00:00.000Z'));
      try {
        readRepo.findLatestDateBySector.mockImplementation((_id, symbol) =>
          Promise.resolve(
            latestBySymbol[symbol] ? new Date(latestBySymbol[symbol]) : null,
          ),
        );
        calculation.calculate.mockResolvedValue(
          SectorRotationResult.of(
            new Date('2024-01-01T00:00:00.000Z'),
            new Date('2024-08-23T00:00:00.000Z'),
            points.map(([date, symbol]) =>
              makePoint(`${date}T00:00:00.000Z`, symbol),
            ),
            ['XLK', 'XLF'],
            skippedMembers,
          ),
        );

        const skipped = await service.computeAndSaveIncremental(
          TECH_AND_FIN_UNIVERSE,
        );

        return {
          lastFriday: new Date(
            `${lastClosedWeekEndDate(new Date())}T00:00:00.000Z`,
          ),
          skipped,
        };
      } finally {
        jest.useRealTimers();
      }
    }

    it.each<{
      name: string;
      latestBySymbol: Record<string, string | null>;
      points: Array<[string, string]>;
      expectedSaved: string[];
      calculates?: boolean;
      skippedMembers?: string[];
      expectedStart?: (lastFriday: Date) => Date;
    }>([
      {
        name: 'backfills a lagging member and starts at the most-lagging one',
        latestBySymbol: { XLK: '2024-08-12', XLF: '2024-08-05' },
        points: [
          ['2024-08-12', 'XLK'],
          ['2024-08-12', 'XLF'],
          ['2024-08-19', 'XLK'],
          ['2024-08-19', 'XLF'],
        ],
        expectedSaved: ['XLF@2024-08-12', 'XLK@2024-08-19', 'XLF@2024-08-19'],
        expectedStart: () => lookbackStart('2024-08-05'),
      },
      {
        name: 'skips when every member is under 5 days old',
        latestBySymbol: { XLK: '2024-08-22', XLF: '2024-08-20' },
        points: [['2024-08-23', 'XLK']],
        expectedSaved: [],
        calculates: false,
      },
      {
        name: 'runs when one member is fresh and the other is 12 days old',
        latestBySymbol: { XLK: '2024-08-22', XLF: '2024-08-11' },
        points: [
          ['2024-08-16', 'XLK'],
          ['2024-08-16', 'XLF'],
        ],
        expectedSaved: ['XLF@2024-08-16'],
        expectedStart: () => lookbackStart('2024-08-11'),
      },
      {
        name: 'initialises the last 52 weeks when no member has data',
        latestBySymbol: { XLK: null, XLF: null },
        points: [
          ['2024-08-12', 'XLK'],
          ['2024-08-12', 'XLF'],
        ],
        expectedSaved: ['XLK@2024-08-12', 'XLF@2024-08-12'],
        expectedStart: (lastFriday) => daysBefore(lastFriday, 52 * 7),
      },
      {
        name: 'counts a null member as lagging and saves its points',
        latestBySymbol: { XLK: '2024-08-12', XLF: null },
        points: [
          ['2024-08-12', 'XLK'],
          ['2024-08-12', 'XLF'],
          ['2024-08-19', 'XLK'],
          ['2024-08-19', 'XLF'],
        ],
        expectedSaved: ['XLF@2024-08-12', 'XLK@2024-08-19', 'XLF@2024-08-19'],
        expectedStart: (lastFriday) =>
          daysBefore(lastFriday, (52 + LOOKBACK_WEEKS) * 7),
      },
      {
        name: 'calculates for a null member when every other member is current',
        latestBySymbol: { XLK: '2024-08-19', XLF: null },
        points: [
          ['2024-08-19', 'XLK'],
          ['2024-08-19', 'XLF'],
        ],
        expectedSaved: ['XLF@2024-08-19'],
      },
      {
        name: 'reports a null member that stays without data after the calculation',
        latestBySymbol: { XLK: '2024-08-19', XLF: null },
        points: [['2024-08-19', 'XLK']],
        expectedSaved: [],
        skippedMembers: ['XLF'],
      },
      {
        name: 'clamps the baseline to 52 weeks for a stuck member',
        latestBySymbol: { XLK: '2022-08-12', XLF: '2024-08-12' },
        points: [['2024-08-19', 'XLK']],
        expectedSaved: ['XLK@2024-08-19'],
        expectedStart: (lastFriday) =>
          daysBefore(lastFriday, (52 + LOOKBACK_WEEKS) * 7),
      },
      {
        name: 'drops symbols that are not universe members',
        latestBySymbol: { XLK: '2024-08-12', XLF: '2024-08-12' },
        points: [
          ['2024-08-19', 'XLK'],
          ['2024-08-19', 'XLE'],
        ],
        expectedSaved: ['XLK@2024-08-19'],
      },
      {
        name: 'does not fill a hole before the same member’s latest date',
        latestBySymbol: { XLK: '2024-08-12', XLF: '2024-08-12' },
        points: [
          ['2024-08-05', 'XLF'],
          ['2024-08-19', 'XLF'],
          ['2024-08-19', 'XLK'],
        ],
        expectedSaved: ['XLF@2024-08-19', 'XLK@2024-08-19'],
      },
      {
        name: 'saves nothing when no point is newer than its member’s latest date',
        latestBySymbol: { XLK: '2024-08-12', XLF: '2024-08-12' },
        points: [['2024-08-12', 'XLK']],
        expectedSaved: [],
      },
    ])(
      '$name',
      async ({
        latestBySymbol,
        points,
        expectedSaved,
        calculates = true,
        skippedMembers = ['XLU'],
        expectedStart,
      }) => {
        const { lastFriday, skipped } = await runOnSaturday(
          latestBySymbol,
          points,
          skippedMembers,
        );

        expect(readRepo.findLatestDateBySector).toHaveBeenCalledWith(
          UNIVERSE_ID,
          'XLK',
        );
        expect(readRepo.findLatestDateBySector).toHaveBeenCalledWith(
          UNIVERSE_ID,
          'XLF',
        );
        expect(savedKeys().sort()).toEqual([...expectedSaved].sort());
        expect(calculation.calculate).toHaveBeenCalledTimes(calculates ? 1 : 0);
        expect(skipped).toEqual(calculates ? skippedMembers : []);
        if (expectedStart) {
          const [, dateRange] = calculation.calculate.mock.calls[0];
          expect(dateRange.startDate.getTime()).toBe(
            expectedStart(lastFriday).getTime(),
          );
        }
      },
    );
  });

  describe('getOrCompute', () => {
    it('queries findByDateRange scoped to the universe id', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-08-23T21:00:00.000Z'));
      try {
        const dr = DateRange.of(
          new Date('2024-08-12T00:00:00.000Z'),
          new Date('2024-08-19T00:00:00.000Z'),
        );

        const cached = [
          makePoint('2024-08-12T00:00:00.000Z', 'XLK'),
          makePoint('2024-08-19T00:00:00.000Z', 'XLK'),
        ];
        readRepo.findByDateRange.mockResolvedValue(cached);

        await service.getOrCompute(TECHNOLOGY_UNIVERSE, dr);

        expect(readRepo.findByDateRange).toHaveBeenCalledWith(
          UNIVERSE_ID,
          dr.startDate,
          dr.endDate,
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('returns cached data without invoking calculation when all weeks are present', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-08-23T21:00:00.000Z'));
      try {
        const startDate = new Date('2024-08-12T00:00:00.000Z');
        const endDate = new Date('2024-08-19T00:00:00.000Z');
        const dr = DateRange.of(startDate, endDate);

        const cached = [
          makePoint('2024-08-12T00:00:00.000Z', 'XLK'),
          makePoint('2024-08-19T00:00:00.000Z', 'XLK'),
        ];
        readRepo.findByDateRange.mockResolvedValue(cached);

        const result = await service.getOrCompute(TECHNOLOGY_UNIVERSE, dr);

        expect(calculation.calculate).not.toHaveBeenCalled();
        expect(result.dataPoints).toEqual(cached);
        expect(result.sectorSymbols).toEqual(['XLK']);
      } finally {
        jest.useRealTimers();
      }
    });

    it('only returns data points whose sectorSymbol is in the requested universe', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-08-23T21:00:00.000Z'));
      try {
        const startDate = new Date('2024-08-12T00:00:00.000Z');
        const endDate = new Date('2024-08-19T00:00:00.000Z');
        const dr = DateRange.of(startDate, endDate);

        const cached = [
          makePoint('2024-08-12T00:00:00.000Z', 'XLK'),
          makePoint('2024-08-12T00:00:00.000Z', 'XLF', 95, 95),
          makePoint('2024-08-19T00:00:00.000Z', 'XLK'),
          makePoint('2024-08-19T00:00:00.000Z', 'XLF', 95, 95),
        ];
        readRepo.findByDateRange.mockResolvedValue(cached);

        // Ask for the Technology-only universe — XLF rows should be filtered.
        const result = await service.getOrCompute(TECHNOLOGY_UNIVERSE, dr);

        expect(result.dataPoints.every((p) => p.sectorSymbol === 'XLK')).toBe(
          true,
        );
        expect(result.dataPoints).toHaveLength(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('computes and saves missing weeks when cache is partial', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-08-23T21:00:00.000Z'));
      try {
        const startDate = new Date('2024-07-22T00:00:00.000Z');
        const endDate = new Date('2024-08-19T00:00:00.000Z');
        const dr = DateRange.of(startDate, endDate);

        const cachedPoint = makePoint('2024-07-22T00:00:00.000Z', 'XLK');
        readRepo.findByDateRange.mockResolvedValue([cachedPoint]);

        const computedPoint = makePoint('2024-08-19T00:00:00.000Z', 'XLK');
        calculation.calculate.mockResolvedValue(
          SectorRotationResult.of(
            new Date('2024-06-01T00:00:00.000Z'),
            new Date('2024-08-19T00:00:00.000Z'),
            [cachedPoint, computedPoint],
            ['XLK'],
          ),
        );

        const result = await service.getOrCompute(TECHNOLOGY_UNIVERSE, dr);

        expect(calculation.calculate).toHaveBeenCalledTimes(1);
        // saveMany invoked with the universe id and the new point.
        expect(writeRepo.saveMany).toHaveBeenCalledTimes(1);
        const [universeIdArg, savedArg] = writeRepo.saveMany.mock.calls[0];
        expect(universeIdArg).toBe(UNIVERSE_ID);
        expect(savedArg.some((p) => p.equals(computedPoint))).toBe(true);

        const isoDates = result.dataPoints.map(
          (p) => p.date.toISOString().split('T')[0],
        );
        expect(isoDates).toContain('2024-07-22');
        expect(isoDates).toContain('2024-08-19');
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not compute or save the current week before Friday close', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-08-23T11:00:00-04:00'));
      try {
        const dr = DateRange.of(
          new Date('2024-08-12T00:00:00'),
          new Date('2024-08-23T00:00:00'),
        );
        readRepo.findByDateRange.mockResolvedValue([
          makePoint('2024-08-12T00:00:00.000Z', 'XLK'),
        ]);
        calculation.calculate.mockResolvedValue(
          SectorRotationResult.of(
            new Date('2024-06-01T00:00:00.000Z'),
            new Date('2024-08-23T00:00:00.000Z'),
            [makePoint('2024-08-19T00:00:00.000Z', 'XLK')],
            ['XLK'],
          ),
        );

        await service.getOrCompute(TECHNOLOGY_UNIVERSE, dr);

        expect(writeRepo.saveMany).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });

    it('caps endDate at the most recent Friday', async () => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-08-23T21:00:00.000Z'));
      try {
        const startDate = new Date('2024-08-12T00:00:00.000Z');
        const futureEnd = new Date('2024-08-22T00:00:00.000Z');
        const dr = DateRange.of(startDate, futureEnd);

        const cached = [makePoint('2024-08-12T00:00:00.000Z', 'XLK')];
        readRepo.findByDateRange.mockResolvedValue(cached);
        calculation.calculate.mockResolvedValue(
          SectorRotationResult.of(
            new Date('2024-06-01T00:00:00.000Z'),
            new Date('2024-08-23T00:00:00.000Z'),
            cached,
            ['XLK'],
          ),
        );

        const result = await service.getOrCompute(TECHNOLOGY_UNIVERSE, dr);

        const mostRecentFriday = new Date(
          `${lastClosedWeekEndDate(new Date())}T00:00:00.000Z`,
        );
        expect(result.endDate.getTime()).toBeLessThanOrEqual(
          mostRecentFriday.getTime() > futureEnd.getTime()
            ? futureEnd.getTime()
            : mostRecentFriday.getTime(),
        );
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
