import type {
  QuadrantType,
  SectorRotationDataPoint,
} from "../api/sector-rotation.client";

const QUADRANT_RANK: Record<QuadrantType, number> = {
  Leading: 0,
  Improving: 1,
  Weakening: 2,
  Lagging: 3,
};

const MISSING_RANK = Object.keys(QUADRANT_RANK).length;

export function lastPlottedDate(
  uniqueDates: string[],
  isInWindow: (date: string) => boolean,
): string | undefined {
  return (
    uniqueDates.filter(isInWindow).at(-1) ?? uniqueDates[uniqueDates.length - 1]
  );
}

export function orderSymbolsByQuadrant(
  dataPoints: SectorRotationDataPoint[],
  plottedDate: string | undefined,
): string[] {
  const quadrantBySymbol = new Map(
    dataPoints
      .filter((point) => point.date === plottedDate)
      .map((point) => [point.sectorSymbol, point.quadrant]),
  );
  const rank = (symbol: string) => {
    const quadrant = quadrantBySymbol.get(symbol);
    return quadrant === undefined ? MISSING_RANK : QUADRANT_RANK[quadrant];
  };
  return Array.from(new Set(dataPoints.map((p) => p.sectorSymbol)))
    .sort()
    .sort((a, b) => rank(a) - rank(b));
}
