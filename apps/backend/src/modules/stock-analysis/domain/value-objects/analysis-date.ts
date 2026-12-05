import {
  getMarketDateKey,
  getMarketWeekStartKey,
} from '../../../../shared/utils/market-clock';

export class AnalysisDate {
  private constructor(public readonly value: string) {}

  static of(date: Date): AnalysisDate {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return new AnalysisDate(`${date.getFullYear()}-${month}-${day}`);
  }

  static today(): AnalysisDate {
    return new AnalysisDate(getMarketDateKey());
  }

  static forWeekly(): AnalysisDate {
    return new AnalysisDate(getMarketWeekStartKey());
  }

  toISOString(): string {
    return this.value;
  }
}
