import type { QuadrantType } from "../api/sector-rotation.client";
import {
  getIndustryGroupQuadrant,
  INDUSTRY_GROUP_UNIVERSE_ID,
} from "../utils/industry-group-utils";
import { useLatestSectorStatus } from "./use-latest-sector-status";

export function useIndustryGroupQuadrant(
  industryGroup: string | null | undefined,
): QuadrantType | null {
  const { data } = useLatestSectorStatus(INDUSTRY_GROUP_UNIVERSE_ID);
  if (!data?.sectors) return null;
  return getIndustryGroupQuadrant(industryGroup ?? null, data.sectors);
}
