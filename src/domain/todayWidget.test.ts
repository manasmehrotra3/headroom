import { buildLongRide } from './cycling/workouts';
import type { PlannedSession } from './plan/types';
import { buildEasyRun } from './running/workouts';
import { buildSwim } from './swimming/workouts';
import { todayWidget } from './todayWidget';

const run: PlannedSession = {
  date: '2027-03-09', weekStart: '2027-03-08', sessionType: 'run_easy', targetMin: 40,
  status: 'planned', variant: 'normal', detail: buildEasyRun(40, null, false),
  movedFrom: null, addOn: false, reason: 'private check-in details',
};

describe('Today widget', () => {
  it('shares only the displayed session and score', () => {
    expect(todayWidget(run, 82)).toEqual({
      kind: 'run', title: 'Easy run', minutes: 40, detail: '40 min · Easy effort', score: 'Readiness 82',
    });
    expect(todayWidget({ ...run, sessionType: 'run_long' }, 0).title).toBe('Long run');
    expect(todayWidget({ ...run, variant: 'deload' }, 0).detail).toBe('40 min · Deload');
    expect(todayWidget(run, 0).score).toBe('Readiness 0');
  });
  it('keeps missing metrics and missing workouts distinct from zero', () => {
    expect(todayWidget(run, null).score).toBe('Readiness —');
    expect(todayWidget(undefined, null)).toMatchObject({ title: 'No plan', minutes: null });
    expect(todayWidget({ ...run, sessionType: 'rest', detail: { kind: 'rest' } }, 60))
      .toMatchObject({ title: 'Rest day', minutes: null });
  });
  it.each(['skipped', 'sick', 'travel', 'dropped'] as const)('does not prescribe a workout when %s', (status) => {
    expect(todayWidget({ ...run, status }, 40)).toMatchObject({ kind: 'rest', minutes: null });
  });
  it('never presents target duration as a completed workout', () => {
    expect(todayWidget({ ...run, status: 'done' }, 68)).toMatchObject({ kind: 'done', minutes: null, detail: 'Completed' });
  });
  it('includes the race name without a zero-minute target', () => {
    const race = { name: 'Spring half', type: 'half_marathon', date: run.date, priority: 'A', goalTimeSec: null } as const;
    expect(todayWidget({ ...run, sessionType: 'race', detail: { kind: 'race', race }, targetMin: 0 }, 76))
      .toMatchObject({ title: 'Race day', detail: 'Spring half', minutes: null });
  });
  it('distinguishes a brick and a swim with distance', () => {
    expect(todayWidget({ ...run, sessionType: 'bike_long', detail: buildLongRide(70, 10, false, false), targetMin: 70 }, null))
      .toMatchObject({ kind: 'bike', detail: '70 min · +10 min run' });
    const swim = buildSwim('technique', 35);
    expect(todayWidget({ ...run, sessionType: 'swim_technique', detail: swim, targetMin: 35 }, null))
      .toMatchObject({ title: 'Technique swim', detail: '35 min · ' + swim.totalM.toLocaleString('en-US') + ' m' });
  });
});
