import { BreadthDate } from './breadth-date';

describe('BreadthDate', () => {
  it('keys a UTC-midnight bar by its own date', () => {
    expect(
      BreadthDate.ofBarDate(new Date('2026-12-04T00:00:00Z')).toISOString(),
    ).toBe('2026-12-04');
  });
});
