export const MARKET_TIME_ZONE = "America/Toronto";

export function marketDateKey(instant: Date): string {
  return instant.toLocaleDateString("en-CA", { timeZone: MARKET_TIME_ZONE });
}
