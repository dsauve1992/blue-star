import { Test, TestingModule } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { WatchlistMonitoringCronService } from './watchlist-monitoring-cron.service';
import { MonitoringType } from '../../domain/value-objects/monitoring-type';
import * as marketTime from './market-time.util';
import { getMarketDateKey } from './market-time.util';
import {
  WatchlistId,
  WatchlistTicker,
  FindWatchlistTickersUseCase,
} from '../../../watchlist/watchlist.module';
import type { WatchlistMonitoringReadRepository } from '../../domain/repositories/watchlist-monitoring-read.repository.interface';
import type { MonitoringAlertLogRepository } from '../../domain/repositories/monitoring-alert-log.repository.interface';
import type { BreakoutDetectionService } from '../../domain/services/breakout-detection.service';
import type { IGapDetectionService } from '../../domain/services/i-gap-detection.service';
import {
  CronJobNotificationService,
  NOTIFICATION_SERVICE,
  type NotificationService,
} from '../../../notification/notification.module';
import {
  WATCHLIST_MONITORING_READ_REPOSITORY,
  BREAKOUT_DETECTION_SERVICE,
  GAP_DETECTION_SERVICE,
  MONITORING_ALERT_LOG_REPOSITORY,
} from '../../constants/tokens';

describe('WatchlistMonitoringCronService — gap alerts', () => {
  let service: WatchlistMonitoringCronService;
  let monitoringReadRepository: jest.Mocked<WatchlistMonitoringReadRepository>;
  let alertLogRepository: jest.Mocked<MonitoringAlertLogRepository>;
  let findWatchlistTickers: jest.Mocked<FindWatchlistTickersUseCase>;
  let gapDetectionService: jest.Mocked<IGapDetectionService>;
  let notificationService: jest.Mocked<NotificationService>;
  let cronJobNotificationService: { notifyJobError: jest.Mock };

  const watchlistId = WatchlistId.of('11111111-1111-1111-1111-111111111111');
  const ticker = WatchlistTicker.of('AAPL');

  function buildWatchlist() {
    return { id: watchlistId, name: 'Momentum', tickers: [ticker] };
  }

  beforeEach(async () => {
    monitoringReadRepository = {
      findByWatchlistId: jest.fn(),
      findByWatchlistIdAndType: jest.fn(),
      findAllActive: jest.fn(),
      findAllActiveByType: jest
        .fn()
        .mockResolvedValue([{ watchlistId } as never]),
    };
    alertLogRepository = {
      hasAlerted: jest.fn().mockResolvedValue(false),
      recordAlert: jest.fn().mockResolvedValue(undefined),
    };
    findWatchlistTickers = {
      execute: jest.fn().mockResolvedValue(buildWatchlist()),
    } as unknown as jest.Mocked<FindWatchlistTickersUseCase>;
    gapDetectionService = {
      detect: jest.fn().mockResolvedValue({
        ticker,
        detected: true,
        entryPrice: 108,
        stopPrice: 100,
      }),
    };
    notificationService = { send: jest.fn().mockResolvedValue(undefined) };
    cronJobNotificationService = {
      notifyJobError: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WatchlistMonitoringCronService,
        {
          provide: CronJobNotificationService,
          useValue: cronJobNotificationService,
        },
        {
          provide: WATCHLIST_MONITORING_READ_REPOSITORY,
          useValue: monitoringReadRepository,
        },
        {
          provide: MONITORING_ALERT_LOG_REPOSITORY,
          useValue: alertLogRepository,
        },
        {
          provide: FindWatchlistTickersUseCase,
          useValue: findWatchlistTickers,
        },
        {
          provide: BREAKOUT_DETECTION_SERVICE,
          useValue: { detect: jest.fn() } as Partial<BreakoutDetectionService>,
        },
        { provide: GAP_DETECTION_SERVICE, useValue: gapDetectionService },
        { provide: NOTIFICATION_SERVICE, useValue: notificationService },
      ],
    }).compile();

    service = module.get(WatchlistMonitoringCronService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not push when no gap is detected', async () => {
    gapDetectionService.detect.mockResolvedValue({ ticker, detected: false });

    await service.monitorGaps();

    expect(notificationService.send).not.toHaveBeenCalled();
  });

  it('does not push or record when already alerted today (de-dup gate)', async () => {
    alertLogRepository.hasAlerted.mockResolvedValue(true);

    await service.monitorGaps();

    expect(notificationService.send).not.toHaveBeenCalled();
    expect(alertLogRepository.recordAlert).not.toHaveBeenCalled();
  });

  it('pushes the gap alert once and records it', async () => {
    await service.monitorGaps();

    expect(notificationService.send).toHaveBeenCalledTimes(1);
    expect(alertLogRepository.recordAlert).toHaveBeenCalledWith(
      'AAPL',
      getMarketDateKey(),
      MonitoringType.GAP,
    );
  });

  it('does not record the alert when the push fails', async () => {
    notificationService.send.mockRejectedValue(new Error('ntfy down'));

    await service.monitorGaps();

    expect(alertLogRepository.recordAlert).not.toHaveBeenCalled();
  });

  it('does not record when sending fails, and continues with the next ticker', async () => {
    const ticker2 = WatchlistTicker.of('MSFT');
    findWatchlistTickers.execute.mockResolvedValue({
      id: watchlistId,
      name: 'Momentum',
      tickers: [ticker, ticker2],
    } as never);
    notificationService.send
      .mockRejectedValueOnce(new Error('ntfy down'))
      .mockResolvedValue(undefined);

    await service.monitorGaps();

    expect(notificationService.send).toHaveBeenCalledTimes(2);
    expect(alertLogRepository.recordAlert).toHaveBeenCalledTimes(1);
    expect(alertLogRepository.recordAlert).toHaveBeenCalledWith(
      'MSFT',
      getMarketDateKey(),
      MonitoringType.GAP,
    );
  });

  it('continues with the next watchlist when loading one fails', async () => {
    const secondWatchlistId = WatchlistId.of(
      '22222222-2222-2222-2222-222222222222',
    );
    const msft = WatchlistTicker.of('MSFT');
    monitoringReadRepository.findAllActiveByType.mockResolvedValue([
      { watchlistId } as never,
      { watchlistId: secondWatchlistId } as never,
    ]);
    findWatchlistTickers.execute
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce({
        id: secondWatchlistId,
        name: 'Growth',
        tickers: [msft],
      } as never);

    const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    await service.monitorGaps();

    expect(errorLog).toHaveBeenCalledWith(
      expect.stringContaining('11111111-1111-1111-1111-111111111111'),
    );
    expect(gapDetectionService.detect).toHaveBeenCalledTimes(1);
    expect(gapDetectionService.detect).toHaveBeenCalledWith(msft);
    expect(notificationService.send).toHaveBeenCalledTimes(1);
    expect(alertLogRepository.recordAlert).toHaveBeenCalledWith(
      'MSFT',
      getMarketDateKey(),
      MonitoringType.GAP,
    );
  });

  it('scanGaps rejects when loading the active monitorings fails', async () => {
    monitoringReadRepository.findAllActiveByType.mockRejectedValue(
      new Error('db down'),
    );

    await expect(service.scanGaps()).rejects.toThrow('db down');
  });

  it('monitorGaps resolves and logs the error when loading the active monitorings fails', async () => {
    monitoringReadRepository.findAllActiveByType.mockRejectedValue(
      new Error('db down'),
    );
    const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    await expect(service.monitorGaps()).resolves.toBeUndefined();

    expect(errorLog).toHaveBeenCalledWith(
      'Watchlist Gap Monitoring failed: db down',
    );
  });

  describe('failure push', () => {
    const ticker2 = WatchlistTicker.of('MSFT');

    function pushedErrorMessage(): string {
      const [, error] = cronJobNotificationService.notifyJobError.mock
        .calls[0] as [unknown, Error];
      return error.message;
    }

    beforeEach(() => {
      findWatchlistTickers.execute.mockResolvedValue({
        id: watchlistId,
        name: 'Momentum',
        tickers: [ticker, ticker2],
      } as never);
    });

    it('pushes one failure when every ticker fails', async () => {
      gapDetectionService.detect.mockRejectedValue(new Error('yahoo down'));

      await service.monitorGaps();

      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledTimes(
        1,
      );
      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledWith(
        expect.objectContaining({ jobType: 'gap' }),
        expect.any(Error),
      );
      expect(pushedErrorMessage()).toBe(
        '2 of 2 tickers could not be checked: yahoo down',
      );
    });

    it('still alerts for the tickers that succeed and pushes one failure for the rest', async () => {
      gapDetectionService.detect
        .mockRejectedValueOnce(new Error('yahoo down'))
        .mockResolvedValueOnce({
          ticker: ticker2,
          detected: true,
          entryPrice: 108,
          stopPrice: 100,
        });

      await service.monitorGaps();

      expect(notificationService.send).toHaveBeenCalledTimes(1);
      expect(alertLogRepository.recordAlert).toHaveBeenCalledWith(
        'MSFT',
        getMarketDateKey(),
        MonitoringType.GAP,
      );
      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledTimes(
        1,
      );
      expect(pushedErrorMessage()).toBe(
        '1 of 2 tickers could not be checked: yahoo down',
      );
    });

    it('counts a failed gap alert send as a failed ticker', async () => {
      notificationService.send.mockRejectedValue(new Error('ntfy down'));

      await service.monitorGaps();

      expect(pushedErrorMessage()).toBe(
        '2 of 2 tickers could not be checked: ntfy down',
      );
    });

    it('pushes one failure when a watchlist cannot be loaded', async () => {
      const secondWatchlistId = WatchlistId.of(
        '22222222-2222-2222-2222-222222222222',
      );
      monitoringReadRepository.findAllActiveByType.mockResolvedValue([
        { watchlistId } as never,
        { watchlistId: secondWatchlistId } as never,
      ]);
      findWatchlistTickers.execute.mockRejectedValueOnce(new Error('db blip'));
      jest.spyOn(Logger.prototype, 'error').mockImplementation();

      await service.monitorGaps();

      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledTimes(
        1,
      );
      expect(pushedErrorMessage()).toBe(
        '1 of 2 watchlists could not be loaded: db blip',
      );
    });

    it('does not push when nothing fails', async () => {
      await service.monitorGaps();

      expect(notificationService.send).toHaveBeenCalledTimes(2);
      expect(cronJobNotificationService.notifyJobError).not.toHaveBeenCalled();
    });

    it('pushes the error when the whole job fails', async () => {
      const dbError = new Error('db unavailable');
      monitoringReadRepository.findAllActiveByType.mockRejectedValue(dbError);
      jest.spyOn(Logger.prototype, 'error').mockImplementation();

      await service.monitorGaps();

      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledTimes(
        1,
      );
      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledWith(
        expect.objectContaining({ jobType: 'gap' }),
        dbError,
      );
    });

    it('does not push from a manual scanGaps run', async () => {
      gapDetectionService.detect.mockRejectedValue(new Error('yahoo down'));

      await service.scanGaps();

      expect(cronJobNotificationService.notifyJobError).not.toHaveBeenCalled();
    });
  });
});

describe('WatchlistMonitoringCronService — breakout alerting', () => {
  let service: WatchlistMonitoringCronService;
  let alertLogRepository: jest.Mocked<MonitoringAlertLogRepository>;
  let breakoutDetectionService: jest.Mocked<BreakoutDetectionService>;
  let notificationService: jest.Mocked<NotificationService>;
  let monitoringReadRepository: Pick<
    jest.Mocked<WatchlistMonitoringReadRepository>,
    'findAllActiveByType'
  >;
  let findWatchlistTickers: jest.Mocked<FindWatchlistTickersUseCase>;
  let cronJobNotificationService: { notifyJobError: jest.Mock };

  const watchlistId = WatchlistId.of('11111111-1111-1111-1111-111111111111');
  const aapl = WatchlistTicker.of('AAPL');
  const msft = WatchlistTicker.of('MSFT');

  beforeEach(async () => {
    jest.spyOn(marketTime, 'isWithinMarketHours').mockReturnValue(true);
    alertLogRepository = {
      hasAlerted: jest.fn().mockResolvedValue(false),
      recordAlert: jest.fn().mockResolvedValue(undefined),
    };
    breakoutDetectionService = {
      detect: jest
        .fn()
        .mockImplementation((ticker: WatchlistTicker) =>
          Promise.resolve({ ticker, detected: true }),
        ),
    } as unknown as jest.Mocked<BreakoutDetectionService>;
    notificationService = { send: jest.fn().mockResolvedValue(undefined) };
    monitoringReadRepository = {
      findAllActiveByType: jest
        .fn()
        .mockResolvedValue([{ watchlistId } as never]),
    };
    cronJobNotificationService = {
      notifyJobError: jest.fn().mockResolvedValue(undefined),
    };
    findWatchlistTickers = {
      execute: jest.fn().mockResolvedValue({
        id: watchlistId,
        name: 'Momentum',
        tickers: [aapl, msft],
      }),
    } as unknown as jest.Mocked<FindWatchlistTickersUseCase>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WatchlistMonitoringCronService,
        {
          provide: WATCHLIST_MONITORING_READ_REPOSITORY,
          useValue: monitoringReadRepository,
        },
        {
          provide: MONITORING_ALERT_LOG_REPOSITORY,
          useValue: alertLogRepository,
        },
        {
          provide: FindWatchlistTickersUseCase,
          useValue: findWatchlistTickers,
        },
        {
          provide: BREAKOUT_DETECTION_SERVICE,
          useValue: breakoutDetectionService,
        },
        { provide: GAP_DETECTION_SERVICE, useValue: { detect: jest.fn() } },
        { provide: NOTIFICATION_SERVICE, useValue: notificationService },
        {
          provide: CronJobNotificationService,
          useValue: cronJobNotificationService,
        },
      ],
    }).compile();

    service = module.get(WatchlistMonitoringCronService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('records the BREAKOUT alert after the notification is sent', async () => {
    await service.monitorBreakouts();

    expect(alertLogRepository.recordAlert).toHaveBeenCalledWith(
      'AAPL',
      getMarketDateKey(),
      MonitoringType.BREAKOUT,
    );
  });

  it('does not record the alert when sending fails, and continues with the next ticker', async () => {
    notificationService.send
      .mockRejectedValueOnce(new Error('ntfy down'))
      .mockResolvedValue(undefined);

    await service.monitorBreakouts();

    expect(notificationService.send).toHaveBeenCalledTimes(2);
    expect(alertLogRepository.recordAlert).toHaveBeenCalledTimes(1);
    expect(alertLogRepository.recordAlert).toHaveBeenCalledWith(
      'MSFT',
      getMarketDateKey(),
      MonitoringType.BREAKOUT,
    );
  });

  it('continues with the next watchlist when loading one fails', async () => {
    const secondWatchlistId = WatchlistId.of(
      '22222222-2222-2222-2222-222222222222',
    );
    const nvda = WatchlistTicker.of('NVDA');
    monitoringReadRepository.findAllActiveByType.mockResolvedValue([
      { watchlistId } as never,
      { watchlistId: secondWatchlistId } as never,
    ]);
    findWatchlistTickers.execute
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce({
        id: secondWatchlistId,
        name: 'Growth',
        tickers: [nvda],
      } as never);

    const errorLog = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    await service.monitorBreakouts();

    expect(errorLog).toHaveBeenCalledWith(
      expect.stringContaining('11111111-1111-1111-1111-111111111111'),
    );
    expect(breakoutDetectionService.detect).toHaveBeenCalledTimes(1);
    expect(breakoutDetectionService.detect).toHaveBeenCalledWith(nvda);
    expect(notificationService.send).toHaveBeenCalledTimes(1);
    expect(alertLogRepository.recordAlert).toHaveBeenCalledWith(
      'NVDA',
      getMarketDateKey(),
      MonitoringType.BREAKOUT,
    );
    expect(cronJobNotificationService.notifyJobError).not.toHaveBeenCalled();
  });

  describe('failure push', () => {
    it('pushes one failure when every ticker fails', async () => {
      breakoutDetectionService.detect.mockRejectedValue(
        new Error('yahoo down'),
      );

      await service.monitorBreakouts();

      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledTimes(
        1,
      );
      const [options, error] = cronJobNotificationService.notifyJobError.mock
        .calls[0] as [unknown, Error];
      expect(options).toEqual(expect.objectContaining({ jobType: 'breakout' }));
      expect(error.message).toBe('2 of 2 breakout checks failed: yahoo down');
    });

    it('pushes the error when the whole job fails', async () => {
      const dbError = new Error('db unavailable');
      monitoringReadRepository.findAllActiveByType.mockRejectedValue(dbError);
      jest.spyOn(Logger.prototype, 'error').mockImplementation();

      await service.monitorBreakouts();

      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledTimes(
        1,
      );
      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledWith(
        expect.objectContaining({ jobType: 'breakout' }),
        dbError,
      );
    });

    it('pushes one failure when every watchlist fails to load', async () => {
      findWatchlistTickers.execute.mockRejectedValue(new Error('db down'));
      jest.spyOn(Logger.prototype, 'error').mockImplementation();

      await service.monitorBreakouts();

      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledTimes(
        1,
      );
    });

    it('does not push again while the failure persists', async () => {
      breakoutDetectionService.detect.mockRejectedValue(
        new Error('yahoo down'),
      );

      await service.monitorBreakouts();
      await service.monitorBreakouts();

      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledTimes(
        1,
      );
    });

    it('pushes again after a healthy run in between', async () => {
      breakoutDetectionService.detect.mockRejectedValueOnce(new Error('down'));
      breakoutDetectionService.detect.mockRejectedValueOnce(new Error('down'));

      await service.monitorBreakouts();
      await service.monitorBreakouts();
      breakoutDetectionService.detect.mockRejectedValueOnce(new Error('down'));
      breakoutDetectionService.detect.mockRejectedValueOnce(new Error('down'));
      await service.monitorBreakouts();

      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledTimes(
        2,
      );
    });

    it('re-arms after a run with no active monitorings', async () => {
      breakoutDetectionService.detect.mockRejectedValue(
        new Error('yahoo down'),
      );

      await service.monitorBreakouts();
      monitoringReadRepository.findAllActiveByType.mockResolvedValueOnce([]);
      await service.monitorBreakouts();
      await service.monitorBreakouts();

      expect(cronJobNotificationService.notifyJobError).toHaveBeenCalledTimes(
        2,
      );
    });

    it('does not push when one ticker fails and another succeeds', async () => {
      breakoutDetectionService.detect
        .mockRejectedValueOnce(new Error('yahoo down'))
        .mockResolvedValueOnce({ ticker: msft, detected: true });

      await service.monitorBreakouts();

      expect(notificationService.send).toHaveBeenCalledTimes(1);
      expect(alertLogRepository.recordAlert).toHaveBeenCalledWith(
        'MSFT',
        getMarketDateKey(),
        MonitoringType.BREAKOUT,
      );
      expect(cronJobNotificationService.notifyJobError).not.toHaveBeenCalled();
    });

    it('does not push outside market hours', async () => {
      jest.spyOn(marketTime, 'isWithinMarketHours').mockReturnValue(false);
      monitoringReadRepository.findAllActiveByType.mockRejectedValue(
        new Error('db down'),
      );

      await service.monitorBreakouts();

      expect(cronJobNotificationService.notifyJobError).not.toHaveBeenCalled();
    });
  });
});
