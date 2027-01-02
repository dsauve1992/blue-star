import { Test, TestingModule } from '@nestjs/testing';
import { WatchlistMonitoringController } from './watchlist-monitoring.controller';
import { WatchlistMonitoringApiMapper } from './watchlist-monitoring-api.mapper';
import { ActivateMonitoringUseCase } from '../use-cases/activate-monitoring.use-case';
import { DeactivateMonitoringUseCase } from '../use-cases/deactivate-monitoring.use-case';
import { GetMonitoringStatusUseCase } from '../use-cases/get-monitoring-status.use-case';
import {
  GapScanSummary,
  WatchlistMonitoringCronService,
} from '../infrastructure/services/watchlist-monitoring-cron.service';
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
  const cleanSummary: GapScanSummary = {
    watchlists: 1,
    failedWatchlists: 0,
    checkedTickers: 2,
    failedTickers: 0,
  };
  const req: AuthenticatedRequest = { user: { userId } };

  beforeEach(async () => {
    activateUseCase = { execute: jest.fn().mockResolvedValue({}) };
    deactivateUseCase = { execute: jest.fn().mockResolvedValue({}) };
    cronService = {
      scanGaps: jest.fn().mockResolvedValue(cleanSummary),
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
    it('reports completion with the scan counts when nothing failed', async () => {
      const result = await controller.runGapScan();

      expect(cronService.scanGaps).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        status: 'completed',
        watchlists: 1,
        checkedTickers: 2,
        failedTickers: 0,
        failedWatchlists: 0,
      });
    });

    it('reports failure when every ticker failed', async () => {
      cronService.scanGaps.mockResolvedValue({
        ...cleanSummary,
        failedTickers: 2,
        firstError: new Error('Yahoo 429'),
      });

      const result = await controller.runGapScan();

      expect(result).toEqual({
        status: 'failed',
        watchlists: 1,
        checkedTickers: 2,
        failedTickers: 2,
        failedWatchlists: 0,
        error: '2 of 2 tickers could not be checked: Yahoo 429',
      });
    });

    it('reports failure with partial counts when some tickers failed', async () => {
      cronService.scanGaps.mockResolvedValue({
        ...cleanSummary,
        checkedTickers: 5,
        failedTickers: 1,
        firstError: new Error('Yahoo 429'),
      });

      const result = await controller.runGapScan();

      expect(result).toMatchObject({
        status: 'failed',
        checkedTickers: 5,
        failedTickers: 1,
        error: '1 of 5 tickers could not be checked: Yahoo 429',
      });
    });

    it('reports failure when a watchlist could not be loaded', async () => {
      cronService.scanGaps.mockResolvedValue({
        ...cleanSummary,
        failedWatchlists: 1,
        firstError: new Error('db down'),
      });

      const result = await controller.runGapScan();

      expect(result.status).toBe('failed');
      expect(result.error).toContain('watchlists could not be loaded');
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
