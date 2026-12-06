import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { ChevronRight, RefreshCw } from "lucide-react";
import { LoadingSpinner } from "src/global/design-system";
import { Alert, AlertDescription, Button } from "src/global/design-system";
import type {
  AnnualGrowthApiDto,
  FinancialReportApiDto,
  QuarterlyGrowthApiDto,
} from "src/fundamental/api/fundamental.client";

interface FinancialReportChartFooterProps {
  report: FinancialReportApiDto | null;
  isLoading: boolean;
  error: Error | null;
  onRetry?: () => void;
}

function formatNumber(num: number | null): string {
  if (num === null) return "—";
  if (num >= 1e9) return `$${(num / 1e9).toFixed(2)}B`;
  if (num >= 1e6) return `$${(num / 1e6).toFixed(2)}M`;
  if (num >= 1e3) return `$${(num / 1e3).toFixed(2)}K`;
  return `$${num.toFixed(2)}`;
}

function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10 || 0;
}

function formatPercent(value: number | null): string {
  if (value === null) return "N/A";
  const rounded = roundToTenth(value);
  const sign = rounded >= 0 ? "+" : "";
  return `${sign}${rounded}%`;
}

function getGrowthColor(value: number | null): string {
  if (value === null) return "text-slate-400";
  const rounded = roundToTenth(value);
  if (rounded > 0) return "text-green-400";
  if (rounded < 0) return "text-red-400";
  return "text-slate-400";
}

const ANNUAL_EPS_GROWTH_TARGET_PERCENT = 25;
const RETURN_ON_EQUITY_TARGET_PERCENT = 17;

function getThresholdColor(value: number | null, target: number): string {
  if (value === null) return "text-slate-400";
  if (value >= target) return "text-green-400";
  if (value < 0) return "text-red-400";
  return "text-amber-400";
}

function formatEps(eps: number): string {
  return `${eps < 0 ? "-" : ""}$${Math.abs(eps).toFixed(2)}`;
}

function getEpsCellStyle(
  eps: number,
  growth: number | null,
  defaultGrowthClassName: string,
): Pick<GrowthCell, "growthClassName" | "growthTitle" | "valueClassName"> {
  if (eps >= 0) return { growthClassName: defaultGrowthClassName };
  if (growth !== null && growth > 0) {
    return {
      growthClassName: "text-slate-400",
      growthTitle: `Still a loss: ${formatEps(eps)}`,
      valueClassName: "text-red-400",
    };
  }
  return {
    growthClassName: defaultGrowthClassName,
    valueClassName: "text-red-400",
  };
}

function formatRatio(value: number | null): string {
  if (value === null) return "N/A";
  return `${roundToTenth(value)}%`;
}

function formatQuarterLabel(quarter: string, year: string): string {
  const shortYear = year.length >= 2 ? year.slice(-2) : year;
  return `${quarter} '${shortYear}`;
}

function getZeroBaseStyle(
  quarters: QuarterlyGrowthApiDto[],
  quarter: QuarterlyGrowthApiDto,
  metric: "eps" | "revenue",
  growth: number | null,
): Pick<GrowthCell, "growthClassName" | "growthLabel" | "growthTitle"> | null {
  if (growth === null || growth === 0) return null;
  const yearAgo = String(Number(quarter.year) - 1);
  const base = quarters.find(
    (q) => q.quarter === quarter.quarter && q.year === yearAgo,
  );
  if (!base || base[metric] !== 0) return null;
  return {
    growthClassName: "text-slate-400",
    growthLabel: "n/m",
    growthTitle: `No year-ago base: ${formatNumber(0)} in ${formatQuarterLabel(base.quarter, base.year)}`,
  };
}

const SCROLL_FADE_WIDTH_PX = 32;

function HorizontalScrollFade({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ start: false, end: false });

  const update = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    const maxScroll = element.scrollWidth - element.clientWidth;
    const start = element.scrollLeft > 1;
    const end = element.scrollLeft < maxScroll - 1;
    setFade((previous) =>
      previous.start === start && previous.end === end
        ? previous
        : { start, end },
    );
  }, []);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    Array.from(element.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [update]);

  const maskImage = `linear-gradient(to right, transparent, #000 ${fade.start ? SCROLL_FADE_WIDTH_PX : 0}px, #000 calc(100% - ${fade.end ? SCROLL_FADE_WIDTH_PX : 0}px), transparent)`;
  const style: CSSProperties = {
    maskImage,
    WebkitMaskImage: maskImage,
  };

  return (
    <div
      ref={ref}
      onScroll={update}
      style={style}
      className="flex-shrink-0 border-t border-slate-700/50 pt-3 mt-3 flex flex-wrap items-start gap-x-10 gap-y-3 overflow-x-auto"
    >
      {children}
    </div>
  );
}

export function FinancialReportChartFooter({
  report,
  isLoading,
  error,
  onRetry,
}: FinancialReportChartFooterProps) {
  if (isLoading) {
    return (
      <div className="flex-shrink-0 flex items-center justify-center gap-2 py-4 border-t border-slate-700/50">
        <LoadingSpinner />
        <span className="text-xs text-slate-400">
          Loading financial data...
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-shrink-0 border-t border-slate-700/50 p-4">
        <Alert variant="danger">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <span>Failed to load financial report.</span>
            {onRetry && (
              <Button variant="outline" size="sm" onClick={onRetry}>
                <RefreshCw className="w-4 h-4 mr-2" />
                Retry
              </Button>
            )}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!report) {
    return null;
  }

  return (
    <HorizontalScrollFade>
      {report.quarterlyGrowths.length ? (
        <QuarterlyGrowthTable quarters={report.quarterlyGrowths} />
      ) : (
        <p className="text-xs text-slate-400 py-1">
          No quarterly filings on SEC EDGAR (e.g. foreign issuers filing 20-F)
        </p>
      )}
      {report.annualGrowths.length > 0 && (
        <AnnualGrowthTable years={report.annualGrowths} />
      )}
    </HorizontalScrollFade>
  );
}

const COLLAPSED_QUARTER_COUNT = 4;

function QuarterlyGrowthTable({
  quarters,
}: {
  quarters: QuarterlyGrowthApiDto[];
}) {
  const [showAll, setShowAll] = useState(false);
  const hiddenCount = quarters.length - COLLAPSED_QUARTER_COUNT;
  const visible = showAll
    ? quarters
    : quarters.slice(0, COLLAPSED_QUARTER_COUNT);

  return (
    <GrowthTable
      caption="Quarterly · YoY"
      columns={visible.map((q) => ({
        key: `${q.quarter}-${q.year}`,
        label: formatQuarterLabel(q.quarter, q.year),
      }))}
      rows={[
        {
          label: "EPS",
          cells: visible.map((q) => ({
            growth: q.epsGrowthPercent,
            ...getEpsCellStyle(
              q.eps,
              q.epsGrowthPercent,
              getGrowthColor(q.epsGrowthPercent),
            ),
            ...getZeroBaseStyle(quarters, q, "eps", q.epsGrowthPercent),
            value: formatEps(q.eps),
          })),
        },
        {
          label: "Revenue",
          cells: visible.map((q) => ({
            growth: q.revenueGrowthPercent,
            growthClassName: getGrowthColor(q.revenueGrowthPercent),
            ...getZeroBaseStyle(quarters, q, "revenue", q.revenueGrowthPercent),
            value: formatNumber(q.revenue),
          })),
        },
      ]}
      headerAction={
        hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAll(!showAll)}
            aria-expanded={showAll}
            aria-label={
              showAll
                ? `Show latest ${COLLAPSED_QUARTER_COUNT} quarters`
                : `Show all ${quarters.length} quarters`
            }
            className="inline-flex items-center gap-0.5 rounded px-1.5 -my-0.5 text-[10px] font-semibold text-slate-400 hover:text-slate-200 hover:bg-slate-700/50 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-400"
          >
            {showAll ? "Less" : `+${hiddenCount} older`}
            <ChevronRight
              className={`w-3 h-3 transition-transform duration-200 ease-out ${showAll ? "rotate-180" : ""}`}
            />
          </button>
        )
      }
    />
  );
}

function AnnualGrowthTable({ years }: { years: AnnualGrowthApiDto[] }) {
  return (
    <GrowthTable
      caption="Annual"
      columns={years.map((y) => ({
        key: y.year,
        label: `FY '${y.year.slice(-2)}`,
      }))}
      rows={[
        {
          label: "EPS",
          cells: years.map((y) => ({
            growth: y.epsGrowthPercent,
            ...getEpsCellStyle(
              y.eps,
              y.epsGrowthPercent,
              getThresholdColor(
                y.epsGrowthPercent,
                ANNUAL_EPS_GROWTH_TARGET_PERCENT,
              ),
            ),
            value: formatEps(y.eps),
          })),
        },
        {
          label: "ROE",
          cells: years.map((y) => ({
            growth: y.returnOnEquityPercent,
            growthClassName: getThresholdColor(
              y.returnOnEquityPercent,
              RETURN_ON_EQUITY_TARGET_PERCENT,
            ),
            unsigned: true,
          })),
        },
      ]}
    />
  );
}

interface GrowthCell {
  growth: number | null;
  growthClassName: string;
  growthTitle?: string;
  growthLabel?: string;
  value?: string;
  valueClassName?: string;
  unsigned?: boolean;
}

function GrowthTable({
  caption,
  columns,
  rows,
  headerAction,
}: {
  caption: string;
  columns: { key: string; label: string }[];
  rows: { label: string; cells: GrowthCell[] }[];
  headerAction?: ReactNode;
}) {
  return (
    <div
      className="min-w-min md:min-w-max"
      style={{ flexGrow: columns.length + 1, flexBasis: 0 }}
    >
      <table className="w-full text-xs tabular-nums">
        <thead>
          <tr className="border-b border-slate-700">
            <th className="pr-3 py-1 text-left text-[10px] font-semibold text-slate-500 uppercase tracking-wider whitespace-normal md:whitespace-nowrap">
              {caption}
              {headerAction && (
                <div className="mt-1 normal-case tracking-normal">
                  {headerAction}
                </div>
              )}
            </th>
            {columns.map((column) => (
              <th
                key={column.key}
                className="px-1 md:px-2 py-1 text-right text-[10px] font-semibold text-slate-400 uppercase whitespace-nowrap"
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-700/70">
          {rows.map((row) => (
            <tr key={row.label} className="hover:bg-slate-700/20">
              <th
                scope="row"
                className="pr-3 py-1 text-left font-medium text-slate-400 whitespace-nowrap"
              >
                {row.label}
              </th>
              {row.cells.map((cell, index) => (
                <td
                  key={columns[index].key}
                  className="px-1 md:px-2 py-1 text-right whitespace-nowrap"
                >
                  <span
                    title={cell.growthTitle}
                    className={`font-semibold ${cell.growthClassName}`}
                  >
                    {cell.growthLabel ??
                      (cell.unsigned
                        ? formatRatio(cell.growth)
                        : formatPercent(cell.growth))}
                  </span>
                  {cell.value && (
                    <span
                      className={`block md:inline ml-0 md:ml-1.5 text-[10px] ${cell.valueClassName ?? "text-slate-500"}`}
                    >
                      {cell.value}
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
