import { addDays } from './dates';
import {
  foodProgress,
  paceTrend,
  progressHeadline,
  progressWindow,
  sportProgress,
  strengthProgress,
  trainingTime,
  vo2Progress,
  weightProgress,
  type FoodDay,
  type TrainingActivity,
} from './progress';
import { weightTrend } from './weightTrend';

const TODAY = '2026-12-21';
const ago = (days: number) => addDays(TODAY, -days);
const LONG_AGO = '2020-01-01';

const activity = (date: string, over: Partial<TrainingActivity> = {}): TrainingActivity => ({
  date,
  type: 'run',
  durationSec: 1800,
  distanceM: 5000,
  avgHr: 150,
  duplicateOf: null,
  ...over,
});

describe('progressWindow', () => {
  it('ends today and sits right after an equally long previous period', () => {
    const w = progressWindow('4W', TODAY);
    expect(w).toMatchObject({ from: ago(27), to: TODAY, previous: { from: ago(55), to: ago(28) } });
    expect(w.buckets).toHaveLength(4);
    expect(w.buckets.at(-1)).toEqual({ from: ago(6), to: TODAY });
  });

  it.each([['12W', 12], ['6M', 26], ['1Y', 13]] as const)('%s has %i buckets covering the window without gaps', (range, count) => {
    const w = progressWindow(range, TODAY);
    expect(w.buckets).toHaveLength(count);
    expect(w.buckets[0].from).toBe(w.from);
    expect(w.buckets.at(-1)!.to).toBe(TODAY);
    w.buckets.slice(1).forEach((b, i) => expect(b.from).toBe(addDays(w.buckets[i].to, 1)));
  });
});

describe('sportProgress', () => {
  const w = progressWindow('4W', TODAY);

  it('averages per week and compares with the period before', () => {
    const p = sportProgress([activity(ago(1)), activity(ago(10)), activity(ago(30))], 'run', w, LONG_AGO);
    expect(p.metersPerWeek).toBe(2500);
    expect(p.previousMetersPerWeek).toBe(1250);
    expect(p.status).toBe('improving');
    expect(p.weeklyMeters).toEqual([0, 0, 5000, 5000]);
    expect(p.speed).toEqual([null, null, 5000 / 1800, 5000 / 1800]);
  });

  it('ignores duplicates and other sports', () => {
    const p = sportProgress([activity(ago(1)), activity(ago(1), { duplicateOf: 7 }), activity(ago(1), { type: 'cycling' })], 'run', w, LONG_AGO);
    expect(p.sessions).toBe(1);
  });

  it('makes no comparison when recorded history starts too late', () => {
    const p = sportProgress([activity(ago(1))], 'run', w, ago(40));
    expect(p.previousMetersPerWeek).toBeNull();
    expect(p.status).toBe('unknown');
    expect(p.isNew).toBe(false);
  });

  it('marks a sport started in this range as new', () => {
    expect(sportProgress([activity(ago(3), { type: 'swim' })], 'swim', w, LONG_AGO)).toMatchObject({ isNew: true, status: 'improving' });
  });

  it('says nothing about a sport never done', () => {
    expect(sportProgress([], 'cycling', w, LONG_AGO)).toMatchObject({ isNew: false, status: 'unknown', averageSpeed: null });
  });

  it('keeps a year in per-week terms', () => {
    const year = progressWindow('1Y', TODAY);
    const weekly = Array.from({ length: 52 }, (_, i) => activity(ago(i * 7)));
    const p = sportProgress(weekly, 'run', year, LONG_AGO);
    expect(p.weeklyMeters.every((m) => m === 5000)).toBe(true);
    expect(p.bestWeekM).toBe(5000);
  });
});

describe('trainingTime', () => {
  it('splits sports, folds the rest into other, and leaves out walks', () => {
    const t = trainingTime([activity(ago(1)), activity(ago(1), { type: 'tennis' }), activity(ago(2), { type: 'strength' }), activity(ago(2), { type: 'walk' })], progressWindow('4W', TODAY), LONG_AGO);
    expect(t.buckets.at(-1)).toEqual({ run: 30, cycling: 0, swim: 0, other: 60 });
    expect(t.minutesPerWeek).toBe(22.5);
    expect(t.previousMinutesPerWeek).toBe(0);
  });
});

describe('paceTrend', () => {
  it('is negative when runs at the same heart rate get faster', () => {
    const t = paceTrend([activity(ago(20), { durationSec: 1900 }), activity(ago(2), { durationSec: 1700 })], progressWindow('4W', TODAY));
    expect(t!.changeSecPerMile).toBeLessThan(0);
  });

  it('is null without heart rate', () => {
    expect(paceTrend([activity(ago(2), { avgHr: null })], progressWindow('4W', TODAY))).toBeNull();
  });
});

describe('weightProgress', () => {
  const w = progressWindow('4W', TODAY);
  const trend = (fromKg: number, toKg: number) => weightTrend([{ date: ago(21), weightKg: fromKg }, { date: ago(0), weightKg: toKg }]);

  it('counts losing as improving when the goal is lower, and projects the goal', () => {
    const p = weightProgress(trend(80, 78.5), 77, w);
    expect(p.status).toBe('improving');
    expect(p.kgPerWeek).toBeCloseTo(-0.5);
    expect(p.weeksToGoal).toBeCloseTo(3);
  });

  it('counts the same loss as slipping when the goal is higher', () => {
    expect(weightProgress(trend(80, 78.5), 85, w)).toMatchObject({ status: 'slipping', weeksToGoal: null });
  });

  it('is steady at the goal, with nothing left to project', () => {
    expect(weightProgress(trend(79, 77.2), 77, w)).toMatchObject({ status: 'steady', weeksToGoal: null });
  });

  it('needs two weigh-ins', () => {
    expect(weightProgress(weightTrend([{ date: TODAY, weightKg: 80 }]), 77, w)).toMatchObject({ latestKg: 80, changeKg: null, status: 'unknown' });
  });
});

describe('vo2Progress', () => {
  it('compares the first and last reading in range', () => {
    expect(vo2Progress([{ date: ago(90), vo2Max: 40 }, { date: ago(20), vo2Max: 44 }, { date: ago(1), vo2Max: 46 }], progressWindow('4W', TODAY))).toMatchObject({ latest: 46, change: 2, status: 'improving' });
  });
});

describe('strengthProgress', () => {
  const w = progressWindow('4W', TODAY);
  const set = (exerciseId: string, date: string, weightKg: number) => ({ exerciseId, date, weightKg, reps: 0.0001 + 5 });

  it('is not moved by picking up a new, lighter exercise', () => {
    const p = strengthProgress([set('squat', ago(25), 100), set('squat', ago(10), 110), set('curl', ago(3), 10), set('squat', ago(3), 110)], w);
    expect(p.changePercent).toBeCloseTo(10);
    expect(p.index[1]).toBeNull();
    expect(p.status).toBe('improving');
  });

  it('is unknown until an exercise is repeated', () => {
    expect(strengthProgress([set('squat', ago(3), 100)], w)).toMatchObject({ changePercent: null, status: 'unknown' });
  });
});

describe('foodProgress', () => {
  const w = progressWindow('4W', ago(1));
  const day = (daysAgo: number, kcal: number, proteinG: number): FoodDay => ({ date: ago(daysAgo), kcal, proteinG, targetKcal: 2000, targetProteinG: 140 });

  it('leaves unlogged days out of averages and shows them as gaps', () => {
    const p = foodProgress([day(1, 2000, 140), day(3, 2200, 100), day(4, 2100, 90)], w);
    expect(p.kcal.average).toBe(2100);
    expect(p.kcal.values.slice(-4)).toEqual([2100, 2200, null, 2000]);
    expect(p.daysLogged).toBe(3);
    expect(p.protein).toMatchObject({ daysOnTarget: 1, status: 'slipping' });
    expect(p.kcal.status).toBe('steady');
  });

  it('does not mind too much protein, but does mind too many calories', () => {
    const p = foodProgress([1, 2, 3].map((d) => day(d, 2600, 200)), w);
    expect(p.protein.status).toBe('steady');
    expect(p.kcal.status).toBe('slipping');
  });

  it('does not judge an average from only a day or two', () => {
    expect(foodProgress([day(1, 1000, 50), day(2, 1000, 50)], w).kcal).toMatchObject({ average: 1000, status: 'unknown' });
  });

  it('counts closing the gap as improving even before reaching the target', () => {
    expect(foodProgress([...[1, 2, 3].map((d) => day(d, 2000, 120)), ...[35, 36, 37].map((d) => day(d, 2000, 90))], w).protein.status).toBe('improving');
  });
});

describe('progressHeadline', () => {
  it('counts only metrics with enough data and names what needs work', () => {
    const h = progressHeadline([
      { label: 'running', status: 'improving' },
      { label: 'weight', status: 'steady' },
      { label: 'protein', status: 'slipping' },
      { label: 'swimming', status: 'unknown' },
    ]);
    expect(h.title).toBe('1 of 3 improving');
    expect(h.detail).toBe('Better: running\nNeeds attention: protein');
  });

  it('does not claim anything without data', () => {
    expect(progressHeadline([{ label: 'running', status: 'unknown' }]).title).toBe('Nothing to compare yet');
  });
});

describe('year to date', () => {
  it('has a single day and no prior-year comparison on January 1', () => {
    const w = progressWindow('YTD', '2027-01-01');
    expect(w.buckets).toEqual([{ from: w.to, to: w.to }]);
    const runs = [activity('2026-12-31'), activity(w.to), activity('2027-01-02')];
    expect(sportProgress(runs, 'run', w, LONG_AGO)).toMatchObject({ sessions: 1, metersPerWeek: 5000, previousMetersPerWeek: null });
    expect(trainingTime(runs, w, LONG_AGO).minutesPerWeek).toBe(30);
    expect(foodProgress([], w).days).toBe(1);
  });

  it.each([['2027-12-31', 365], ['2028-12-31', 366], ['2028-02-29', 60]] as const)('covers all days through %s', (end, days) => {
    const w = progressWindow('YTD', end);
    expect(w.from).toBe(end.slice(0, 4) + '-01-01');
    expect(w.buckets[0].from).toBe(w.from);
    expect(w.buckets.at(-1)?.to).toBe(end);
    expect(foodProgress([], w).days).toBe(days);
    w.buckets.slice(1).forEach((b, i) => expect(b.from).toBe(addDays(w.buckets[i].to, 1)));
  });
});
