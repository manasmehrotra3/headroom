/**
 * Your fastest 1K, mile, 5K, 10K, half and marathon. Each is the quickest stretch of that length
 * inside any run, so a fast 5K in the middle of a 10-mile run counts.
 */
import type { DateKey } from './dates';
import type { Period, TrainingActivity } from './progress';
import { METERS_PER_MILE } from './units';

export const RACE_DISTANCES = [
  { id: 'oneK', label: '1K', meters: 1000 },
  { id: 'mile', label: 'Mile', meters: METERS_PER_MILE },
  { id: 'fiveK', label: '5K', meters: 5000 },
  { id: 'tenK', label: '10K', meters: 10000 },
  { id: 'half', label: 'Half marathon', meters: 21097.5 },
  { id: 'marathon', label: 'Marathon', meters: 42195 },
] as const;
export type RaceDistance = (typeof RACE_DISTANCES)[number];

/** Seconds for each distance the run was long enough to contain. */
export type BestEfforts = Partial<Record<RaceDistance['id'], number>>;

export interface Effort {
  date: DateKey;
  sec: number;
  /** Worked out from the whole run's average pace, because the watch sent no time for this distance. */
  estimated: boolean;
}

/**
 * One time for every run long enough to contain the distance. Without a time from the watch, the
 * run's average pace stands in: a 6-mile run at 9:00 /mi held a mile of about 9:00 or quicker. That
 * understates a run with a fast stretch in it, so it is marked as an estimate.
 */
export function effortsAt(runs: readonly TrainingActivity[], distance: RaceDistance): Effort[] {
  const measured: Effort[] = [];
  const estimates: Effort[] = [];
  for (const run of runs) {
    if (run.type !== 'run') continue;
    // The copy of a run marked as a duplicate may be the one holding the watch's times.
    const sec = run.bestEfforts?.[distance.id];
    const meters = run.distanceM ?? 0;
    if (sec) measured.push({ date: run.date, sec, estimated: false });
    else if (run.duplicateOf === null && run.durationSec > 0 && meters >= distance.meters) {
      estimates.push({ date: run.date, sec: (run.durationSec * distance.meters) / meters, estimated: true });
    }
  }
  const measuredDays = new Set(measured.map((e) => e.date));
  return [...measured, ...estimates.filter((e) => !measuredDays.has(e.date))];
}

export interface BestTime {
  distance: RaceDistance;
  best: Effort | null;
  /**
   * Best in the period before, or null if there was none. Also null when only one of the two is an
   * estimate: the gap would mostly be the estimate's error, not you getting faster.
   */
  previousSec: number | null;
}

const fastest = (efforts: readonly Effort[]): Effort | null => efforts.reduce<Effort | null>((best, e) => (best === null || e.sec < best.sec ? e : best), null);

export function bestTimes(runs: readonly TrainingActivity[], window: Period & { previous: Period }): BestTime[] {
  return RACE_DISTANCES.map((distance) => {
    const efforts = effortsAt(runs, distance);
    const during = (p: Period) => efforts.filter((e) => e.date >= p.from && e.date <= p.to);
    const best = fastest(during(window));
    const previous = fastest(during(window.previous));
    return { distance, best, previousSec: best && previous && best.estimated === previous.estimated ? previous.sec : null };
  });
}

/**
 * Runs with no times from the watch: stored before the app kept them, or from a source that has
 * none. Judged by the 1K, which every long enough run has and which was the last one added.
 */
export function runsWithoutTimes(runs: readonly TrainingActivity[], window: Period): number {
  // The times may sit on another source's copy of the same run.
  const timedDays = new Set(runs.filter((r) => r.type === 'run' && r.bestEfforts?.oneK).map((r) => r.date));
  return runs.filter((r) => r.type === 'run' && r.duplicateOf === null && !timedDays.has(r.date) && (r.distanceM ?? 0) >= RACE_DISTANCES[0].meters && r.date >= window.from && r.date <= window.to).length;
}
