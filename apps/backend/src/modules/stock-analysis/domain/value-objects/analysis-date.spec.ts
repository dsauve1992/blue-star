import { AnalysisDate } from './analysis-date';

describe('AnalysisDate', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it.each([
    ['Friday 19:30 EST', '2026-12-04T19:30:00-05:00', '2026-12-04'],
    ['Sunday 20:00 EST', '2026-12-06T20:00:00-05:00', '2026-12-06'],
    ['Friday 17:30 EST', '2026-12-04T17:30:00-05:00', '2026-12-04'],
    ['Wednesday 19:30 EDT', '2026-07-15T19:30:00-04:00', '2026-07-15'],
  ])('should file today under the market day on %s', (_, instant, expected) => {
    jest.setSystemTime(new Date(instant));
    expect(AnalysisDate.today().toISOString()).toBe(expected);
  });

  it.each([
    ['Thursday 21:00 EST', '2026-12-03T21:00:00-05:00', '2026-11-30'],
    ['Friday 17:30 EST', '2026-12-04T17:30:00-05:00', '2026-11-30'],
    ['Friday 19:30 EST', '2026-12-04T19:30:00-05:00', '2026-11-30'],
    ['Saturday noon EST', '2026-12-05T12:00:00-05:00', '2026-11-30'],
    ['Sunday 20:00 EST', '2026-12-06T20:00:00-05:00', '2026-11-30'],
    ['Wednesday 19:30 EDT', '2026-07-15T19:30:00-04:00', '2026-07-13'],
    ['the fall-back Sunday', '2026-11-01T12:00:00-04:00', '2026-10-26'],
    ['the spring-forward Sunday', '2026-03-08T21:00:00-04:00', '2026-03-02'],
  ])(
    'should file the weekly run under the market Monday on %s',
    (_, instant, expected) => {
      jest.setSystemTime(new Date(instant));
      expect(AnalysisDate.forWeekly().toISOString()).toBe(expected);
    },
  );

  it('should keep the calendar day of a local-midnight date through of()', () => {
    expect(AnalysisDate.of(new Date(2026, 11, 4)).toISOString()).toBe(
      '2026-12-04',
    );
  });
});
