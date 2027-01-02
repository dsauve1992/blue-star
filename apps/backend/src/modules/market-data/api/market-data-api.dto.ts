export interface ChartCandleApiDto {
  time: string | number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ChartDataApiDto {
  symbol: string;
  exchange: string;
  interval: string;
  candles: ChartCandleApiDto[];
}

export interface GetChartDataApiResponseDto {
  chartData: ChartDataApiDto;
}
