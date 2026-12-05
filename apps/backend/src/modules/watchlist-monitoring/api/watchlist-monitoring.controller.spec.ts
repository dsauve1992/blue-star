import { Test, TestingModule } from '@nestjs/testing';
import { WatchlistMonitoringController } from './watchlist-monitoring.controller';
import { WatchlistMonitoringApiMapper } from './watchlist-monitoring-api.mapper';
import { ActivateMonitoringUseCase } from '../use-cases/activate-monitoring.use-case';
import { DeactivateMonitoringUseCase } from '../use-cases/deactivate-monitoring.use-case';
import { GetMonitoringStatusUseCase } from '../use-cases/get-monitoring-status.use-case';
import { WatchlistMonitoringCronService } from '../infrastructure/services/watchlist-monitoring-cron.service';
import type { AuthenticatedRequest } from '../../auth/auth.module';
import { UserId } from '../../../shared/value-objects/user-id';

describe('WatchlistMonitoringController', () => {
  let controller: WatchlistMonitoringController;
  let cronService: jest.Mocked<
    Pick<WatchlistMonitoringCronService, 'scanGaps'>
  >;

  let activateUseCase: jest.Mocked<Pick<ActivateMonitoringUseCase, 'execute'>>;
  let deactivateUseCase: jest.Mocked<
    Pick<DeactivateMonitoringUseCase, 'execute'>
  >;
  const watchlistId = '11111111-1111-4111-8111-111111111111';
  const userId = UserId.of('user-1');
  const req: AuthenticatedRequest = { user: { userId } };

  beforeEach(async () => {
    activateUseCase = { execute: jest.fn().mockResolvedValue({}) };
    deactivateUseCase = { execute: jest.fn().mockResolvedValue({}) };
    cronService = {
      scanGaps: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [WatchlistMonitoringController],
      providers: [
        { provide: ActivateMonitoringUseCase, useValue: activateUseCase },
        { provide: DeactivateMonitoringUseCase, useValue: deactivateUseCase },
        { provide: GetMonitoringStatusUseCase, useValue: {} },
        {
          provide: WatchlistMonitoringApiMapper,
          useValue: {
            mapActivateMonitoringResponse: jest.fn(),
            mapDeactivateMonitoringResponse: jest.fn(),
          },
        },
        { provide: WatchlistMonitoringCronService, useValue: cronService },
      ],
    }).compile();

    controller = module.get(WatchlistMonitoringController);
  });

  describe('runGapScan', () => {
    it('runs the gap scan and reports completion', async () => {
      const result = await controller.runGapScan();

      expect(cronService.scanGaps).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ status: 'completed' });
    });

    it('propagates a gap scan failure', async () => {
      cronService.scanGaps.mockRejectedValue(new Error('db down'));

      await expect(controller.runGapScan()).rejects.toThrow('db down');
    });
  });

  describe('activateMonitoring', () => {
    it('activates all types when the request has no body', async () => {
      await controller.activateMonitoring(watchlistId, undefined as never, req);

      expect(activateUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({ type: undefined }),
        { userId },
      );
    });
  });

  describe('deactivateMonitoring', () => {
    it('deactivates all types when the request has no body', async () => {
      await controller.deactivateMonitoring(
        watchlistId,
        undefined as never,
        req,
      );

      expect(deactivateUseCase.execute).toHaveBeenCalledWith(
        expect.objectContaining({ type: undefined }),
        { userId },
      );
    });
  });
});
