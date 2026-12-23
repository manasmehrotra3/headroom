import {
  buildMonthGrid,
  computeStreaks,
  monthConsistency,
  monthGridBounds,
  shiftMonth,
} from './trainingCalendar';

describe('monthGridBounds & shiftMonth', () => {
  it('always builds a full Monday-to-Sunday grid covering the entire month', () => {
    // Dec 2026 starts on Tuesday (1 leading day: Mon Nov 30) and has 31 days -> 35 cells ending Sun Jan 3.
    const bounds = monthGridBounds(2026, 11);
    expect(bounds.monthStart).toBe('2026-12-01');
    expect(bounds.monthEnd).toBe('2026-12-31');
    expect(bounds.from).toBe('2026-11-30');
    expect(bounds.to).toBe('2027-01-03');
  });

  it('shifts across year boundaries cleanly', () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth(2027, 0, -1)).toEqual({ year: 2026, month: 11 });
  });
});

describe('buildMonthGrid & monthConsistency', () => {
  it('colors days by primary sport, tracks multi-sport days, and separates planned rest from real gaps', () => {
    const cells = buildMonthGrid({
      year: 2026,
      month: 11, // Dec 2026
      today: '2026-12-06',
      activities: [
        { id: 1, date: '2026-12-01', type: 'run', title: 'Run', durationSec: 2400, distanceM: 6000, avgHr: 150, rpe: 6 },
        { id: 2, date: '2026-12-02', type: 'cycling', title: 'Ride', durationSec: 3600, distanceM: 25000, avgHr: 140, rpe: 5 },
        { id: 3, date: '2026-12-02', type: 'run', title: 'Brick run', durationSec: 900, distanceM: 2000, avgHr: 155, rpe: 6 },
        { id: 4, date: '2026-12-06', type: 'swim', title: 'Swim', durationSec: 1800, distanceM: 1200, avgHr: 132, rpe: 5 },
      ],
      planned: [
        { id: 10, date: '2026-12-03', sessionType: 'rest', status: 'planned' },
        { id: 11, date: '2026-12-04', sessionType: 'strength_upper', status: 'skipped' },
        { id: 12, date: '2026-12-05', sessionType: 'run_easy', status: 'planned' },
      ],
    });

    const cell = (date: string) => cells.find((c) => c.date === date)!;
    expect(cell('2026-12-01').primarySport).toBe('run');
    expect(cell('2026-12-02').primarySport).toBe('cycling');
    expect(cell('2026-12-02').sports).toEqual(['cycling', 'run']);
    expect(cell('2026-12-03').status).toBe('rest_planned');
    expect(cell('2026-12-04').status).toBe('gap');
    expect(cell('2026-12-05').status).toBe('gap');
    expect(cell('2026-12-06').status).toBe('active');
    expect(cell('2026-12-07').status).toBe('future');

    const summary = monthConsistency(cells, '2026-12-06');
    expect(summary.activeDays).toBe(3);
    expect(summary.plannedRestDays).toBe(1);
    expect(summary.gapDays).toBe(2);
    expect(summary.longestGapDays).toBe(2);
    // 3 active out of (6 elapsed - 1 planned rest) = 60%
    expect(summary.consistencyRate).toBeCloseTo(0.6, 2);
  });
});

describe('computeStreaks', () => {
  it('computes active streaks, weekly consistency streaks, and no-gap streaks', () => {
    const streaks = computeStreaks({
      today: '2026-12-22', // Tuesday
      weeklyGoalDays: 4,
      activeDates: [
        // Week of Dec 7 (4 days -> hit)
        '2026-12-07', '2026-12-08', '2026-12-10', '2026-12-12',
        // Week of Dec 14 (5 days -> hit)
        '2026-12-14', '2026-12-15', '2026-12-17', '2026-12-19', '2026-12-20',
        // Week of Dec 21 (2 days so far)
        '2026-12-21', '2026-12-22',
      ],
      restOrExcusedDates: ['2026-12-16', '2026-12-18'],
    });

    expect(streaks.currentActiveStreak).toBe(4); // Dec 19, 20, 21, 22
    expect(streaks.longestActiveStreak).toBe(4);
    expect(streaks.currentWeekStreak).toBe(2); // Weeks of Dec 7 & Dec 14
    expect(streaks.longestWeekStreak).toBe(2);
    expect(streaks.currentNoGapStreak).toBe(9); // Dec 14..22 uninterrupted with Dec 16 & 18 rest
  });
});
