import { milesToMeters } from './units';
import {
  formatGoalMiles,
  formatPaceDelta,
  formatRemainingLine,
  isLeapYear,
  yearClock,
  yearlyGoalsSummary,
} from './yearlyGoals';

describe('yearlyGoals', () => {
  it('handles leap years and calendar day bounds accurately', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
    expect(yearClock('2026-01-01')).toEqual({
      year: 2026,
      dayOfYear: 1,
      daysInYear: 365,
      elapsedFraction: 1 / 365,
      daysRemaining: 364,
    });
    expect(yearClock('2024-12-31')).toEqual({
      year: 2024,
      dayOfYear: 366,
      daysInYear: 366,
      elapsedFraction: 1,
      daysRemaining: 0,
    });
  });

  it('returns only configured goals and ignores duplicates, other years, and future dates', () => {
    const summary = yearlyGoalsSummary(
      { runM: milesToMeters(1000), cyclingM: null, swimM: milesToMeters(50) },
      [
        { date: '2025-12-31', type: 'run', distanceM: milesToMeters(100), duplicateOf: null },
        { date: '2026-03-10', type: 'run', distanceM: milesToMeters(300), duplicateOf: null },
        { date: '2026-03-10', type: 'run', distanceM: milesToMeters(300), duplicateOf: 2 },
        { date: '2026-06-01', type: 'run', distanceM: milesToMeters(300), duplicateOf: null },
        { date: '2026-08-01', type: 'run', distanceM: milesToMeters(50), duplicateOf: null }, // after today
        { date: '2026-05-01', type: 'cycling', distanceM: milesToMeters(400), duplicateOf: null }, // unset goal
        { date: '2026-04-15', type: 'swim', distanceM: milesToMeters(52), duplicateOf: null },
      ],
      '2026-07-02', // day 183 of 365
    );

    expect(summary.year).toBe(2026);
    expect(summary.dayOfYear).toBe(183);
    expect(summary.items.map((i) => i.sport)).toEqual(['run', 'swim']);

    const run = summary.items[0];
    expect(run.doneMi).toBeCloseTo(600, 3);
    expect(run.goalMi).toBeCloseTo(1000, 3);
    expect(run.progress).toBeCloseTo(0.6, 3);
    expect(run.percent).toBe(60);
    expect(run.hit).toBe(false);
    expect(run.paceDeltaMi).toBeGreaterThan(90);
    expect(run.neededPerWeekMi).toBeCloseTo(400 / (182 / 7), 2);

    const swim = summary.items[1];
    expect(swim.doneMi).toBeCloseTo(52, 3);
    expect(swim.progress).toBe(1);
    expect(swim.percent).toBe(104);
    expect(swim.hit).toBe(true);
    expect(swim.neededPerWeekMi).toBeNull();
  });

  it('omits neededPerWeekMi when fewer than 7 days remain in the year', () => {
    const summary = yearlyGoalsSummary(
      { runM: milesToMeters(500), cyclingM: null, swimM: null },
      [{ date: '2026-12-20', type: 'run', distanceM: milesToMeters(480), duplicateOf: null }],
      '2026-12-28',
    );
    expect(summary.daysRemaining).toBe(3);
    expect(summary.items[0].neededPerWeekMi).toBeNull();
    expect(formatRemainingLine(summary.items[0])).toBe('20 mi left');
  });

  it('formats miles and pace deltas cleanly', () => {
    expect(formatGoalMiles(1250.4)).toBe('1,250');
    expect(formatGoalMiles(42.56)).toBe('42.6');
    expect(formatGoalMiles(42.0)).toBe('42');
    expect(formatPaceDelta({ hit: true, paceDeltaMi: 5 })).toBe('Goal hit');
    expect(formatPaceDelta({ hit: false, paceDeltaMi: 0.02 })).toBe('On pace');
    expect(formatPaceDelta({ hit: false, paceDeltaMi: 18.4 })).toBe('+18.4 mi');
    expect(formatPaceDelta({ hit: false, paceDeltaMi: -175.2 })).toBe('-175 mi');
  });
});
