import { Injectable } from '@nestjs/common';
import { GetChartDataApiResponseDto } from './market-data-api.dto';
import { GetChartDataResponseDto } from '../use-cases/get-chart-data.use-case';

@Injectable()
export class MarketDataApiMapper {
  mapGetChartDataResponse(
    useCaseResponse: GetChartDataResponseDto,
  ): GetChartDataApiResponseDto {
    const { chartData } = useCaseResponse;
    const isDaily = ['D', 'W', 'M'].includes(chartData.interval);

    return {
      chartData: {
        symbol: chartData.symbol,
        exchange: chartData.exchange,
        interval: chartData.interval,
        candles: chartData.pricePoints.map((point) => ({
          time: isDaily
            ? point.date.toISOString().split('T')[0]
            : Math.floor(point.date.getTime() / 1000),
          open: point.open,
          high: point.high,
          low: point.low,
          close: point.close,
          volume: point.volume,
        })),
      },
    };
  }
}
