import { useKindeAuth } from '@kinde-oss/kinde-auth-react';
import { useMarketHealth } from '../hooks/use-market-health';
import type { MarketHealthStatus } from '../api/market-health.types';
import { isMarketHealthStale } from '../utils/market-health-staleness';

const barClasses =
  'sticky top-0 z-50 flex h-[var(--app-top-offset)] items-center gap-1.5 whitespace-nowrap px-3 text-xs font-medium';

const statusColorMap: Record<MarketHealthStatus, string> = {
  GOOD: 'bg-green-700 text-white',
  WARNING: 'bg-amber-500 text-slate-900',
  BAD: 'bg-red-700 text-white',
};

const statusVerdictMap: Record<MarketHealthStatus, string> = {
  GOOD: 'Good',
  WARNING: 'Warning',
  BAD: 'Bad',
};

const statusLabelMap: Record<MarketHealthStatus, string> = {
  GOOD: 'favorable',
  WARNING: 'mixed, caution',
  BAD: 'avoid new positions',
};

function MarketHealthBarPlaceholder() {
  return (
    <div className="sticky top-0 z-50 h-[var(--app-top-offset)] bg-slate-200 dark:bg-slate-700 animate-pulse" />
  );
}

function AuthenticatedMarketHealthBar() {
  const { data, isLoading, dataUpdatedAt, errorUpdatedAt } = useMarketHealth();

  if (isLoading) {
    return <MarketHealthBarPlaceholder />;
  }

  if (!data) {
    return (
      <div role="status" className={`${barClasses} bg-slate-600 text-white`}>
        SPY trend unavailable
      </div>
    );
  }

  const computedAt = new Date(data.computedAt);
  const stale = isMarketHealthStale(
    computedAt,
    new Date(Math.max(dataUpdatedAt, errorUpdatedAt)),
  );
  const asOf = computedAt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const verdict = `SPY trend: ${statusVerdictMap[data.status]}`;
  const description = stale ? 'stale' : statusLabelMap[data.status];
  const colorClass = stale
    ? 'bg-slate-600 text-white'
    : statusColorMap[data.status];

  return (
    <div
      role="status"
      className={`${barClasses} ${colorClass} transition-colors duration-300`}
      aria-label={`${verdict} · ${description} · as of ${asOf}`}
    >
      <span className="shrink-0">{verdict}</span>
      <span className="min-w-0 truncate">· {description}</span>
      <span className="shrink-0">· as of {asOf}</span>
    </div>
  );
}

export function MarketHealthBar() {
  const { isAuthenticated, isLoading } = useKindeAuth();

  if (isLoading) {
    return <MarketHealthBarPlaceholder />;
  }

  return isAuthenticated ? <AuthenticatedMarketHealthBar /> : null;
}
