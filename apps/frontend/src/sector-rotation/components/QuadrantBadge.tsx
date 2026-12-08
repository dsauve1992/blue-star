import type { QuadrantType } from "../api/sector-rotation.client";
import { getQuadrantColor } from "../utils/sector-utils";

interface QuadrantBadgeProps {
  quadrant: QuadrantType | null;
}

export function QuadrantBadge({ quadrant }: QuadrantBadgeProps) {
  if (!quadrant) return null;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap border ${getQuadrantColor(quadrant)}`}
    >
      {quadrant}
    </span>
  );
}
