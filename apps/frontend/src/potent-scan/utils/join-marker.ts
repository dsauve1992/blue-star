import type { SeriesMarker, Time } from "lightweight-charts";
import type { ChartCandleDto } from "src/market-data/api/chart-data.client";
import { marketDateKey } from "src/global/utils/market-clock";
import type { ClusterMemberDetail } from "../api/potent-scan.client";

export function joinMarkers(
  candles: ChartCandleDto[],
  member: ClusterMemberDetail,
): SeriesMarker<Time>[] {
  const joinDate =
    member.tiers[0]?.date ?? marketDateKey(new Date(member.joinedAt));
  const joinCandle = candles
    .filter((candle) => String(candle.time) <= joinDate)
    .at(-1);
  if (!joinCandle) return [];
  return [
    {
      time: joinCandle.time as Time,
      position: "belowBar",
      shape: "arrowUp",
      color: "#38bdf8",
    },
  ];
}
