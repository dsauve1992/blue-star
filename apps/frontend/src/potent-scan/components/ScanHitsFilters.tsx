import type { Tier } from "../api/potent-scan.client";

export type TierFilter = "all" | Tier;
export type ClusterFilter = "all" | "in" | "out";

export interface ScanHitsFilterValues {
  tier: TierFilter;
  industryGroup: string;
  cluster: ClusterFilter;
}

export const ALL_INDUSTRY_GROUPS = "all";
export const UNCLASSIFIED_INDUSTRY_GROUP = "__unclassified__";

const TIER_OPTIONS: { value: TierFilter; label: string }[] = [
  { value: "all", label: "All tiers" },
  { value: "Lead", label: "Lead" },
  { value: "Mediocre", label: "Mediocre" },
  { value: "Lag", label: "Lag" },
];

const CLUSTER_OPTIONS: { value: ClusterFilter; label: string }[] = [
  { value: "all", label: "Any" },
  { value: "in", label: "In a cluster" },
  { value: "out", label: "Not in a cluster" },
];

const SELECT_CLASS =
  "h-9 min-w-0 flex-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-50 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-500 sm:flex-none";

const LABEL_CLASS =
  "flex w-full items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 sm:w-auto";

interface ScanHitsFiltersProps {
  values: ScanHitsFilterValues;
  industryGroups: string[];
  hasUnclassified: boolean;
  onChange: (values: ScanHitsFilterValues) => void;
}

export function ScanHitsFilters({
  values,
  industryGroups,
  hasUnclassified,
  onChange,
}: ScanHitsFiltersProps) {
  return (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-3 sm:w-auto">
      <label className={LABEL_CLASS}>
        Tier
        <select
          value={values.tier}
          onChange={(e) =>
            onChange({ ...values, tier: e.target.value as TierFilter })
          }
          className={SELECT_CLASS}
        >
          {TIER_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Industry group
        <select
          value={values.industryGroup}
          onChange={(e) =>
            onChange({ ...values, industryGroup: e.target.value })
          }
          className={SELECT_CLASS}
        >
          <option value={ALL_INDUSTRY_GROUPS}>All groups</option>
          {industryGroups.map((industryGroup) => (
            <option key={industryGroup} value={industryGroup}>
              {industryGroup}
            </option>
          ))}
          {hasUnclassified && (
            <option value={UNCLASSIFIED_INDUSTRY_GROUP}>Unclassified</option>
          )}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Cluster
        <select
          value={values.cluster}
          onChange={(e) =>
            onChange({ ...values, cluster: e.target.value as ClusterFilter })
          }
          className={SELECT_CLASS}
        >
          {CLUSTER_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
