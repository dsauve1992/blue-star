import {
  getMarketDateKey,
  minuteOfDay,
  REGULAR_SESSION_CLOSE,
  REGULAR_SESSION_OPEN,
} from './market-clock';

describe('market-clock', () => {
  it('should compute market date key in Toronto timezone', () => {
    const date = new Date('2025-02-15T03:00:00.000Z');
    expect(getMarketDateKey(date)).toBe('2025-02-14');
  });

  it('should keep a winter Friday evening on the Toronto calendar day', () => {
    const date = new Date('2026-11-06T19:30:00-05:00');
    expect(getMarketDateKey(date)).toBe('2026-11-06');
  });

  it('should open the regular session at 09:30 and close it at 16:00', () => {
    expect(REGULAR_SESSION_OPEN).toEqual({ hour: 9, minute: 30 });
    expect(REGULAR_SESSION_CLOSE).toEqual({ hour: 16, minute: 0 });
  });

  it('should convert a time to its minute of the day', () => {
    expect(minuteOfDay(REGULAR_SESSION_OPEN)).toBe(570);
    expect(minuteOfDay(REGULAR_SESSION_CLOSE)).toBe(960);
  });
});
