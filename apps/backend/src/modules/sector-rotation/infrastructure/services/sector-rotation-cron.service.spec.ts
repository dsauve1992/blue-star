import { SectorRotationCronService } from './sector-rotation-cron.service';
import { SectorRotationPersistenceService } from '../../domain/services/sector-rotation-persistence.service';
import { RotationUniverseRegistry } from '../universes/rotation-universe.registry';
import { CronJobNotificationService } from '../../../notification/notification.module';
import { RotationMember } from '../../domain/value-objects/rotation-member';
import { RotationUniverse } from '../../domain/value-objects/rotation-universe';

function makeUniverse(id: string): RotationUniverse {
  return RotationUniverse.of({
    id,
    label: id,
    members: [RotationMember.of('Technology', 'XLK')],
    benchmarkSymbol: 'SPY',
  });
}

describe('SectorRotationCronService', () => {
  const sectors = makeUniverse('gics-sector');
  const industries = makeUniverse('gics-industry');
  let persistence: jest.Mocked<SectorRotationPersistenceService>;
  let notifications: jest.Mocked<CronJobNotificationService>;
  let service: SectorRotationCronService;

  beforeEach(() => {
    persistence = {
      initializeLast52Weeks: jest.fn(),
      computeAndSaveIncremental: jest.fn(),
      getOrCompute: jest.fn(),
    };
    notifications = {
      notifyJobStart: jest.fn(),
      notifyJobSuccess: jest.fn(),
      notifyJobError: jest.fn(),
    } as unknown as jest.Mocked<CronJobNotificationService>;
    const registry = {
      listUniverses: () => [sectors, industries],
    } as unknown as RotationUniverseRegistry;
    service = new SectorRotationCronService(
      persistence,
      registry,
      notifications,
    );
  });

  it('notifies success when no universe skipped a member', async () => {
    persistence.computeAndSaveIncremental.mockResolvedValue([]);

    await service.runWeeklyCalculation();

    expect(notifications.notifyJobSuccess).toHaveBeenCalledTimes(1);
    expect(notifications.notifyJobError).not.toHaveBeenCalled();
  });

  it('reports a skipped member as an error instead of success', async () => {
    persistence.computeAndSaveIncremental
      .mockResolvedValueOnce(['XLF'])
      .mockResolvedValueOnce([]);

    await service.runWeeklyCalculation();

    expect(notifications.notifyJobSuccess).not.toHaveBeenCalled();
    expect(notifications.notifyJobError).toHaveBeenCalledTimes(1);
    expect(notifications.notifyJobError.mock.calls[0][1]).toEqual(
      new Error('1/2 universe(s) failed: gics-sector skipped XLF'),
    );
  });

  it('sends one error naming both a skipped member and a thrown universe', async () => {
    persistence.computeAndSaveIncremental
      .mockResolvedValueOnce(['XLF'])
      .mockRejectedValueOnce(new Error('boom'));

    await service.runWeeklyCalculation();

    expect(notifications.notifyJobSuccess).not.toHaveBeenCalled();
    expect(notifications.notifyJobError).toHaveBeenCalledTimes(1);
    expect(notifications.notifyJobError.mock.calls[0][1]).toEqual(
      new Error(
        '2/2 universe(s) failed: gics-sector skipped XLF, gics-industry',
      ),
    );
  });
});
