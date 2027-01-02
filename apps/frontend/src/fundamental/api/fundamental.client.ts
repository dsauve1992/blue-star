import { apiClient } from "../../global/api/api-instance";

export interface QuarterlyGrowthApiDto {
  quarter: string;
  year: string;
  eps: number;
  revenue: number | null;
  epsGrowthPercent: number | null;
  revenueGrowthPercent: number | null;
  yearAgoEps: number | null;
  yearAgoRevenue: number | null;
}

export interface AnnualGrowthApiDto {
  year: string;
  eps: number;
  epsGrowthPercent: number | null;
  returnOnEquityPercent: number | null;
}

export interface FinancialReportApiDto {
  symbol: string;
  quarterlyGrowths: QuarterlyGrowthApiDto[];
  annualGrowths: AnnualGrowthApiDto[];
}

export interface ComputeFinancialReportApiResponseDto {
  report: FinancialReportApiDto;
}

export class FundamentalClient {
  async getFinancialReport(
    symbol: string,
  ): Promise<ComputeFinancialReportApiResponseDto> {
    const response = await apiClient.get<ComputeFinancialReportApiResponseDto>(
      `/fundamental/financial-report`,
      {
        params: { symbol },
      },
    );
    return response.data;
  }
}
