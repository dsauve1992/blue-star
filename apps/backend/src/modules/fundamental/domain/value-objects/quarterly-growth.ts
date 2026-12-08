export class QuarterlyGrowth {
  private constructor(
    public readonly quarter: string,
    public readonly year: string,
    public readonly eps: number,
    public readonly revenue: number | null,
    public readonly epsGrowthPercent: number | null,
    public readonly revenueGrowthPercent: number | null,
    public readonly yearAgoEps: number | null,
    public readonly yearAgoRevenue: number | null,
  ) {}

  static of(data: {
    quarter: string;
    year: string;
    eps: number;
    revenue: number | null;
    epsGrowthPercent: number | null;
    revenueGrowthPercent: number | null;
    yearAgoEps: number | null;
    yearAgoRevenue: number | null;
  }): QuarterlyGrowth {
    return new QuarterlyGrowth(
      data.quarter,
      data.year,
      data.eps,
      data.revenue,
      data.epsGrowthPercent,
      data.revenueGrowthPercent,
      data.yearAgoEps,
      data.yearAgoRevenue,
    );
  }
}
