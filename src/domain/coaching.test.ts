import { lastReviewDate, weeklyAdvice, weeklyTrigger } from './coaching';
import { raceDashboard } from './plan/dashboard';
import { raceContext } from './plan/race';
import type { PlannedSession } from './plan/types';
import { stepsSeries } from './trends';

const schedule = { weeklyReviewEnabled: true, weeklyReviewTime: '18:05', weeklyReviewDay: 'sun' as const };

it('uses local weekdays for Expo, and rolls across years and daylight saving', () => {
  expect(weeklyTrigger(schedule)).toEqual({ weekday: 1, hour: 18, minute: 5 });
  expect(weeklyTrigger({ ...schedule, weeklyReviewDay: 'sat' })?.weekday).toBe(7);
  expect(weeklyTrigger({ ...schedule, weeklyReviewEnabled: false })).toBeNull();
  expect(weeklyTrigger({ ...schedule, weeklyReviewTime: '25:30' })).toBeNull();
  expect(lastReviewDate(schedule, new Date(2027, 0, 3, 18, 4))).toBe('2026-12-27');
  expect(lastReviewDate(schedule, new Date(2027, 0, 3, 18, 5))).toBe('2027-01-03');
  expect(lastReviewDate(schedule, new Date(2027, 2, 15, 1))).toBe('2027-03-14');
});

it('suggests a one-off easy run after low readiness but never overrides race week', () => {
  const session = { date: '2027-01-06', status: 'planned', sessionType: 'run_quality', detail: { kind: 'run', focus: 'tempo' } } as PlannedSession;
  const review = (low: number, extra: PlannedSession[] = []) => weeklyAdvice('2027-01-03', [session, ...extra], low, 60, 55);
  expect(review(0).change).toBeNull();
  expect(review(2).change).toBe(session.date);
  expect(review(3, [{ ...session, sessionType: 'race', date: '2027-01-10' }]).change).toBeNull();
});

it('excludes stale records, duplicates and future activities from the race dashboard', () => {
  const context = raceContext({ name: 'Spring', date: '2027-04-11', priority: 'A', type: 'half_marathon', goalTimeSec: 7200 }, '2027-01-01');
  const run = { date: '2027-01-01', durationSec: 600, type: 'run', avgHr: 140, distanceM: 1500, duplicateOf: null };
  const stale = { ...run, durationSec: 8500, date: '2026-10-01' };
  const data = raceDashboard(context, run.date, [run, stale, { ...stale, date: '2027-02-01' }, { ...stale, date: run.date, duplicateOf: 5 }], 7000, run.date);
  expect(data.rows[0].detail).toContain('10 min longest');
  expect(data.rows[1].detail).toContain('1 of the last four');
  expect(data.runDates).toEqual([run.date]);
  expect(data.rows.at(-1)?.state).toBe('Recorded');
  expect(raceDashboard(context, run.date, [stale], 6000).rows.every((r) => r.state === 'No data')).toBe(true);
});

it('keeps the first partial week inside the new calendar year', () => {
  expect(stepsSeries([{ date: '2026-12-31', value: 900 }, { date: '2027-01-01', value: 1 }], '2027-01-02', 'YTD'))
    .toEqual([{ date: '2027-01-01', value: 1 }]);
});
