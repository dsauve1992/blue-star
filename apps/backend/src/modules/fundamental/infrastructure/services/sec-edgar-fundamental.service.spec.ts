import { ConfigService } from '@nestjs/config';
import { Symbol } from '../../../../shared/value-objects/symbol';
import { SecEdgarFundamentalService } from './sec-edgar-fundamental.service';
import { ComputeFinancialReportUseCase } from '../../use-cases/compute-financial-report.use-case';

interface FactInput {
  start: string;
  end: string;
  val: number;
  accn: string;
  fy: number;
  fp: string;
  form?: string;
  filed?: string;
}

function fact(input: FactInput) {
  return { form: '10-Q', filed: input.end, ...input };
}

interface FilingInput {
  accn: string;
  fy: number;
  fp: string;
  form?: string;
  filed?: string;
  periods: { start: string; end: string; revenue?: number; eps?: number }[];
}

function companyFacts(
  filings: FilingInput[],
  revenueConcept = 'RevenueFromContractWithCustomerExcludingAssessedTax',
) {
  const revenue = filings.flatMap(({ periods, ...filing }) =>
    periods
      .filter((period) => period.revenue != null)
      .map((period) => fact({ ...filing, ...period, val: period.revenue! })),
  );
  const eps = filings.flatMap(({ periods, ...filing }) =>
    periods
      .filter((period) => period.eps != null)
      .map((period) => fact({ ...filing, ...period, val: period.eps! })),
  );
  return {
    facts: {
      'us-gaap': {
        [revenueConcept]: { units: { USD: revenue } },
        EarningsPerShareDiluted: { units: { 'USD/shares': eps } },
      },
    },
  };
}

type EpsRow = [
  start: string,
  end: string,
  val: number,
  filed: string,
  fy: number,
  fp: string,
];

function epsFacts(diluted: EpsRow[], basic: EpsRow[] = []) {
  const toFacts = (rows: EpsRow[]) => ({
    units: {
      'USD/shares': rows.map(([start, end, val, filed, fy, fp]) => ({
        start,
        end,
        val,
        filed,
        fy,
        fp,
        accn: filed,
        form: fp === 'FY' ? '10-K' : '10-Q',
      })),
    },
  });
  return {
    facts: {
      'us-gaap': {
        EarningsPerShareDiluted: toFacts(diluted),
        EarningsPerShareBasic: toFacts(basic),
      },
    },
  };
}

const nvidiaAcrossTenForOneSplit: EpsRow[] = [
  ['2023-01-30', '2023-04-30', 0.82, '2023-05-26', 2024, 'Q1'],
  ['2023-05-01', '2023-07-30', 2.48, '2023-08-28', 2024, 'Q2'],
  ['2023-01-30', '2023-07-30', 3.3, '2023-08-28', 2024, 'Q2'],
  ['2023-07-31', '2023-10-29', 3.71, '2023-11-21', 2024, 'Q3'],
  ['2023-01-30', '2024-01-28', 11.93, '2024-02-21', 2024, 'FY'],
  ['2024-01-29', '2024-04-28', 5.98, '2024-05-29', 2025, 'Q1'],
  ['2023-01-30', '2023-04-30', 0.82, '2024-05-29', 2025, 'Q1'],
  ['2024-04-29', '2024-07-28', 0.67, '2024-08-28', 2025, 'Q2'],
  ['2023-05-01', '2023-07-30', 0.25, '2024-08-28', 2025, 'Q2'],
  ['2023-01-30', '2023-07-30', 0.33, '2024-08-28', 2025, 'Q2'],
  ['2024-07-29', '2024-10-27', 0.78, '2024-11-20', 2025, 'Q3'],
  ['2023-07-31', '2023-10-29', 0.37, '2024-11-20', 2025, 'Q3'],
  ['2024-01-29', '2025-01-26', 2.94, '2025-02-26', 2025, 'FY'],
  ['2023-01-30', '2024-01-28', 1.19, '2025-02-26', 2025, 'FY'],
  ['2025-01-27', '2025-04-27', 0.76, '2025-05-28', 2026, 'Q1'],
  ['2024-01-29', '2024-04-28', 0.6, '2025-05-28', 2026, 'Q1'],
];

const calendarYear2024: FilingInput[] = [
  {
    accn: 'q1',
    fy: 2024,
    fp: 'Q1',
    periods: [{ start: '2024-01-01', end: '2024-03-31', revenue: 100, eps: 1 }],
  },
  {
    accn: 'q2',
    fy: 2024,
    fp: 'Q2',
    periods: [
      { start: '2024-04-01', end: '2024-06-30', revenue: 110, eps: 1.1 },
      { start: '2024-01-01', end: '2024-06-30', revenue: 210, eps: 2.1 },
    ],
  },
  {
    accn: 'q3',
    fy: 2024,
    fp: 'Q3',
    periods: [
      { start: '2024-07-01', end: '2024-09-30', revenue: 120, eps: 1.2 },
      { start: '2024-01-01', end: '2024-09-30', revenue: 330, eps: 3.3 },
    ],
  },
  {
    accn: 'k',
    fy: 2024,
    fp: 'FY',
    form: '10-K',
    periods: [
      { start: '2024-01-01', end: '2024-12-31', revenue: 460, eps: 4.6 },
    ],
  },
];

describe('SecEdgarFundamentalService', () => {
  let service: SecEdgarFundamentalService;
  let fetchMock: jest.Mock;
  const originalFetch = global.fetch;

  beforeEach(() => {
    service = new SecEdgarFundamentalService({
      get: () => 'test@example.com',
    } as unknown as ConfigService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  function mockSec(facts: unknown, factsStatus = 200) {
    fetchMock = jest.fn((url: string) =>
      Promise.resolve(
        url.endsWith('company_tickers.json')
          ? {
              ok: true,
              status: 200,
              json: () =>
                Promise.resolve({
                  0: { cik_str: 1425205, ticker: 'TEST' },
                  1: { cik_str: 1067983, ticker: 'BRK-B' },
                }),
            }
          : {
              ok: factsStatus === 200,
              status: factsStatus,
              json: () => Promise.resolve(facts),
            },
      ),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
  }

  async function fetchQuarters(symbol = 'TEST') {
    const statements = await service.getIncomeStatementHistory(
      Symbol.of(symbol),
    );
    return statements.map((s) => ({
      label: `${s.period} ${s.fiscalYear}`,
      revenue: s.revenue,
      eps: s.eps,
    }));
  }

  it('should require a contact email for the SEC User-Agent', () => {
    expect(
      () =>
        new SecEdgarFundamentalService({
          get: () => undefined,
        } as unknown as ConfigService),
    ).toThrow('SEC_EDGAR_CONTACT_EMAIL is required');
  });

  it('should send the contact email in the User-Agent and pad the CIK', async () => {
    mockSec(companyFacts(calendarYear2024));

    await fetchQuarters();

    expect(fetchMock).toHaveBeenCalledWith(
      'https://data.sec.gov/api/xbrl/companyfacts/CIK0001425205.json',
      expect.objectContaining({
        headers: { 'User-Agent': 'BlueStar test@example.com' },
        signal: expect.any(AbortSignal) as AbortSignal,
      }),
    );
  });

  it('should take standalone quarters and derive Q4 from the annual report', async () => {
    mockSec(companyFacts(calendarYear2024));

    const quarters = await fetchQuarters();

    expect(quarters.map((q) => q.label)).toEqual([
      'Q4 2024',
      'Q3 2024',
      'Q2 2024',
      'Q1 2024',
    ]);
    expect(quarters[0].revenue).toBe(130);
    expect(quarters[0].eps).toBeCloseTo(1.3);
    expect(quarters[2]).toEqual({ label: 'Q2 2024', revenue: 110, eps: 1.1 });
  });

  it('should not derive Q4 when an earlier quarter of that fiscal year is missing', async () => {
    mockSec(
      companyFacts(calendarYear2024.filter((filing) => filing.accn !== 'q2')),
    );

    const quarters = await fetchQuarters();

    expect(quarters.map((q) => q.label)).toEqual(['Q3 2024', 'Q1 2024']);
  });

  it('should label quarters by fiscal year for off-calendar filers', async () => {
    mockSec(
      companyFacts([
        {
          accn: 'q1',
          fy: 2026,
          fp: 'Q1',
          periods: [
            { start: '2025-07-01', end: '2025-09-30', revenue: 10, eps: 1 },
          ],
        },
        {
          accn: 'q1-next',
          fy: 2027,
          fp: 'Q1',
          periods: [
            { start: '2026-07-01', end: '2026-09-30', revenue: 15, eps: 1.5 },
            { start: '2025-07-01', end: '2025-09-30', revenue: 10, eps: 1 },
          ],
        },
      ]),
    );

    const quarters = await fetchQuarters();

    expect(quarters.map((q) => q.label)).toEqual(['Q1 2027', 'Q1 2026']);
  });

  it('should use the latest filed value when a period is restated', async () => {
    mockSec(
      companyFacts([
        {
          accn: 'original',
          fy: 2024,
          fp: 'Q1',
          filed: '2024-05-01',
          periods: [
            { start: '2024-01-01', end: '2024-03-31', revenue: 100, eps: 1 },
          ],
        },
        {
          accn: 'restated',
          fy: 2025,
          fp: 'Q1',
          filed: '2025-05-01',
          periods: [
            { start: '2025-01-01', end: '2025-03-31', revenue: 130, eps: 1.3 },
            { start: '2024-01-01', end: '2024-03-31', revenue: 95, eps: 0.9 },
          ],
        },
      ]),
    );

    const quarters = await fetchQuarters();

    expect(quarters).toEqual([
      { label: 'Q1 2025', revenue: 130, eps: 1.3 },
      { label: 'Q1 2024', revenue: 95, eps: 0.9 },
    ]);
  });

  it('should keep quarters with EPS but no reported revenue', async () => {
    mockSec(
      companyFacts(
        calendarYear2024.map((filing) => ({
          ...filing,
          periods: filing.periods.map((period) => ({
            ...period,
            revenue: undefined,
          })),
        })),
      ),
    );

    const quarters = await fetchQuarters();

    expect(quarters.map((q) => q.label)).toEqual([
      'Q4 2024',
      'Q3 2024',
      'Q2 2024',
      'Q1 2024',
    ]);
    expect(quarters.every((q) => q.revenue === null)).toBe(true);
    expect(quarters[0].eps).toBeCloseTo(1.3);
  });

  it('should fall back to the next revenue concept in priority order', async () => {
    mockSec(companyFacts(calendarYear2024, 'SalesRevenueNet'));

    const quarters = await fetchQuarters();

    expect(quarters).toHaveLength(4);
  });

  it('should normalise exchange prefixes and share-class dots to SEC tickers', async () => {
    mockSec(companyFacts(calendarYear2024));

    await service.getIncomeStatementHistory(Symbol.of('NYSE:BRK.B'));

    expect(fetchMock).toHaveBeenCalledWith(
      'https://data.sec.gov/api/xbrl/companyfacts/CIK0001067983.json',
      expect.anything(),
    );
  });

  it('should return no statements for a ticker SEC does not know', async () => {
    mockSec(companyFacts(calendarYear2024));

    expect(await fetchQuarters('TSM')).toEqual([]);
  });

  it('should return no statements when SEC has no company facts', async () => {
    mockSec(undefined, 404);

    expect(await fetchQuarters()).toEqual([]);
  });

  it('should relabel a period whose fiscal year the filer left stale', async () => {
    mockSec(
      epsFacts([
        ['2025-06-01', '2025-08-31', 1.01, '2025-09-10', 2026, 'Q1'],
        ['2025-09-01', '2025-11-30', 2.1, '2025-12-11', 2026, 'Q2'],
        ['2025-12-01', '2026-02-28', 1.27, '2026-03-11', 2026, 'Q3'],
        ['2025-06-01', '2026-05-31', 5.83, '2026-06-22', 2026, 'FY'],
        ['2026-06-01', '2026-08-31', 1.56, '2026-09-11', 2026, 'Q1'],
        ['2025-06-01', '2025-08-31', 1.01, '2026-09-11', 2026, 'Q1'],
      ]),
    );

    const quarters = await fetchQuarters();

    expect(quarters.map((q) => q.label)).toEqual([
      'Q1 2027',
      'Q4 2026',
      'Q3 2026',
      'Q2 2026',
      'Q1 2026',
    ]);
    expect(quarters.map((q) => q.eps)).toEqual([
      1.56,
      expect.closeTo(1.45),
      1.27,
      2.1,
      1.01,
    ]);
  });

  it('should not move a stale period onto a label a later period holds', async () => {
    mockSec(
      epsFacts([
        ['2024-04-27', '2024-07-26', 1.17, '2024-08-29', 2025, 'Q1'],
        ['2025-04-26', '2025-07-25', 1.15, '2025-08-28', 2025, 'Q1'],
        ['2026-05-02', '2026-07-31', 1.88, '2026-09-03', 2026, 'Q1'],
      ]),
    );

    const quarters = await fetchQuarters();

    expect(quarters.map((q) => [q.label, q.eps])).toEqual([
      ['Q1 2026', 1.88],
      ['Q1 2025', 1.15],
    ]);
  });

  it('should not push later periods up behind an old tag that collides', async () => {
    mockSec(
      epsFacts([
        ['2015-08-01', '2015-10-31', 0.4, '2015-11-24', 2016, 'Q3'],
        ['2016-08-01', '2016-10-29', 0.5, '2016-11-23', 2016, 'Q3'],
        ['2017-07-30', '2017-10-28', 0.6, '2017-11-21', 2017, 'Q3'],
      ]),
    );

    const quarters = await fetchQuarters();

    expect(quarters.map((q) => [q.label, q.eps])).toEqual([
      ['Q3 2017', 0.6],
      ['Q3 2016', 0.5],
    ]);
  });

  it('should not derive a fourth quarter from an annual period that ends before the first three', async () => {
    mockSec(
      epsFacts([
        ['2023-01-29', '2024-02-03', 2.92, '2024-03-26', 2024, 'FY'],
        ['2024-02-04', '2025-02-01', 3.23, '2025-03-25', 2025, 'FY'],
        ['2025-02-02', '2026-01-31', 3.89, '2026-03-24', 2025, 'FY'],
        ['2026-02-01', '2026-05-02', 0.92, '2026-06-05', 2026, 'Q1'],
        ['2026-05-03', '2026-08-01', 1.42, '2026-09-04', 2026, 'Q2'],
        ['2026-08-02', '2026-10-31', 0.6, '2026-12-09', 2026, 'Q3'],
      ]),
    );

    const quarters = await fetchQuarters();

    expect(quarters.map((q) => q.label)).toEqual([
      'Q3 2026',
      'Q2 2026',
      'Q1 2026',
    ]);
  });

  it('should keep labels of colliding periods less than half a year apart', async () => {
    mockSec(
      epsFacts([
        ['2025-06-01', '2025-08-31', 1.01, '2025-09-10', 2026, 'Q1'],
        ['2025-09-01', '2025-11-30', 2.1, '2025-12-11', 2026, 'Q1'],
      ]),
    );

    const quarters = await fetchQuarters();

    expect(quarters.map((q) => q.label)).toEqual(['Q1 2026']);
  });

  describe('annual financials', () => {
    interface AnnualFilingInput {
      fiscalYear: number;
      form?: string;
      unit?: string;
      eps: Record<number, number>;
      netIncome?: number;
      equity?: number;
    }

    function annualFacts(filings: AnnualFilingInput[]) {
      const epsByUnit: Record<string, unknown[]> = {};
      const netIncome: unknown[] = [];
      const equity: unknown[] = [];
      for (const filing of filings) {
        const base = {
          accn: `k-${filing.fiscalYear}`,
          fy: filing.fiscalYear,
          fp: 'FY',
          form: filing.form ?? '10-K',
          filed: `${filing.fiscalYear + 1}-02-15`,
        };
        const yearEnd = `${filing.fiscalYear}-12-31`;
        const unit = filing.unit ?? 'USD/shares';
        for (const [year, val] of Object.entries(filing.eps)) {
          (epsByUnit[unit] ??= []).push({
            ...base,
            start: `${year}-01-01`,
            end: `${year}-12-31`,
            val,
          });
        }
        if (filing.netIncome != null) {
          netIncome.push({
            ...base,
            start: `${filing.fiscalYear}-01-01`,
            end: yearEnd,
            val: filing.netIncome,
          });
        }
        if (filing.equity != null) {
          equity.push({ ...base, end: yearEnd, val: filing.equity });
        }
      }
      return {
        facts: {
          'us-gaap': {
            EarningsPerShareDiluted: { units: epsByUnit },
            NetIncomeLoss: { units: { USD: netIncome } },
            StockholdersEquity: { units: { USD: equity } },
          },
        },
      };
    }

    const fetchYears = (limit?: number) =>
      service.getAnnualFinancialsHistory(Symbol.of('TEST'), { limit });

    it('should return fiscal years newest first with net income and year-end equity', async () => {
      mockSec(
        annualFacts([
          { fiscalYear: 2023, eps: { 2023: 2 }, netIncome: 200, equity: 1000 },
          {
            fiscalYear: 2024,
            eps: { 2024: 3, 2023: 2 },
            netIncome: 300,
            equity: 1200,
          },
        ]),
      );

      const years = await fetchYears();

      expect(years.map((y) => ({ ...y }))).toEqual([
        {
          symbol: 'TEST',
          fiscalYear: '2024',
          eps: 3,
          comparableEps: { current: 3, previous: 2 },
          netIncome: 300,
          stockholdersEquity: 1200,
        },
        {
          symbol: 'TEST',
          fiscalYear: '2023',
          eps: 2,
          comparableEps: null,
          netIncome: 200,
          stockholdersEquity: 1000,
        },
      ]);
    });

    it('should relabel a fiscal year the filer left stale', async () => {
      mockSec(
        epsFacts([
          ['2024-02-01', '2025-01-31', 6.36, '2025-03-05', 2025, 'FY'],
          ['2025-02-01', '2026-01-31', 7.8, '2026-03-02', 2025, 'FY'],
          ['2024-02-01', '2025-01-31', 6.36, '2026-03-02', 2025, 'FY'],
        ]),
      );

      const years = await fetchYears();

      expect(years.map((y) => [y.fiscalYear, y.eps, y.comparableEps])).toEqual([
        ['2026', 7.8, { current: 7.8, previous: 6.36 }],
        ['2025', 6.36, null],
      ]);
    });

    it('should not let a quarter tagged FY shift the fiscal year it shares a tag with', async () => {
      mockSec(
        epsFacts([
          ['2023-05-01', '2024-04-30', 0.59, '2024-06-14', 2024, 'FY'],
          ['2024-05-01', '2024-07-31', -0.48, '2024-08-30', 2025, 'FY'],
          ['2024-05-01', '2025-04-30', -1.04, '2025-06-13', 2025, 'FY'],
          ['2025-05-01', '2026-04-30', 3.43, '2026-06-12', 2026, 'FY'],
        ]),
      );

      const years = await fetchYears();

      expect(years.map((y) => [y.fiscalYear, y.eps])).toEqual([
        ['2026', 3.43],
        ['2025', -1.04],
        ['2024', 0.59],
      ]);
    });

    it('should pair EPS from the same filing so a stock split does not mix share bases', async () => {
      mockSec(
        annualFacts([
          { fiscalYear: 2022, eps: { 2022: 40 } },
          { fiscalYear: 2023, eps: { 2023: 20, 2022: 40 } },
          { fiscalYear: 2024, eps: { 2024: 3, 2023: 2 } },
        ]),
      );

      const years = await fetchYears();

      expect(years.map((y) => [y.fiscalYear, y.comparableEps])).toEqual([
        ['2024', { current: 3, previous: 2 }],
        ['2023', { current: 20, previous: 40 }],
        ['2022', null],
      ]);
    });

    it('should restate annual EPS filed before a stock split onto the post-split share base', async () => {
      mockSec(
        annualFacts([
          { fiscalYear: 2021, eps: { 2020: 31.1, 2021: 33.44 } },
          { fiscalYear: 2022, eps: { 2020: 31.1, 2021: 33.44, 2022: 38.47 } },
          { fiscalYear: 2023, eps: { 2021: 33.44, 2022: 38.47, 2023: 40.66 } },
          {
            fiscalYear: 2024,
            eps: { 2022: 2.5647, 2023: 2.7107, 2024: 2.97 },
          },
        ]),
      );

      const years = await fetchYears(4);

      expect(years.map((y) => y.fiscalYear)).toEqual([
        '2024',
        '2023',
        '2022',
        '2021',
      ]);
      expect(years[0].eps).toBeCloseTo(2.97);
      expect(years[1].eps).toBeCloseTo(2.711);
      expect(years[2].eps).toBeCloseTo(2.565);
      expect(years[3].eps).toBeCloseTo(2.229);
    });

    it('should only pair a fiscal year with the one immediately before it', async () => {
      mockSec(annualFacts([{ fiscalYear: 2024, eps: { 2024: 3, 2022: 1 } }]));

      const [latest] = await fetchYears();

      expect(latest.comparableEps).toBeNull();
    });

    it('should fall back to another currency for the comparable pair of a 20-F filer', async () => {
      const facts = annualFacts([
        { fiscalYear: 2025, form: '20-F', eps: { 2025: -0.59 } },
        {
          fiscalYear: 2025,
          form: '20-F',
          unit: 'HKD/shares',
          eps: { 2025: -4.61, 2024: -5.99 },
        },
      ]);
      mockSec(facts);

      const years = await fetchYears();

      expect(years.map((y) => ({ ...y }))).toEqual([
        expect.objectContaining({
          fiscalYear: '2025',
          eps: -0.59,
          comparableEps: { current: -4.61, previous: -5.99 },
        }),
      ]);
    });

    it('should ignore quarterly periods', async () => {
      mockSec(companyFacts(calendarYear2024));

      const years = await fetchYears();

      expect(years.map((y) => [y.fiscalYear, y.eps])).toEqual([['2024', 4.6]]);
      expect(years[0].netIncome).toBeNull();
      expect(years[0].stockholdersEquity).toBeNull();
    });

    it('should cap the history at the requested number of years', async () => {
      mockSec(
        annualFacts(
          [2020, 2021, 2022, 2023, 2024].map((year) => ({
            fiscalYear: year,
            eps: { [year]: 1 },
          })),
        ),
      );

      const years = await fetchYears(3);

      expect(years.map((y) => y.fiscalYear)).toEqual(['2024', '2023', '2022']);
    });

    it('should share one companyfacts download between concurrent requests', async () => {
      mockSec(companyFacts(calendarYear2024));

      await Promise.all([
        service.getIncomeStatementHistory(Symbol.of('TEST')),
        service.getAnnualFinancialsHistory(Symbol.of('TEST')),
      ]);

      const companyFactsCalls = fetchMock.mock.calls.filter(([url]) =>
        (url as string).includes('companyfacts'),
      );
      expect(companyFactsCalls).toHaveLength(1);
    });
  });

  it('should re-request company_tickers.json after a timeout instead of caching the failure', async () => {
    mockSec(companyFacts(calendarYear2024));
    const succeed = fetchMock.getMockImplementation() as typeof fetch;
    const timeout = Object.assign(new Error('timed out'), {
      name: 'TimeoutError',
    });
    fetchMock.mockRejectedValueOnce(timeout);

    await expect(fetchQuarters()).rejects.toThrow('timed out');
    fetchMock.mockImplementation(succeed);

    await expect(fetchQuarters()).resolves.not.toHaveLength(0);
    const tickerCalls = fetchMock.mock.calls.filter(([url]) =>
      (url as string).endsWith('company_tickers.json'),
    );
    expect(tickerCalls).toHaveLength(2);
  });

  describe('company_tickers.json refresh', () => {
    const TTL_MS = 24 * 60 * 60 * 1000;
    let tickers: Record<string, { cik_str: number; ticker: string }>;
    let failTickers: boolean;

    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
      jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
      tickers = { 0: { cik_str: 1425205, ticker: 'TEST' } };
      failTickers = false;
      fetchMock = jest.fn((url: string) => {
        if (!url.endsWith('company_tickers.json')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve(companyFacts(calendarYear2024)),
          });
        }
        return failTickers
          ? Promise.reject(new Error('timed out'))
          : Promise.resolve({
              ok: true,
              status: 200,
              json: () => Promise.resolve(tickers),
            });
      });
      global.fetch = fetchMock as unknown as typeof fetch;
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    const tickerCalls = () =>
      fetchMock.mock.calls.filter(([url]) =>
        (url as string).endsWith('company_tickers.json'),
      ).length;

    it('should resolve a ticker SEC added after the map expired', async () => {
      expect(await fetchQuarters('NEW')).toEqual([]);

      tickers[1] = { cik_str: 7, ticker: 'NEW' };
      jest.setSystemTime(Date.now() + TTL_MS + 1);

      expect(await fetchQuarters('NEW')).not.toHaveLength(0);
      expect(tickerCalls()).toBe(2);
    });

    it('should reuse the map within 24 hours', async () => {
      await fetchQuarters();
      jest.setSystemTime(Date.now() + TTL_MS - 1);
      await fetchQuarters();

      expect(tickerCalls()).toBe(1);
    });

    it('should keep serving the previous map when an expired refresh fails', async () => {
      await fetchQuarters();
      jest.setSystemTime(Date.now() + TTL_MS + 1);
      failTickers = true;

      await expect(fetchQuarters()).resolves.not.toHaveLength(0);
      failTickers = false;
      await expect(fetchQuarters()).resolves.not.toHaveLength(0);

      expect(tickerCalls()).toBe(3);
    });

    it('should share one refresh between concurrent requests after expiry', async () => {
      tickers[1] = { cik_str: 7, ticker: 'OTHER' };
      await fetchQuarters();
      jest.setSystemTime(Date.now() + TTL_MS + 1);

      await Promise.all([fetchQuarters('TEST'), fetchQuarters('OTHER')]);

      expect(tickerCalls()).toBe(2);
    });
  });

  describe('stock splits', () => {
    const epsByLabel = async () =>
      Object.fromEntries(
        (await fetchQuarters()).map((q) => [q.label, q.eps] as const),
      );

    it('should express quarters before a split on the post-split share basis', async () => {
      mockSec(epsFacts(nvidiaAcrossTenForOneSplit));

      const eps = await epsByLabel();

      expect(eps['Q4 2024']).toBeCloseTo(0.488, 3);
      expect(eps['Q1 2024']).toBeCloseTo(0.082, 3);
      expect(eps['Q4 2025']).toBeCloseTo(0.89, 3);
    });

    it('should not let an earlier unrelated restatement pull the split boundary forward', async () => {
      mockSec(
        epsFacts([
          ...nvidiaAcrossTenForOneSplit,
          ['2022-10-31', '2023-01-29', 0.4, '2023-02-24', 2023, 'Q4'],
          ['2022-10-31', '2023-01-29', 0.2, '2024-02-21', 2024, 'FY'],
        ]),
      );

      const eps = await epsByLabel();

      expect(eps['Q1 2024']).toBeCloseTo(0.082, 3);
      expect(eps['Q4 2024']).toBeCloseTo(0.488, 3);
    });

    it('should still detect a split when a stray single-period restatement wins the vote first', async () => {
      mockSec(
        epsFacts([
          ['2022-07-01', '2022-09-30', 0.4, '2022-11-01', 2022, 'Q3'],
          ['2023-01-01', '2023-03-31', 1, '2023-05-01', 2023, 'Q1'],
          ['2023-04-01', '2023-06-30', 2.5, '2023-08-28', 2023, 'Q2'],
          ['2022-07-01', '2022-09-30', 0.2, '2023-10-01', 2023, 'Q3'],
          ['2023-07-01', '2023-09-30', 3.7, '2023-11-21', 2023, 'Q3'],
          ['2024-04-01', '2024-06-30', 0.3, '2024-08-28', 2024, 'Q2'],
          ['2023-04-01', '2023-06-30', 0.25, '2024-08-28', 2024, 'Q2'],
          ['2024-07-01', '2024-09-30', 0.4, '2024-11-20', 2024, 'Q3'],
          ['2023-07-01', '2023-09-30', 0.37, '2024-11-20', 2024, 'Q3'],
        ]),
      );

      const eps = await epsByLabel();

      expect(eps['Q1 2023']).toBeCloseTo(0.1, 6);
    });

    it('should compute year-over-year growth against split-adjusted quarters', async () => {
      mockSec(epsFacts(nvidiaAcrossTenForOneSplit));
      const computeReport = new ComputeFinancialReportUseCase(service);

      const { report } = await computeReport.execute({
        symbol: Symbol.of('TEST'),
      });

      const growth = (label: string) =>
        report.quarterlyGrowths.find((q) => `${q.quarter} ${q.year}` === label)
          ?.epsGrowthPercent;
      expect(growth('Q1 2025')).toBeCloseTo(((0.6 - 0.082) / 0.082) * 100, 1);
      expect(growth('Q4 2025')).toBeCloseTo(((0.89 - 0.488) / 0.488) * 100, 1);
    });

    it('should divide a quarter filed before two splits by both factors exactly once', async () => {
      mockSec(
        epsFacts([
          ['2020-01-01', '2020-03-31', 8, '2020-05-01', 2020, 'Q1'],
          ['2020-04-01', '2020-06-30', 4, '2020-08-01', 2020, 'Q2'],
          ['2020-07-01', '2020-09-30', 6, '2020-11-01', 2020, 'Q3'],
          ['2021-04-01', '2021-06-30', 2, '2021-08-20', 2021, 'Q2'],
          ['2020-04-01', '2020-06-30', 1, '2021-08-20', 2021, 'Q2'],
          ['2021-07-01', '2021-09-30', 2.4, '2021-11-01', 2021, 'Q3'],
          ['2020-07-01', '2020-09-30', 1.5, '2021-11-01', 2021, 'Q3'],
          ['2023-04-01', '2023-06-30', 5, '2023-08-01', 2023, 'Q2'],
          ['2023-07-01', '2023-09-30', 6, '2023-11-01', 2023, 'Q3'],
          ['2024-04-01', '2024-06-30', 0.7, '2024-08-28', 2024, 'Q2'],
          ['2023-04-01', '2023-06-30', 0.5, '2024-08-28', 2024, 'Q2'],
          ['2024-07-01', '2024-09-30', 0.8, '2024-11-01', 2024, 'Q3'],
          ['2023-07-01', '2023-09-30', 0.6, '2024-11-01', 2024, 'Q3'],
        ]),
      );

      const eps = await epsByLabel();

      expect(eps['Q1 2020']).toBeCloseTo(0.2, 6);
      expect(eps['Q2 2020']).toBeCloseTo(0.1, 6);
      expect(eps['Q3 2020']).toBeCloseTo(0.15, 6);
      expect(eps['Q2 2021']).toBeCloseTo(0.2, 6);
      expect(eps['Q2 2023']).toBeCloseTo(0.5, 6);
      expect(eps['Q2 2024']).toBeCloseTo(0.7, 6);
    });

    it('should keep one split when rounded cents make some restatements read 49× instead of 50×', async () => {
      mockSec(
        epsFacts([
          ['2023-01-01', '2023-03-31', 10, '2023-04-25', 2023, 'Q1'],
          ['2023-04-01', '2023-06-30', 4.9, '2023-07-25', 2023, 'Q2'],
          ['2023-01-01', '2023-06-30', 15, '2023-07-25', 2023, 'Q2'],
          ['2023-07-01', '2023-09-30', 4.9, '2023-10-25', 2023, 'Q3'],
          ['2023-01-01', '2023-09-30', 20, '2023-10-25', 2023, 'Q3'],
          ['2023-01-01', '2023-12-31', 25, '2024-02-05', 2023, 'FY'],
          ['2024-04-01', '2024-06-30', 0.12, '2024-07-25', 2024, 'Q2'],
          ['2023-04-01', '2023-06-30', 0.1, '2024-07-25', 2024, 'Q2'],
          ['2023-01-01', '2023-06-30', 0.3, '2024-07-25', 2024, 'Q2'],
          ['2024-07-01', '2024-09-30', 0.13, '2024-10-25', 2024, 'Q3'],
          ['2023-07-01', '2023-09-30', 0.1, '2024-10-25', 2024, 'Q3'],
          ['2023-01-01', '2023-09-30', 0.4, '2024-10-25', 2024, 'Q3'],
          ['2024-01-01', '2024-12-31', 0.6, '2025-02-05', 2024, 'FY'],
          ['2023-01-01', '2023-12-31', 0.5, '2025-02-05', 2024, 'FY'],
        ]),
      );

      const eps = await epsByLabel();

      expect(eps['Q1 2023']).toBeCloseTo(0.2, 6);
      expect(eps['Q2 2024']).toBe(0.12);
    });

    it('should scale quarters up across a reverse split', async () => {
      mockSec(
        epsFacts([
          ['2024-01-01', '2024-03-31', 0.3, '2024-05-01', 2024, 'Q1'],
          ['2024-04-01', '2024-06-30', 0.2, '2024-08-01', 2024, 'Q2'],
          ['2024-07-01', '2024-09-30', 0.4, '2024-11-01', 2024, 'Q3'],
          ['2025-04-01', '2025-06-30', 1.1, '2025-08-01', 2025, 'Q2'],
          ['2024-04-01', '2024-06-30', 1, '2025-08-01', 2025, 'Q2'],
          ['2025-07-01', '2025-09-30', 2.2, '2025-11-01', 2025, 'Q3'],
          ['2024-07-01', '2024-09-30', 2, '2025-11-01', 2025, 'Q3'],
        ]),
      );

      const eps = await epsByLabel();

      expect(eps['Q1 2024']).toBeCloseTo(1.5, 6);
      expect(eps['Q2 2024']).toBe(1);
    });

    const original: EpsRow = [
      '2024-01-01',
      '2024-03-31',
      1,
      '2024-05-01',
      2024,
      'Q1',
    ];
    const restatement = (from: number, to: number): EpsRow[] => [
      ['2024-04-01', '2024-06-30', from, '2024-08-01', 2024, 'Q2'],
      ['2025-04-01', '2025-06-30', 0.05, '2025-08-01', 2025, 'Q2'],
      ['2024-04-01', '2024-06-30', to, '2025-08-01', 2025, 'Q2'],
    ];
    const secondTinyRestatement: EpsRow[] = [
      ['2024-07-01', '2024-09-30', 0.02, '2024-11-01', 2024, 'Q3'],
      ['2025-07-01', '2025-09-30', 0.05, '2025-11-01', 2025, 'Q3'],
      ['2024-07-01', '2024-09-30', 0.04, '2025-11-01', 2025, 'Q3'],
    ];

    it.each<[string, EpsRow[], EpsRow[]]>([
      ['one diluted 0.01 → 0.02 restatement', restatement(0.01, 0.02), []],
      [
        'basic and diluted restating the same quarter 0.01 → 0.02',
        restatement(0.01, 0.02),
        restatement(0.01, 0.02),
      ],
      [
        'basic and diluted restating the same quarter 0.50 → 0.25',
        restatement(0.5, 0.25),
        restatement(0.5, 0.25),
      ],
      [
        'two filings on the same day disagreeing by 10×',
        [
          ['2024-04-01', '2024-06-30', 5, '2024-08-01', 2024, 'Q2'],
          ['2024-04-01', '2024-06-30', 0.5, '2024-08-01', 2024, 'Q2'],
          ['2024-07-01', '2024-09-30', 6, '2024-11-01', 2024, 'Q3'],
          ['2024-07-01', '2024-09-30', 0.6, '2024-11-01', 2024, 'Q3'],
        ],
        [],
      ],
      [
        'two quarters restated by integer ratios below $0.10',
        [...restatement(0.01, 0.02), ...secondTinyRestatement],
        [],
      ],
    ])('should not treat %s as a split', async (_, diluted, basic) => {
      mockSec(epsFacts([original, ...diluted], [original, ...basic]));

      const eps = await epsByLabel();

      expect(eps['Q1 2024']).toBe(1);
    });

    it('should not pair basic with diluted EPS when detecting splits', async () => {
      mockSec(
        epsFacts(
          [
            original,
            ['2025-04-01', '2025-06-30', 0.5, '2025-08-01', 2025, 'Q2'],
            ['2024-04-01', '2024-06-30', 0.5, '2025-08-01', 2025, 'Q2'],
            ['2025-07-01', '2025-09-30', 0.6, '2025-11-01', 2025, 'Q3'],
            ['2024-07-01', '2024-09-30', 0.6, '2025-11-01', 2025, 'Q3'],
          ],
          [
            ['2024-04-01', '2024-06-30', 1, '2024-08-01', 2024, 'Q2'],
            ['2024-07-01', '2024-09-30', 1.2, '2024-11-01', 2024, 'Q3'],
          ],
        ),
      );

      const eps = await epsByLabel();

      expect(eps['Q1 2024']).toBe(1);
    });
  });

  it('should throw when SEC responds with an error', async () => {
    mockSec(undefined, 503);

    await expect(fetchQuarters()).rejects.toThrow('HTTP 503');
  });
});
