import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { WatchlistId } from '../../watchlist/watchlist.module';
import {
  MonitoringType,
  isValidMonitoringType,
} from '../domain/value-objects/monitoring-type';
import { InvariantError } from '../domain/domain-errors';
import type { AuthContext, AuthenticatedRequest } from '../../auth/auth.module';
import { WatchlistMonitoringApiMapper } from './watchlist-monitoring-api.mapper';
import {
  ActivateMonitoringApiResponseDto,
  DeactivateMonitoringApiResponseDto,
  GetMonitoringStatusApiResponseDto,
  RunGapScanApiResponseDto,
} from './watchlist-monitoring-api.dto';
import {
  ActivateMonitoringRequestDto,
  ActivateMonitoringUseCase,
} from '../use-cases/activate-monitoring.use-case';
import {
  DeactivateMonitoringRequestDto,
  DeactivateMonitoringUseCase,
} from '../use-cases/deactivate-monitoring.use-case';
import {
  GetMonitoringStatusRequestDto,
  GetMonitoringStatusUseCase,
} from '../use-cases/get-monitoring-status.use-case';
import {
  WatchlistMonitoringCronService,
  describeGapScanFailures,
} from '../infrastructure/services/watchlist-monitoring-cron.service';
import { ManualTrigger } from '../../../shared/decorators/manual-trigger.decorator';

@Controller('watchlist-monitoring')
export class WatchlistMonitoringController {
  constructor(
    private readonly activateMonitoringUseCase: ActivateMonitoringUseCase,
    private readonly deactivateMonitoringUseCase: DeactivateMonitoringUseCase,
    private readonly getMonitoringStatusUseCase: GetMonitoringStatusUseCase,
    private readonly watchlistMonitoringApiMapper: WatchlistMonitoringApiMapper,
    private readonly cronService: WatchlistMonitoringCronService,
  ) {}

  @Post('run-gap-scan')
  @ManualTrigger()
  async runGapScan(): Promise<RunGapScanApiResponseDto> {
    const summary = await this.cronService.scanGaps();
    const counts = {
      watchlists: summary.watchlists,
      checkedTickers: summary.checkedTickers,
      failedTickers: summary.failedTickers,
      failedWatchlists: summary.failedWatchlists,
    };
    if (summary.failedTickers > 0 || summary.failedWatchlists > 0) {
      return {
        status: 'failed',
        ...counts,
        error: describeGapScanFailures(summary),
      };
    }
    return { status: 'completed', ...counts };
  }

  @Get(':watchlistId')
  async getMonitoringStatus(
    @Param('watchlistId') watchlistId: string,
    @Req() req: AuthenticatedRequest,
  ): Promise<GetMonitoringStatusApiResponseDto> {
    const user = req.user;
    const authContext: AuthContext = {
      userId: user.userId,
    };

    const request: GetMonitoringStatusRequestDto = {
      watchlistId: WatchlistId.of(watchlistId),
    };

    const useCaseResponse = await this.getMonitoringStatusUseCase.execute(
      request,
      authContext,
    );
    return this.watchlistMonitoringApiMapper.mapGetMonitoringStatusResponse(
      useCaseResponse,
    );
  }

  @Post(':watchlistId/activate')
  async activateMonitoring(
    @Param('watchlistId') watchlistId: string,
    @Body() body: { type?: string } = {},
    @Req() req: AuthenticatedRequest,
  ): Promise<ActivateMonitoringApiResponseDto> {
    const type = this.parseMonitoringType(body.type);

    const user = req.user;
    const authContext: AuthContext = {
      userId: user.userId,
    };

    const request: ActivateMonitoringRequestDto = {
      watchlistId: WatchlistId.of(watchlistId),
      type,
    };

    const useCaseResponse = await this.activateMonitoringUseCase.execute(
      request,
      authContext,
    );
    return this.watchlistMonitoringApiMapper.mapActivateMonitoringResponse(
      useCaseResponse,
    );
  }

  @Post(':watchlistId/deactivate')
  async deactivateMonitoring(
    @Param('watchlistId') watchlistId: string,
    @Body() body: { type?: string } = {},
    @Req() req: AuthenticatedRequest,
  ): Promise<DeactivateMonitoringApiResponseDto> {
    const type = this.parseMonitoringType(body.type);

    const user = req.user;
    const authContext: AuthContext = {
      userId: user.userId,
    };

    const request: DeactivateMonitoringRequestDto = {
      watchlistId: WatchlistId.of(watchlistId),
      type,
    };

    const useCaseResponse = await this.deactivateMonitoringUseCase.execute(
      request,
      authContext,
    );
    return this.watchlistMonitoringApiMapper.mapDeactivateMonitoringResponse(
      useCaseResponse,
    );
  }

  private parseMonitoringType(type?: string): MonitoringType | undefined {
    if (type === undefined) {
      return undefined;
    }
    if (!isValidMonitoringType(type)) {
      throw new InvariantError(`Invalid monitoring type: ${type}`);
    }
    return type;
  }
}
