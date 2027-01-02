import type { ClusterMemberDetail } from "../api/potent-scan.client";

export const memberId = (member: ClusterMemberDetail) =>
  `${member.ticker}:${member.joinedAt}`;

export const formatPercent = (value: number | null) =>
  value === null ? "—" : `${value.toFixed(1)}%`;

export function returnClass(value: number | null) {
  if (value === null || value === 0) return "";
  return value > 0
    ? "text-success-700 dark:text-success-400"
    : "text-danger-700 dark:text-danger-400";
}

export function tierDates(members: ClusterMemberDetail[]): string[] {
  const dates = new Set(
    members.flatMap((member) => member.tiers.map((point) => point.date)),
  );
  return [...dates].sort();
}
