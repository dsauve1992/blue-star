import { useMemo } from "react";
import {
  leaderTickerFullName,
  type MomentumLeader,
} from "../api/momentum-leaders.client";
import type {
  QuadrantType,
  SectorStatus,
} from "src/sector-rotation/api/sector-rotation.client";
import { getIndustryGroupQuadrant } from "src/sector-rotation/utils/industry-group-utils";

export type LeaderGroupBy = "none" | "industryGroup" | "theme";

export const LEADER_GROUP_BY_OPTIONS: {
  value: LeaderGroupBy;
  label: string;
}[] = [
  { value: "none", label: "No grouping" },
  { value: "industryGroup", label: "Industry group" },
  { value: "theme", label: "Theme" },
];

const UNGROUPED_INDUSTRY = "No industry group";
const UNGROUPED_THEME = "No theme";

export interface LeaderGroup {
  key: string;
  label: string | null;
  quadrant: QuadrantType | null;
  leaders: MomentumLeader[];
}

function groupKeysOf(leader: MomentumLeader, groupBy: LeaderGroupBy): string[] {
  switch (groupBy) {
    case "none":
      return ["all"];
    case "industryGroup":
      return [leader.industryGroup ?? UNGROUPED_INDUSTRY];
    case "theme":
      return leader.themes.length > 0 ? leader.themes : [UNGROUPED_THEME];
  }
}

const QUADRANT_RANK: Record<QuadrantType, number> = {
  Leading: 3,
  Improving: 2,
  Weakening: 1,
  Lagging: 0,
};

function quadrantRank(group: LeaderGroup): number {
  return group.quadrant ? QUADRANT_RANK[group.quadrant] : -1;
}

function compareGroups(a: LeaderGroup, b: LeaderGroup): number {
  const aUngrouped = a.key === UNGROUPED_INDUSTRY || a.key === UNGROUPED_THEME;
  const bUngrouped = b.key === UNGROUPED_INDUSTRY || b.key === UNGROUPED_THEME;
  if (aUngrouped !== bUngrouped) return aUngrouped ? 1 : -1;
  return (
    quadrantRank(b) - quadrantRank(a) ||
    b.leaders.length - a.leaders.length ||
    (a.label ?? "").localeCompare(b.label ?? "")
  );
}

export function useLeaderGroups(
  sortedLeaders: MomentumLeader[],
  groupBy: LeaderGroupBy,
  industryGroupStatuses: SectorStatus[],
) {
  const groups = useMemo(() => {
    const byKey = new Map<string, MomentumLeader[]>();
    for (const leader of sortedLeaders) {
      for (const key of groupKeysOf(leader, groupBy)) {
        byKey.set(key, [...(byKey.get(key) ?? []), leader]);
      }
    }
    const result: LeaderGroup[] = [...byKey].map(([key, leaders]) => ({
      key,
      label: groupBy === "none" ? null : key,
      quadrant:
        groupBy === "industryGroup"
          ? getIndustryGroupQuadrant(
              leaders[0].industryGroup,
              industryGroupStatuses,
            )
          : null,
      leaders,
    }));
    return result.sort(compareGroups);
  }, [sortedLeaders, groupBy, industryGroupStatuses]);

  const orderedLeaders = useMemo(() => {
    const seen = new Set<string>();
    return groups
      .flatMap((g) => g.leaders)
      .filter((leader) => {
        const ticker = leaderTickerFullName(leader);
        if (seen.has(ticker)) return false;
        seen.add(ticker);
        return true;
      });
  }, [groups]);

  return { groups, orderedLeaders };
}
