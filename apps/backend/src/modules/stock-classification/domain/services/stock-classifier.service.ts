export interface RawStockClassification {
  ticker: string;
  sector: string;
  industry: string;
  industryKey: string;
}

export interface StockClassifierService {
  classify(ticker: string): Promise<RawStockClassification>;
}

export const CLASSIFIABLE_TICKER = /^[A-Z0-9][A-Z0-9.-]{0,15}$/;
