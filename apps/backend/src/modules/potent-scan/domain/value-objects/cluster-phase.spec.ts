import { clusterPhaseOf } from './cluster-phase';
import { DailyTierCounts } from './member-tier';
import { SessionDate } from './session-date';

const series = (
  days: { lead: number; mediocre?: number; lag?: number }[],
): DailyTierCounts[] =>
  days.map((day, index) => ({
    date: SessionDate.of(`2026-11-${String(index + 2).padStart(2, '0')}`),
    lead: day.lead,
    mediocre: day.mediocre ?? 0,
    lag: day.lag ?? 0,
  }));

const leads = (counts: number[], members: number) =>
  series(counts.map((lead) => ({ lead, mediocre: members - lead })));

describe('clusterPhaseOf', () => {
  it('should have no phase before six sessions of history', () => {
    expect(clusterPhaseOf(leads([1, 2, 3, 4, 5], 6))).toBeNull();
  });

  it('should be broadening when more members lead than five sessions ago', () => {
    expect(clusterPhaseOf(leads([1, 1, 2, 2, 3, 4], 6))).toBe('broadening');
  });

  it('should be draining when fewer members lead than five sessions ago', () => {
    expect(clusterPhaseOf(leads([4, 4, 5, 5, 3, 2], 6))).toBe('draining');
  });

  it('should be saturated when most members still lead at the peak after a rise', () => {
    expect(clusterPhaseOf(leads([1, 2, 3, 3, 3, 3, 3, 3], 4))).toBe(
      'saturated',
    );
  });

  it('should be steady when the lead count is flat without having risen', () => {
    expect(clusterPhaseOf(leads([3, 3, 3, 3, 3, 3], 3))).toBe('steady');
  });

  it('should be steady when the lead count is flat at the peak but few members lead', () => {
    expect(clusterPhaseOf(leads([1, 2, 2, 2, 2, 2, 2, 2], 6))).toBe('steady');
  });

  it('should be steady when the lead count is flat below an earlier peak', () => {
    expect(clusterPhaseOf(leads([2, 4, 3, 3, 3, 3, 3, 3], 4))).toBe('steady');
  });
});
