/**
 * Your fastest mile, 5K, 10K, half and marathon. Each is the quickest stretch of that length
 * inside any run, so a fast 5K in the middle of a 10-mile run counts.
 */
import { TUNABLES } from '../config/tunables';
import type { DateKey } from './dates';
import type { Period, TrainingActivity } from './progress';
import { METERS_PER_MILE } from './units';

export const RACE_DISTANCES = [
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
 * Every time recorded for one distance. A run only just longer than the distance, like a race,
 * can stand in with its average pace. Anything longer would badly understate the best stretch.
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
    else if (run.duplicateOf === null && run.durationSec > 0 && meters >= distance.meters && meters <= distance.meters * (1 + TUNABLES.bestTimes.distanceSlack)) {
      estimates.push({ date: run.date, sec: (run.durationSec * distance.meters) / meters, estimated: true });
    }
  }
  const measuredDays = new Set(measured.map((e) => e.date));
  return [...measured, ...estimates.filter((e) => !measuredDays.has(e.date))];
}

export interface BestTime {
  distance: RaceDistance;
  best: Effort | null;
  /** Best in the period before, or null if there was none. */
  previousSec: number | null;
}

const fastest = (efforts: readonly Effort[]): Effort | null => efforts.reduce<Effort | null>((best, e) => (best === null || e.sec < best.sec ? e : best), null);

export function bestTimes(runs: readonly TrainingActivity[], window: Period & { previous: Period }): BestTime[] {
  return RACE_DISTANCES.map((distance) => {
    const efforts = effortsAt(runs, distance);
    const during = (p: Period) => efforts.filter((e) => e.date >= p.from && e.date <= p.to);
    return { distance, best: fastest(during(window)), previousSec: fastest(during(window.previous))?.sec ?? null };
  });
}

/** Runs of a mile or more stored before the app kept these times, or from a source that has none. */
export function runsWithoutTimes(runs: readonly TrainingActivity[], window: Period): number {
  return runs.filter((r) => r.type === 'run' && r.duplicateOf === null && !r.bestEfforts && (r.distanceM ?? 0) >= METERS_PER_MILE && r.date >= window.from && r.date <= window.to).length;
}
