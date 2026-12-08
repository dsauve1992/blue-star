import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useFinancialReport } from "../hooks/use-financial-report";
import { FinancialReportChartFooter } from "./FinancialReportChartFooter";

export function CollapsibleFinancials({ symbol }: { symbol: string | null }) {
  const { data, isLoading, error, refetch } = useFinancialReport(symbol);
  const [isOpen, setIsOpen] = useState(true);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-center gap-1.5 py-1 text-xs text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 transition-colors duration-150"
        aria-expanded={isOpen}
        aria-label={isOpen ? "Hide financial data" : "Show financial data"}
      >
        <span>{isOpen ? "Hide" : "Show"} Financials</span>
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-200 ease-out ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>
      <div
        className={`overflow-hidden transition-all duration-200 ease-out ${
          isOpen ? "max-h-[500px] opacity-100" : "max-h-0 opacity-0"
        }`}
      >
        <FinancialReportChartFooter
          report={data?.report ?? null}
          isLoading={isLoading}
          error={error}
          onRetry={() => refetch()}
        />
      </div>
    </>
  );
}
