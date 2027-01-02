import { RotationUniverse } from '../value-objects/rotation-universe';
import { SectorRotationResult } from '../value-objects/sector-rotation-result';
import { DateRange } from '../../../../shared/value-objects/date-range';

export interface SectorRotationPersistenceService {
  initializeLast52Weeks(universe: RotationUniverse): Promise<string[]>;
  computeAndSaveIncremental(universe: RotationUniverse): Promise<string[]>;
  getOrCompute(
    universe: RotationUniverse,
    dateRange: DateRange,
  ): Promise<SectorRotationResult>;
}
