import { apiClient } from "../../global/api/api-instance";

export interface StockClassificationResponse {
  symbol: string;
  sector: string | null;
  industry: string | null;
  industryGroup: string | null;
}

export class StockClassificationClient {
  async getStockClassification(
    symbol: string,
  ): Promise<StockClassificationResponse> {
    const response = await apiClient.get<StockClassificationResponse>(
      `/stock-classification/${encodeURIComponent(symbol)}`,
    );
    return response.data;
  }
}
