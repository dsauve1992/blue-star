import { Injectable, Inject } from '@nestjs/common';
import { RotationUniverse } from '../../domain/value-objects/rotation-universe';
import { SectorRotationResult } from '../../domain/value-objects/sector-rotation-result';
import { SectorRotationDataPoint } from '../../domain/value-objects/sector-rotation-data-point';
import { DateRange } from '../../../../shared/value-objects/date-range';
import { SectorRotationPersistenceService } from '../../domain/services/sector-rotation-persistence.service';
import {
  SectorRotationCalculationService,
  SectorRotationCalculationParams,
} from '../../domain/services/sector-rotation-calculation.service';
import { SectorRotationDataReadRepository } from '../../domain/repositories/sector-rotation-data-read.repository.interface';
import { SectorRotationDataWriteRepository } from '../../domain/repositories/sector-rotation-data-write.repository.interface';
import { SECTOR_ROTATION_CALCULATION_SERVICE } from '../../constants/tokens';
import {
  SECTOR_ROTATION_DATA_READ_REPOSITORY,
  SECTOR_ROTATION_DATA_WRITE_REPOSITORY,
} from '../../constants/tokens';
import { RRG_PARAMETERS } from '../../constants/rrg-parameters';
import { lastClosedWeekEndDate } from '../../../../shared/utils/market-clock';

@Injectable()
export class SectorRotationPersistenceServiceImpl
  implements SectorRotationPersistenceService
{
  constructor(
    @Inject(SECTOR_ROTATION_CALCULATION_SERVICE)
    private readonly calculationService: SectorRotationCalculationService,
    @Inject(SECTOR_ROTATION_DATA_READ_REPOSITORY)
    private readonly readRepository: SectorRotationDataReadRepository,
    @Inject(SECTOR_ROTATION_DATA_WRITE_REPOSITORY)
    private readonly writeRepository: SectorRotationDataWriteRepository,
  ) {}

  async initializeLast52Weeks(universe: RotationUniverse): Promise<string[]> {
    const endDate = new Date(
      `${lastClosedWeekEndDate(new Date())}T00:00:00.000Z`,
    );
    const startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - 52 * 7);

    const dateRange = DateRange.of(startDate, endDate);
    const params: SectorRotationCalculationParams = {
      momentumWeeks: RRG_PARAMETERS.MOMENTUM_WEEKS,
      normalizationWindowWeeks: RRG_PARAMETERS.NORMALIZATION_WINDOW_WEEKS,
    };

    const result = await this.calculationService.calculate(
      universe,
      dateRange,
      params,
    );

    await this.writeRepository.saveMany(universe.id, result.dataPoints);
    return result.skippedMembers;
  }

  async computeAndSaveIncremental(
    universe: RotationUniverse,
  ): Promise<string[]> {
    const latestBySymbol = new Map(
      await Promise.all(
        universe.members.map(
          async (member) =>
            [
              member.symbol,
              await this.readRepository.findLatestDateBySector(
                universe.id,
                member.symbol,
              ),
            ] as const,
        ),
      ),
    );
    const memberLatestDates = [...latestBySymbol.values()].filter(
      (date): date is Date => date !== null,
    );

    if (memberLatestDates.length === 0) {
      return this.initializeLast52Weeks(universe);
    }

    const lastFriday = new Date(
      `${lastClosedWeekEndDate(new Date())}T00:00:00.000Z`,
    );
    const earliestBaseline = new Date(lastFriday);
    earliestBaseline.setDate(earliestBaseline.getDate() - 52 * 7);
    const baseline = new Date(
      Math.max(
        Math.min(
          ...[...latestBySymbol.values()].map((date) =>
            (date ?? earliestBaseline).getTime(),
          ),
        ),
        earliestBaseline.getTime(),
      ),
    );
    const daysSinceBaseline = Math.floor(
      (lastFriday.getTime() - baseline.getTime()) / (1000 * 60 * 60 * 24),
    );

    if (daysSinceBaseline < 5) {
      return [];
    }

    const requiredLookbackWeeks = Math.max(
      RRG_PARAMETERS.NORMALIZATION_WINDOW_WEEKS,
      RRG_PARAMETERS.MOMENTUM_WEEKS,
      RRG_PARAMETERS.RS_SMOOTHING_PERIOD,
    );

    const computeStartDate = new Date(baseline);
    computeStartDate.setDate(
      computeStartDate.getDate() - requiredLookbackWeeks * 7,
    );

    const computeEndDate = lastFriday;

    const dateRange = DateRange.of(computeStartDate, computeEndDate);
    const params: SectorRotationCalculationParams = {
      momentumWeeks: RRG_PARAMETERS.MOMENTUM_WEEKS,
      normalizationWindowWeeks: RRG_PARAMETERS.NORMALIZATION_WINDOW_WEEKS,
    };

    const result = await this.calculationService.calculate(
      universe,
      dateRange,
      params,
    );

    const newDataPoints = result.dataPoints.filter((point) => {
      const latest = latestBySymbol.get(point.sectorSymbol);
      return latest !== undefined && (latest === null || point.date > latest);
    });

    if (newDataPoints.length > 0) {
      await this.writeRepository.saveMany(universe.id, newDataPoints);
    }

    return result.skippedMembers;
  }

  async getOrCompute(
    universe: RotationUniverse,
    dateRange: DateRange,
  ): Promise<SectorRotationResult> {
    const memberSymbols = universe.members.map((m) => m.symbol);
    const lastFriday = new Date(
      `${lastClosedWeekEndDate(new Date())}T00:00:00.000Z`,
    );
    const cappedEndDate =
      dateRange.endDate > lastFriday ? lastFriday : dateRange.endDate;

    const existingDataPoints = await this.readRepository.findByDateRange(
      universe.id,
      dateRange.startDate,
      cappedEndDate,
    );

    const existingDates = new Set(
      existingDataPoints.map((point) => point.date.toISOString().split('T')[0]),
    );

    const allDates = this.generateWeekDates(dateRange.startDate, cappedEndDate);
    const missingDates = allDates.filter(
      (date) => !existingDates.has(date.toISOString().split('T')[0]),
    );

    if (missingDates.length === 0) {
      const filteredDataPoints = existingDataPoints.filter((point) =>
        memberSymbols.includes(point.sectorSymbol),
      );
      return SectorRotationResult.of(
        dateRange.startDate,
        cappedEndDate,
        filteredDataPoints,
        memberSymbols,
      );
    }

    const requiredLookbackWeeks = Math.max(
      RRG_PARAMETERS.NORMALIZATION_WINDOW_WEEKS,
      RRG_PARAMETERS.MOMENTUM_WEEKS,
      RRG_PARAMETERS.RS_SMOOTHING_PERIOD,
    );

    const computeStartDate = new Date(dateRange.startDate);
    computeStartDate.setDate(
      computeStartDate.getDate() - requiredLookbackWeeks * 7,
    );

    const computeEndDate = new Date(cappedEndDate);

    const computeDateRange = DateRange.of(computeStartDate, computeEndDate);
    const params: SectorRotationCalculationParams = {
      momentumWeeks: RRG_PARAMETERS.MOMENTUM_WEEKS,
      normalizationWindowWeeks: RRG_PARAMETERS.NORMALIZATION_WINDOW_WEEKS,
    };

    const computedResult = await this.calculationService.calculate(
      universe,
      computeDateRange,
      params,
    );

    const newDataPoints = computedResult.dataPoints.filter(
      (point) =>
        point.date >= dateRange.startDate &&
        point.date <= cappedEndDate &&
        memberSymbols.includes(point.sectorSymbol),
    );

    await this.writeRepository.saveMany(universe.id, newDataPoints);

    const allDataPoints = [
      ...existingDataPoints.filter(
        (point) =>
          point.date >= dateRange.startDate &&
          point.date <= cappedEndDate &&
          memberSymbols.includes(point.sectorSymbol),
      ),
      ...newDataPoints,
    ];

    const uniqueDataPoints = this.deduplicateDataPoints(allDataPoints);

    return SectorRotationResult.of(
      dateRange.startDate,
      cappedEndDate,
      uniqueDataPoints,
      memberSymbols,
    );
  }

  private generateWeekDates(startDate: Date, endDate: Date): Date[] {
    const dates: Date[] = [];
    const current = new Date(startDate);
    current.setHours(0, 0, 0, 0);

    while (current <= endDate) {
      const weekStart = this.getWeekStart(current);
      if (weekStart >= startDate && weekStart <= endDate) {
        dates.push(new Date(weekStart));
      }
      current.setDate(current.getDate() + 7);
    }

    return dates;
  }

  private getWeekStart(date: Date): Date {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    d.setDate(diff);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  private deduplicateDataPoints(
    dataPoints: SectorRotationDataPoint[],
  ): SectorRotationDataPoint[] {
    const seen = new Map<string, SectorRotationDataPoint>();

    for (const point of dataPoints) {
      const key = `${point.date.toISOString().split('T')[0]}-${point.sectorSymbol}`;
      const existing = seen.get(key);

      if (!existing || point.date > existing.date) {
        seen.set(key, point);
      }
    }

    return Array.from(seen.values()).sort(
      (a, b) => a.date.getTime() - b.date.getTime(),
    );
  }
}
