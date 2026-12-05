import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { Symbol } from '../../../shared/value-objects/symbol';
import { GetChartDataUseCase } from '../use-cases/get-chart-data.use-case';
import { MarketDataApiMapper } from './market-data-api.mapper';
import {
  GetCompanyProfileApiResponseDto,
  GetChartDataApiResponseDto,
} from './market-data-api.dto';
import { GetCompanyProfileUseCase } from '../use-cases/get-company-profile.use-case';
import { ChartInterval } from '../domain/services/chart-data.service';

const VALID_CHART_INTERVALS: ChartInterval[] = [
  '1',
  '5',
  '15',
  '30',
  '60',
  'D',
  'W',
  'M',
];

function parseIncludeExtendedHours(raw?: unknown): boolean {
  if (raw == null || raw === '') return true;
  const v = typeof raw === 'string' ? raw.toLowerCase() : undefined;
  if (v === 'false' || v === '0' || v === 'no') return false;
  if (v === 'true' || v === '1' || v === 'yes') return true;
  throw new BadRequestException(
    'includeExtendedHours must be one of true, false, 1, 0, yes, no',
  );
}

function parseSymbol(raw: string): Symbol {
  try {
    return Symbol.of(raw);
  } catch (error) {
    throw new BadRequestException(
      error instanceof Error ? error.message : 'Invalid symbol',
    );
  }
}

const MAX_BARS = 20000;

function parseBars(raw: string): number {
  const bars = Number.parseInt(raw, 10);
  if (
    !/^[1-9]\d*$/.test(raw) ||
    !Number.isSafeInteger(bars) ||
    bars > MAX_BARS
  ) {
    throw new BadRequestException(
      `bars must be a positive integer no greater than ${MAX_BARS}`,
    );
  }
  return bars;
}

@Controller('market-data')
export class MarketDataController {
  constructor(
    private readonly getCompanyProfileUseCase: GetCompanyProfileUseCase,
    private readonly getChartDataUseCase: GetChartDataUseCase,
    private readonly marketDataApiMapper: MarketDataApiMapper,
  ) {}

  @Get('profile')
  async getCompanyProfile(
    @Query('symbol') symbol: string,
  ): Promise<GetCompanyProfileApiResponseDto> {
    const response = await this.getCompanyProfileUseCase.execute({
      symbol: parseSymbol(symbol),
    });
    return { profile: response.profile };
  }

  @Get('chart')
  async getChartData(
    @Query('symbol') symbol: string,
    @Query('exchange') exchange: string,
    @Query('interval') interval: string = 'D',
    @Query('bars') bars: string = '200',
    @Query('includeExtendedHours') includeExtendedHours?: unknown,
  ): Promise<GetChartDataApiResponseDto> {
    if (!VALID_CHART_INTERVALS.includes(interval as ChartInterval)) {
      throw new BadRequestException(
        `Invalid interval: ${interval}. Must be one of: ${VALID_CHART_INTERVALS.join(', ')}`,
      );
    }

    const response = await this.getChartDataUseCase.execute({
      symbol: parseSymbol(symbol).value,
      exchange,
      interval: interval as ChartInterval,
      bars: parseBars(bars),
      includeExtendedHours: parseIncludeExtendedHours(includeExtendedHours),
    });

    return this.marketDataApiMapper.mapGetChartDataResponse(response);
  }
}
