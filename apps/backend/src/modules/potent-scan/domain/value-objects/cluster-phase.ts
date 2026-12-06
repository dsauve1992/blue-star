import { DailyTierCounts } from './member-tier';

export type ClusterPhase = 'broadening' | 'saturated' | 'steady' | 'draining';

export const PHASE_LOOKBACK_SESSIONS = 5;
export const SATURATED_LEAD_SHARE = 0.75;

export function clusterPhaseOf(
  dailyCounts: DailyTierCounts[],
): ClusterPhase | null {
  if (dailyCounts.length <= PHASE_LOOKBACK_SESSIONS) return null;

  const leads = dailyCounts.map((counts) => counts.lead);
  const latest = dailyCounts[dailyCounts.length - 1];
  const leadNow = latest.lead;
  const leadBefore = leads[leads.length - 1 - PHASE_LOOKBACK_SESSIONS];
  const members = latest.lead + latest.mediocre + latest.lag;

  if (leadNow < leadBefore) return 'draining';
  if (leadNow > leadBefore) return 'broadening';
  const roseEarlier = Math.max(...leads) > Math.min(...leads);
  const atPeak = leadNow === Math.max(...leads);
  if (
    roseEarlier &&
    atPeak &&
    members > 0 &&
    leadNow / members >= SATURATED_LEAD_SHARE
  ) {
    return 'saturated';
  }
  return 'steady';
}
