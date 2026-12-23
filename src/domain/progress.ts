/**
 * Numbers behind the Progress tab: how each part of your fitness is moving over a chosen range.
 *
 * Time is cut into rolling 7-day weeks that end today, not Monday weeks. A Monday week is nearly
 * empty on a Tuesday, which would make every chart end in a cliff and every average read low.
 */
import { TUNABLES } from '../config/tunables';
import type { BestEfforts } from './bestTimes';
import { addDays, daysBetween, startOfYear, type DateKey } from './dates';
import { paceAtSimilarHr, typicalRunHr, type RunPoint, type SetRecord } from './review';
import { estimatedOneRepMaxKg } from './strength/progression';
import { METERS_PER_MILE, paceSecPerMile } from './units';
import { vo2Series, vo2Summary, type Vo2Point } from './vo2';
import type { TrendPoint } from './weightTrend';

// ───────────────────────────── ranges & buckets ─────────────────────────────

export const PROGRESS_RANGES = [
  { id: '4W', label: '4W' },
  { id: '12W', label: '12W' },
  { id: '6M', label: '6M' },
  { id: '1Y', label: '1Y' },
  { id: 'YTD', label: 'YTD' },
] as const;
export type ProgressRange = (typeof PROGRESS_RANGES)[number]['id'];

/** `bucketWeeks` keeps a year to 13 readable bars instead of 52 slivers. */
const RANGE_SHAPE: Record<Exclude<ProgressRange, 'YTD'>, { weeks: number; bucketWeeks: number }> = {
  '4W': { weeks: 4, bucketWeeks: 1 },
  '12W': { weeks: 12, bucketWeeks: 1 },
  '6M': { weeks: 26, bucketWeeks: 1 },
  '1Y': { weeks: 52, bucketWeeks: 4 },
};

export function isProgressRange(value: unknown): value is ProgressRange {
  return PROGRESS_RANGES.some((r) => r.id === value);
}

export type HistoryRange = ProgressRange | '6W' | '3M' | 'all';

export function historyStart(range: HistoryRange, today: DateKey): DateKey {
  if (range === 'all') return '0001-01-01';
  if (range === '6W') return addDays(today, -41);
  if (range === '3M') return addDays(today, -89);
  return progressWindow(range, today).from;
}

/** Both ends included. */
export interface Period {
  from: DateKey;
  to: DateKey;
}

const inPeriod = (date: DateKey, p: Period) => date >= p.from && date <= p.to;

export interface ProgressWindow extends Period {
  range: ProgressRange;
  weeks: number;
  /** The same length of time immediately before, which changes are measured against. */
  previous: Period;
  /** Oldest first. */
  buckets: Period[];
  weeksPerBucket: number;
}

/** The window for a range, ending on (and including) `lastDay`. */
export function progressWindow(range: ProgressRange, lastDay: DateKey): ProgressWindow {
  if (range === 'YTD') {
    const from = startOfYear(lastDay);
    const days = daysBetween(from, lastDay) + 1;
    const weeksPerBucket = days > 182 ? 4 : 1;
    const buckets: Period[] = [];
    for (let i = 0; i < days; i += weeksPerBucket * 7) {
      buckets.push({ from: addDays(from, i), to: addDays(from, Math.min(i + weeksPerBucket * 7, days) - 1) });
    }
    // No cross-year comparison. The empty interval keeps January independent of December.
    return { range, from, to: lastDay, weeks: Math.max(1, days / 7), weeksPerBucket, buckets,
      previous: { from, to: addDays(from, -1) } };
  }
  const { weeks, bucketWeeks } = RANGE_SHAPE[range];
  const days = weeks * 7;
  const from = addDays(lastDay, 1 - days);
  const bucketDays = bucketWeeks * 7;
  const buckets = Array.from({ length: weeks / bucketWeeks }, (_, i) => ({
    from: addDays(from, i * bucketDays),
    to: addDays(from, (i + 1) * bucketDays - 1),
  }));
  return { range, weeks, from, to: lastDay, previous: { from: addDays(from, -days), to: addDays(from, -1) }, buckets, weeksPerBucket: bucketWeeks };
}

// ───────────────────────────── status ─────────────────────────────

export type ProgressStatus = 'improving' | 'steady' | 'slipping' | 'unknown';

/** Relative change, or null when there is nothing to divide by. */
function fractionChange(now: number, before: number): number | null {
  return before > 0 ? (now - before) / before : null;
}

function statusFrom(change: number | null, threshold: number): ProgressStatus {
  if (change === null) return 'unknown';
  return change >= threshold ? 'improving' : change <= -threshold ? 'slipping' : 'steady';
}

// ───────────────────────────── training ─────────────────────────────

export const SPORTS = ['run', 'cycling', 'swim'] as const;
export type Sport = (typeof SPORTS)[number];

export interface TrainingActivity {
  date: DateKey;
  type: string;
  durationSec: number;
  distanceM: number | null;
  avgHr: number | null;
  duplicateOf: number | null;
  /** Fastest times inside a run, when the source sends them. */
  bestEfforts?: BestEfforts | null;
}

export interface SportProgress {
  sport: Sport;
  /** Average metres per week in each bucket. */
  weeklyMeters: number[];
  /** Average metres per week over the whole range. */
  metersPerWeek: number;
  /** Null when the previous period isn't covered by any recorded history. */
  previousMetersPerWeek: number | null;
  /** Metres per second in each bucket, from sessions with a distance. Null = none that bucket. */
  speed: (number | null)[];
  averageSpeed: number | null;
  averageHr: number | null;
  sessions: number;
  longestM: number;
  bestWeekM: number;
  totalSec: number;
  /** Started in this range, with recorded history before it but none of this sport. */
  isNew: boolean;
  status: ProgressStatus;
}

const metersPerSecond = (rows: readonly TrainingActivity[]): number | null => {
  const measured = rows.filter((a) => (a.distanceM ?? 0) > 0 && a.durationSec > 0);
  if (measured.length === 0) return null;
  return measured.reduce((sum, a) => sum + a.distanceM!, 0) / measured.reduce((sum, a) => sum + a.durationSec, 0);
};

const totalMeters = (rows: readonly TrainingActivity[]) => rows.reduce((sum, a) => sum + (a.distanceM ?? 0), 0);

/** `historyStart` is the first day anything was recorded: before it, "zero" means "unknown". */
export function sportProgress(activities: readonly TrainingActivity[], sport: Sport, window: ProgressWindow, historyStart: DateKey | null): SportProgress {
  const all = activities.filter((a) => a.type === sport && a.duplicateOf === null);
  const rows = all.filter((a) => inPeriod(a.date, window));
  const byBucket = window.buckets.map((b) => rows.filter((a) => inPeriod(a.date, b)));
  const metersPerWeek = totalMeters(rows) / window.weeks;
  const covered = window.range !== 'YTD' && historyStart !== null && historyStart <= window.previous.from;
  const before = covered ? totalMeters(all.filter((a) => inPeriod(a.date, window.previous))) / window.weeks : null;
  const withHr = rows.filter((a) => a.avgHr !== null);
  const isNew = before === 0 && metersPerWeek > 0;
  const weeks = progressWeeks(window).map((w) => totalMeters(rows.filter((a) => inPeriod(a.date, w))));

  return {
    sport,
    weeklyMeters: byBucket.map((r, i) => totalMeters(r) / bucketWeeks(window.buckets[i])),
    metersPerWeek,
    previousMetersPerWeek: before,
    speed: byBucket.map(metersPerSecond),
    averageSpeed: metersPerSecond(rows),
    averageHr: withHr.length ? Math.round(withHr.reduce((sum, a) => sum + a.avgHr!, 0) / withHr.length) : null,
    sessions: rows.length,
    longestM: Math.max(0, ...rows.map((a) => a.distanceM ?? 0)),
    bestWeekM: Math.max(0, ...weeks),
    totalSec: rows.reduce((sum, a) => sum + a.durationSec, 0),
    isNew,
    status: isNew ? 'improving' : before === null ? 'unknown' : statusFrom(fractionChange(metersPerWeek, before), TUNABLES.progress.volumeChangeFraction),
  };
}

function progressWeeks(window: ProgressWindow): Period[] {
  return Array.from({ length: Math.ceil(window.weeks) }, (_, i) => ({
    from: addDays(window.from, i * 7), to: addDays(window.from, Math.min(i * 7 + 6, daysBetween(window.from, window.to))),
  }));
}

function bucketWeeks(bucket: Period) {
  return Math.max(1, (daysBetween(bucket.from, bucket.to) + 1) / 7);
}

export interface TrainingTime {
  /** Average minutes per week in each bucket. `other` is gym, tennis, yoga and the rest; walks are left out. */
  buckets: { run: number; cycling: number; swim: number; other: number }[];
  minutesPerWeek: number;
  previousMinutesPerWeek: number | null;
}

export function trainingTime(activities: readonly TrainingActivity[], window: ProgressWindow, historyStart: DateKey | null): TrainingTime {
  const rows = activities.filter((a) => a.duplicateOf === null && a.type !== 'walk');
  const minutes = (xs: readonly TrainingActivity[]) => xs.reduce((sum, a) => sum + a.durationSec / 60, 0);
  const isSport = (type: string) => (SPORTS as readonly string[]).includes(type);
  const covered = window.range !== 'YTD' && historyStart !== null && historyStart <= window.previous.from;
  return {
    buckets: window.buckets.map((b) => {
      const inBucket = rows.filter((a) => inPeriod(a.date, b));
      const of = (keep: (type: string) => boolean) => minutes(inBucket.filter((a) => keep(a.type))) / bucketWeeks(b);
      return { run: of((t) => t === 'run'), cycling: of((t) => t === 'cycling'), swim: of((t) => t === 'swim'), other: of((t) => !isSport(t)) };
    }),
    minutesPerWeek: minutes(rows.filter((a) => inPeriod(a.date, window))) / window.weeks,
    previousMinutesPerWeek: covered ? minutes(rows.filter((a) => inPeriod(a.date, window.previous))) / window.weeks : null,
  };
}

/** Runs at your usual heart rate, so a faster pace means fitter rather than harder. */
export function paceTrend(activities: readonly TrainingActivity[], window: ProgressWindow): { refHr: number; points: RunPoint[]; changeSecPerMile: number | null } | null {
  const runs = activities.filter((a) => a.type === 'run' && a.duplicateOf === null && inPeriod(a.date, window) && (a.distanceM ?? 0) >= METERS_PER_MILE / 2 && a.avgHr !== null);
  const refHr = typicalRunHr(runs);
  if (refHr === null) return null;
  return { refHr, ...paceAtSimilarHr(runs.map((r) => ({ date: r.date, paceSecPerMile: paceSecPerMile(r.distanceM!, r.durationSec), avgHr: r.avgHr! })), refHr) };
}

// ───────────────────────────── body ─────────────────────────────

export interface WeightProgress {
  points: TrendPoint[];
  latestKg: number | null;
  changeKg: number | null;
  kgPerWeek: number | null;
  /** Weeks until the goal at this rate. Null when there, heading away, or too slow to say. */
  weeksToGoal: number | null;
  status: ProgressStatus;
}

/** `trend` is the 7-day average over all weigh-ins, so the first point in range is already smoothed. */
export function weightProgress(trend: readonly TrendPoint[], goalKg: number | null, window: Period): WeightProgress {
  const t = TUNABLES.progress;
  const points = trend.filter((p) => inPeriod(p.date, window));
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || first === last) {
    return { points, latestKg: last?.averageKg ?? null, changeKg: null, kgPerWeek: null, weeksToGoal: null, status: 'unknown' };
  }
  const changeKg = last.averageKg - first.averageKg;
  const kgPerWeek = changeKg / (daysBetween(first.date, last.date) / 7);
  const left = goalKg === null ? null : goalKg - last.averageKg;
  const weeks = left !== null && kgPerWeek !== 0 ? left / kgPerWeek : null;
  const atGoal = left !== null && Math.abs(left) <= t.weightGoalBandKg;

  return {
    points,
    latestKg: last.averageKg,
    changeKg,
    kgPerWeek,
    weeksToGoal: !atGoal && weeks !== null && weeks > 0 && weeks <= t.maxGoalWeeks ? weeks : null,
    status: goalKg === null ? 'unknown' : atGoal ? 'steady' : statusFrom(Math.abs(goalKg - first.averageKg) - Math.abs(left!), t.weightChangeKg),
  };
}

export interface Vo2Progress {
  points: Vo2Point[];
  latest: number | null;
  change: number | null;
  status: ProgressStatus;
}

export function vo2Progress(points: Vo2Point[], window: Period): Vo2Progress {
  const days = daysBetween(window.from, window.to);
  const { latest, change, trend } = vo2Summary(points, window.to, days);
  const status = ({ rising: 'improving', steady: 'steady', falling: 'slipping', unknown: 'unknown' } as const)[trend];
  return { points: vo2Series(points, window.to, days), latest: latest?.vo2Max ?? null, change, status };
}

export interface StrengthProgress {
  /** Percent change in estimated one-rep max since the start of the range. Null = didn't train that bucket. */
  index: (number | null)[];
  changePercent: number | null;
  status: ProgressStatus;
}

/**
 * One strength line across every exercise. Each bucket compares an exercise only with its own
 * last reading, and the average of those steps is chained on. So picking up a new exercise
 * doesn't move the line, and neither does swapping a heavy lift for a light one.
 */
export function strengthProgress(sets: readonly SetRecord[], window: ProgressWindow): StrengthProgress {
  const lastBest = new Map<string, number>();
  let level = 1;
  let comparisons = 0;
  const index = window.buckets.map((bucket) => {
    const best = new Map<string, number>();
    for (const set of sets) {
      if (set.weightKg <= 0 || set.reps <= 0 || !inPeriod(set.date, bucket)) continue;
      best.set(set.exerciseId, Math.max(best.get(set.exerciseId) ?? 0, estimatedOneRepMaxKg(set)));
    }
    if (best.size === 0) return null;
    const steps = [...best].flatMap(([id, e1rm]) => (lastBest.has(id) ? [e1rm / lastBest.get(id)!] : []));
    if (steps.length > 0) {
      level *= steps.reduce((sum, s) => sum + s, 0) / steps.length;
      comparisons += steps.length;
    }
    for (const [id, e1rm] of best) lastBest.set(id, e1rm);
    return (level - 1) * 100;
  });
  const changePercent = comparisons > 0 ? (level - 1) * 100 : null;
  return { index, changePercent, status: statusFrom(changePercent === null ? null : changePercent / 100, TUNABLES.progress.strengthChangeFraction) };
}

// ───────────────────────────── food ─────────────────────────────

export interface FoodDay {
  date: DateKey;
  kcal: number;
  proteinG: number;
  /** That day's own targets; null before any were set. */
  targetKcal: number | null;
  targetProteinG: number | null;
}

export interface NutrientProgress {
  /** Average per logged day in each slot. Null = nothing logged, which is not the same as zero. */
  values: (number | null)[];
  average: number | null;
  target: number | null;
  daysOnTarget: number;
  status: ProgressStatus;
}

export interface FoodProgress {
  slots: Period[];
  kcal: NutrientProgress;
  protein: NutrientProgress;
  daysLogged: number;
  days: number;
}

const mean = (xs: readonly number[]): number | null => (xs.length ? xs.reduce((sum, x) => sum + x, 0) / xs.length : null);

/** Food for a window that should end yesterday: today is still being eaten. */
export function foodProgress(days: readonly FoodDay[], window: ProgressWindow): FoodProgress {
  // Four weeks is few enough days to show each one.
  const slots =
    window.range === '4W'
      ? Array.from({ length: window.weeks * 7 }, (_, i) => ({ from: addDays(window.from, i), to: addDays(window.from, i) }))
      : window.buckets;
  const logged = days.filter((d) => inPeriod(d.date, window));
  const before = days.filter((d) => inPeriod(d.date, window.previous));

  const nutrient = (
    value: (d: FoodDay) => number,
    target: (d: FoodDay) => number | null,
    /** How far off target as a fraction, 0 = on it. */
    gap: (value: number, target: number) => number,
    tolerance: number,
  ): NutrientProgress => {
    const gapOf = (xs: readonly FoodDay[]) => {
      const withTarget = xs.filter((d) => target(d) !== null);
      const average = mean(withTarget.map(value));
      const goal = mean(withTarget.map((d) => target(d)!));
      return withTarget.length < TUNABLES.progress.minFoodDays || average === null || goal === null || goal <= 0 ? null : gap(average, goal);
    };
    const now = gapOf(logged);
    const then = gapOf(before);
    const closer = now !== null && then !== null && then - now >= TUNABLES.progress.foodGapImprovement;
    return {
      values: slots.map((s) => mean(logged.filter((d) => inPeriod(d.date, s)).map(value))),
      average: mean(logged.map(value)),
      target: mean(logged.flatMap((d) => target(d) ?? [])),
      daysOnTarget: logged.filter((d) => target(d) !== null && gap(value(d), target(d)!) <= tolerance).length,
      status: now === null ? 'unknown' : closer ? 'improving' : now <= tolerance ? 'steady' : 'slipping',
    };
  };

  const t = TUNABLES.progress;
  return {
    slots,
    kcal: nutrient((d) => d.kcal, (d) => d.targetKcal, (v, goal) => Math.abs(v - goal) / goal, t.kcalToleranceFraction),
    // Going over on protein is fine; only a shortfall counts.
    protein: nutrient((d) => d.proteinG, (d) => d.targetProteinG, (v, goal) => Math.max(0, goal - v) / goal, t.proteinToleranceFraction),
    daysLogged: logged.length,
    days: daysBetween(window.from, window.to) + 1,
  };
}

// ───────────────────────────── banner ─────────────────────────────

export interface MetricStatus {
  label: string;
  status: ProgressStatus;
}

/** The sentence at the top of the tab. Metrics without enough data are left out of the count. */
export function progressHeadline(metrics: readonly MetricStatus[]): { title: string; detail: string; improving: number; known: number } {
  const labels = (status: ProgressStatus) => metrics.filter((m) => m.status === status).map((m) => m.label);
  const improving = labels('improving');
  const slipping = labels('slipping');
  const known = improving.length + slipping.length + labels('steady').length;
  if (known === 0) return { title: 'Nothing to compare yet', detail: 'Keep logging. Changes show up once there is an earlier period to compare with.', improving: 0, known };
  const parts = [improving.length ? `Better: ${improving.join(', ')}` : '', slipping.length ? `Needs attention: ${slipping.join(', ')}` : ''].filter(Boolean);
  return {
    title: `${improving.length} of ${known} improving`,
    detail: parts.length ? parts.join('\n') : 'Everything is holding steady.',
    improving: improving.length,
    known,
  };
}
