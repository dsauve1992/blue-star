import { Card } from "src/global/design-system";
import type { ClusterDetail } from "../api/potent-scan.client";
import { formatMarketDate } from "src/global/utils/market-clock";
import { formatTimestampDate } from "../utils/format";
import { SourceLink } from "./SourceLink";

export function ClusterInfoCard({ cluster }: { cluster: ClusterDetail }) {
  return (
    <Card className="p-6">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_minmax(0,1fr)]">
        <dt className="text-slate-500 dark:text-slate-400">Catalyst</dt>
        <dd className="text-slate-900 dark:text-slate-100">
          {cluster.sharedCatalyst ?? "—"}
        </dd>
        <dt className="text-slate-500 dark:text-slate-400">Sources</dt>
        <dd className="text-slate-900 dark:text-slate-100">
          {cluster.sources.length === 0 ? (
            "—"
          ) : (
            <ul className="space-y-0.5">
              {cluster.sources.map((source) => (
                <li key={source}>
                  <SourceLink source={source} />
                </li>
              ))}
            </ul>
          )}
        </dd>
        <dt className="text-slate-500 dark:text-slate-400">Origin</dt>
        <dd className="text-slate-900 dark:text-slate-100">
          {cluster.origin === "manual"
            ? "Manual"
            : `AI proposal ${cluster.origin}`}{" "}
          · scan of {formatMarketDate(cluster.sourceScanDate)}
        </dd>
        <dt className="text-slate-500 dark:text-slate-400">Created</dt>
        <dd className="text-slate-900 dark:text-slate-100">
          {formatTimestampDate(cluster.createdAt)}
          {cluster.closedAt &&
            ` · closed ${formatTimestampDate(cluster.closedAt)}`}
        </dd>
      </dl>
    </Card>
  );
}
