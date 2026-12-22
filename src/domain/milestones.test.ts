import { addDays } from './dates';
import { findMilestones, highlights, isNewMilestone, type MilestoneInput } from './milestones';
import type { TrainingActivity } from './progress';
import { lbToKg, milesToMeters } from './units';

const TODAY = '2026-12-21';
const ago = (days: number) => addDays(TODAY, -days);

const empty: MilestoneInput = { activities: [], weight: [], startWeightKg: null, goalWeightKg: null, vo2: [], steps: [], lifts: [], food: [] };
const run = (daysAgo: number, miles: number, over: Partial<TrainingActivity> = {}): TrainingActivity => ({
  date: ago(daysAgo),
  type: 'run',
  distanceM: milesToMeters(miles),
  durationSec: miles * 600,
  avgHr: 150,
  duplicateOf: null,
  ...over,
});
const find = (over: Partial<MilestoneInput>) => findMilestones({ ...empty, ...over });
const byId = (over: Partial<MilestoneInput>, id: string) => find(over).reached.find((m) => m.id === id);

describe('records', () => {
  it('keeps the standing best and what it beat, whatever order sessions arrive in', () => {
    const activities = [run(1, 4), run(5, 6.2), run(20, 5.1), run(30, 3)];
    expect(byId({ activities }, 'longest-run')).toMatchObject({ value: '6.2 mi', detail: 'was 5.1 mi', date: ago(5) });
  });

  it('waits for a few sessions', () => {
    expect(byId({ activities: [run(3, 3), run(2, 4), run(1, 5)] }, 'longest-run')).toBeUndefined();
  });

  it('ignores duplicates and does not call matching a record a new one', () => {
    const activities = [run(9, 5), run(8, 3), run(7, 3), run(6, 5), run(1, 9, { duplicateOf: 4 })];
    expect(byId({ activities }, 'longest-run')).toMatchObject({ value: '5.0 mi', date: ago(9), detail: null });
  });

  it('records the fastest time at each distance, and a first half marathon straight away', () => {
    const activities = [run(5, 4, { bestEfforts: { mile: 560 } }), run(4, 4, { bestEfforts: { mile: 545 } }), run(3, 4), run(2, 14, { bestEfforts: { mile: 570, half: 7500 } })];
    expect(byId({ activities }, 'best-mile')).toMatchObject({ title: 'Fastest mile', value: '9:05', detail: 'was 9:20', date: ago(4) });
    expect(byId({ activities }, 'best-half')).toMatchObject({ value: '2:05:00', detail: null });
    expect(byId({ activities }, 'best-marathon')).toBeUndefined();
  });

  it('has a fastest mile whenever it has a fastest 5K, and says when it is an estimate', () => {
    const activities = [run(5, 3.2), run(4, 3.2), run(3, 3.2), run(2, 5, { durationSec: 5 * 540 })];
    expect(byId({ activities }, 'best-mile')).toMatchObject({ value: '~9:00', detail: 'from average pace', date: ago(2) });
    expect(byId({ activities }, 'best-fiveK')).toMatchObject({ value: '~27:58' });
  });

  it('skips lifts with nothing earlier to beat', () => {
    const lift = { exerciseId: 'squat', name: 'Squat', date: ago(2), weightKg: 60, reps: 5, e1rmKg: 70 };
    expect(find({ lifts: [{ ...lift, previousE1rmKg: null }] }).reached).toEqual([]);
    expect(find({ lifts: [{ ...lift, previousE1rmKg: 65 }] }).reached[0]).toMatchObject({ title: 'Best Squat', value: '132 lb × 5' });
  });
});

describe('total distance', () => {
  it('lists only the latest mark, on the day it was passed, and the next one ahead', () => {
    const activities = [run(30, 45), run(20, 10), run(10, 50), run(1, 20)];
    const { reached, next } = find({ activities });
    expect(reached.filter((m) => m.id === 'total-run')).toEqual([expect.objectContaining({ value: '100 mi run', date: ago(10) })]);
    expect(next.find((n) => n.id === 'next-run')).toMatchObject({ title: '250 mi run', remaining: '125 mi to go' });
  });

  it('suggests nothing for a sport never done', () => {
    expect(find({}).next).toEqual([]);
  });
});

describe('weight', () => {
  const points = (...lbs: number[]) => lbs.map((lb, i) => ({ date: ago((lbs.length - i) * 7), weightKg: lbToKg(lb), averageKg: lbToKg(lb) }));
  const losing = { startWeightKg: lbToKg(180), goalWeightKg: lbToKg(168) };

  it('marks each step on the way to the goal', () => {
    const { reached, next } = find({ ...losing, weight: points(180, 176, 174.5, 172) });
    expect(reached[0]).toMatchObject({ id: 'weight-mark', value: '5 lb lost', date: ago(14) });
    expect(next[0]).toMatchObject({ title: '10 lb lost', remaining: '2.0 lb to go' });
  });

  it('ends at the goal itself', () => {
    const { reached, next } = find({ ...losing, weight: points(180, 172, 167.9) });
    expect(reached[0]).toMatchObject({ id: 'weight-goal', value: '168 lb' });
    expect(next).toEqual([]);
  });

  it('works for gaining', () => {
    expect(find({ startWeightKg: lbToKg(140), goalWeightKg: lbToKg(160), weight: points(140, 145.5) }).reached[0]).toMatchObject({ value: '5 lb gained' });
  });

  it('does not credit having been lighter before starting', () => {
    expect(find({ ...losing, weight: points(170, 172, 174) }).reached).toEqual([]);
  });
});

describe('protein streak', () => {
  const day = (daysAgo: number, proteinG: number) => ({ date: ago(daysAgo), kcal: 2000, proteinG, targetKcal: 2000, targetProteinG: 140 });

  it('needs days in a row, and an unlogged day breaks it', () => {
    expect(byId({ food: [day(5, 140), day(4, 150), day(2, 140)] }, 'protein-streak')).toBeUndefined();
    expect(byId({ food: [day(5, 140), day(4, 150), day(3, 135)] }, 'protein-streak')).toMatchObject({ value: '3 days', date: ago(3) });
  });
});

describe('highlights', () => {
  it('shows the newest of each kind', () => {
    const m = (id: string, kind: 'run' | 'swim' | 'strength', daysAgo: number) => ({ id, kind, title: id, value: '', detail: null, date: ago(daysAgo) });
    expect(highlights([m('a', 'strength', 1), m('b', 'strength', 2), m('c', 'run', 3), m('d', 'swim', 9)], 3).map((x) => x.id)).toEqual(['a', 'c', 'd']);
  });

  it('a newer 5K record does not hide the mile', () => {
    const m = (id: string, daysAgo: number) => ({ id, kind: 'run' as const, title: id, value: '', detail: null, date: ago(daysAgo) });
    expect(highlights([m('best-fiveK', 1), m('best-mile', 9), m('longest-run', 10), m('total-run', 11)]).map((x) => x.id)).toEqual(['best-fiveK', 'best-mile', 'longest-run']);
  });

  it('is new for a week', () => {
    const m = { id: 'a', kind: 'run' as const, title: '', value: '', detail: null };
    expect(isNewMilestone({ ...m, date: ago(6) }, TODAY)).toBe(true);
    expect(isNewMilestone({ ...m, date: ago(7) }, TODAY)).toBe(false);
  });
});
