import {
  getMarketDateKey,
  getMarketWeekStartKey,
  lastClosedSessionDate,
  lastClosedWeekEndDate,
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

  it.each([
    ['Tuesday 15:59', '2026-12-01T15:59:00-05:00', '2026-11-30'],
    ['Tuesday 16:00', '2026-12-01T16:00:00-05:00', '2026-12-01'],
    [
      'a winter Tuesday evening already next day in UTC',
      '2026-12-01T19:30:00-05:00',
      '2026-12-01',
    ],
    ['Saturday noon', '2026-11-28T12:00:00-05:00', '2026-11-27'],
    ['Monday 10:00', '2026-11-30T10:00:00-05:00', '2026-11-27'],
    ['a midnight-UTC Wednesday', '2025-01-15T00:00:00.000Z', '2025-01-14'],
  ])('should resolve the last closed session on %s', (_, instant, expected) => {
    expect(lastClosedSessionDate(new Date(instant))).toBe(expected);
  });

  it.each([
    ['Monday morning', '2026-11-30T09:00:00-05:00', '2026-11-30'],
    ['Thursday evening', '2026-12-03T21:00:00-05:00', '2026-11-30'],
    [
      'Friday evening already Saturday in UTC',
      '2026-12-04T19:30:00-05:00',
      '2026-11-30',
    ],
    ['Saturday noon', '2026-12-05T12:00:00-05:00', '2026-11-30'],
    [
      'Sunday evening already Monday in UTC',
      '2026-12-06T20:00:00-05:00',
      '2026-11-30',
    ],
    [
      'Monday 00:30 after a Sunday-night UTC rollover',
      '2026-12-07T00:30:00-05:00',
      '2026-12-07',
    ],
    ['the fall-back Sunday', '2026-11-01T12:00:00-04:00', '2026-10-26'],
    ['the Monday after fall-back', '2026-11-02T09:00:00-05:00', '2026-11-02'],
    [
      'the spring-forward Sunday evening',
      '2026-03-08T21:00:00-04:00',
      '2026-03-02',
    ],
  ])('should resolve the market week start on %s', (_, instant, expected) => {
    expect(getMarketWeekStartKey(new Date(instant))).toBe(expected);
  });

  it.each([
    ['Thursday 20:00 ET', '2026-12-03T20:00:00-05:00', '2026-11-27'],
    ['Friday 11:00 ET', '2026-12-04T11:00:00-05:00', '2026-11-27'],
    ['Friday 16:30 ET', '2026-12-04T16:30:00-05:00', '2026-12-04'],
    ['Saturday noon', '2026-12-05T12:00:00-05:00', '2026-12-04'],
    [
      'an EST Friday 11:00 before the close',
      '2026-01-09T11:00:00-05:00',
      '2026-01-02',
    ],
    [
      'an EST Friday 16:30 after the close',
      '2026-01-09T16:30:00-05:00',
      '2026-01-09',
    ],
    [
      'an EDT Friday 11:00 before the close',
      '2026-07-10T11:00:00-04:00',
      '2026-07-03',
    ],
    [
      'an EDT Friday 16:30 after the close',
      '2026-07-10T16:30:00-04:00',
      '2026-07-10',
    ],
  ])(
    'should resolve the last closed week end on %s',
    (_, instant, expected) => {
      expect(lastClosedWeekEndDate(new Date(instant))).toBe(expected);
    },
  );
});
