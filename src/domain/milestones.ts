/**
 * Milestones: standing records (longest run, highest VO2 max) and marks passed along the way
 * (100 miles run, 10 lb toward the goal). Worked out from history each time rather than stored,
 * so a deleted or corrected session can never leave a false record behind.
 */
import { TUNABLES } from '../config/tunables';
import { effortsAt, RACE_DISTANCES, type RaceDistance } from './bestTimes';
import { addDays, daysBetween, type DateKey } from './dates';
import type { FoodDay, Sport, TrainingActivity } from './progress';
import type { Pr } from './review';
import { formatDuration, kgToLb, metersToMiles } from './units';
import type { TrendPoint } from './weightTrend';

export type MilestoneKind = Sport | 'weight' | 'vo2' | 'strength' | 'steps' | 'protein';

export interface Milestone {
  id: string;
  kind: MilestoneKind;
  title: string;
  value: string;
  /** What it beat, e.g. "was 5.2 mi". */
  detail: string | null;
  date: DateKey;
}

/** A mark still ahead, with how far along you are. */
export interface NextMark {
  id: string;
  kind: MilestoneKind;
  title: string;
  /** e.g. "38 mi to go" */
  remaining: string;
  /** 0 to 1, from the previous mark to this one. */
  progress: number;
}

interface Dated {
  date: DateKey;
  value: number;
}

const byDate = <T extends { date: DateKey }>(rows: readonly T[]): T[] => [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

/** The standing best, or null until there are enough sessions for "best" to mean something. */
function standingRecord(rows: readonly Dated[], better: 'higher' | 'lower', minRows: number): (Dated & { previous: number | null }) | null {
  if (rows.length < minRows) return null;
  const [first, ...rest] = byDate(rows);
  let best: Dated & { previous: number | null } = { ...first, previous: null };
  for (const row of rest) {
    if (better === 'higher' ? row.value > best.value : row.value < best.value) best = { ...row, previous: best.value };
  }
  return best;
}

function record(id: string, kind: MilestoneKind, title: string, rows: readonly Dated[], format: (v: number) => string, better: 'higher' | 'lower' = 'higher', minRows: number = TUNABLES.milestones.minSessions): Milestone[] {
  const best = standingRecord(rows, better, minRows);
  if (!best) return [];
  const value = format(best.value);
  // Two results that read the same would say "3.9 mi, was 3.9 mi".
  const was = best.previous === null ? null : format(best.previous);
  return [{ id, kind, title, value, detail: was === null || was === value ? null : `was ${was}`, date: best.date }];
}

/** Your best at one race distance. A first half marathon is a milestone by itself, so this doesn't wait for several. */
function fastestRun(distance: RaceDistance, activities: readonly TrainingActivity[]): Milestone[] {
  const efforts = effortsAt(activities, distance);
  const [best] = record(`${FASTEST_RUN}${distance.id}`, 'run', `Fastest ${FASTEST_NAMES[distance.id]}`, efforts.map((e) => ({ date: e.date, value: e.sec })), formatDuration, 'lower', 1);
  if (!best) return [];
  const estimated = efforts.some((e) => e.estimated && e.date === best.date);
  return [estimated ? { ...best, value: `~${best.value}`, detail: 'from average pace' } : best];
}

const FASTEST_RUN = 'best-';
const FASTEST_NAMES: Record<RaceDistance['id'], string> = { oneK: '1K', mile: 'mile', fiveK: '5K', tenK: '10K', half: 'half marathon', marathon: 'marathon' };

/** The fastest-run records, which the Milestones screen lists together from 1K to marathon. */
export function isFastestRun(m: Milestone): boolean {
  return m.id.startsWith(FASTEST_RUN);
}

const SPORT_TOTALS: Record<Sport, { convert: (meters: number) => number; unit: string; verb: string }> = {
  run: { convert: metersToMiles, unit: 'mi', verb: 'run' },
  cycling: { convert: metersToMiles, unit: 'mi', verb: 'ridden' },
  swim: { convert: (m) => m / 1000, unit: 'km', verb: 'swum' },
};

export interface MilestoneInput {
  activities: readonly TrainingActivity[];
  /** 7-day average weight, oldest first. */
  weight: readonly TrendPoint[];
  startWeightKg: number | null;
  goalWeightKg: number | null;
  vo2: readonly { date: DateKey; vo2Max: number }[];
  steps: readonly Dated[];
  /** Best set of each lift. */
  lifts: readonly (Pr & { name: string })[];
  /** Finished days only. */
  food: readonly FoodDay[];
}

/** Everything reached so far, newest first, and the nearest marks ahead. */
export function findMilestones(input: MilestoneInput): { reached: Milestone[]; next: NextMark[] } {
  const t = TUNABLES.milestones;
  const sessions = input.activities.filter((a) => a.duplicateOf === null && (a.distanceM ?? 0) > 0 && a.durationSec > 0);
  const of = (sport: Sport) => sessions.filter((a) => a.type === sport);
  const distances = (sport: Sport): Dated[] => of(sport).map((a) => ({ date: a.date, value: a.distanceM! }));
  const miles = (m: number) => `${metersToMiles(m).toFixed(1)} mi`;

  const totals = (['run', 'cycling', 'swim'] as const).map((sport) => totalMarks(sport, distances(sport)));
  const weight = weightMarks(input.weight, input.startWeightKg, input.goalWeightKg);

  const reached = [
    ...record('longest-run', 'run', 'Longest run', distances('run'), miles),
    ...(of('run').length < t.minSessions ? [] : RACE_DISTANCES.flatMap((d) => fastestRun(d, input.activities))),
    ...record('longest-ride', 'cycling', 'Longest ride', distances('cycling'), miles),
    ...record(
      'fastest-ride',
      'cycling',
      `Fastest ride over ${t.fastestRideMinMiles} mi`,
      of('cycling')
        .filter((a) => metersToMiles(a.distanceM!) >= t.fastestRideMinMiles)
        .map((a) => ({ date: a.date, value: metersToMiles(a.distanceM!) / (a.durationSec / 3600) })),
      (v) => `${v.toFixed(1)} mph`,
    ),
    ...record('longest-swim', 'swim', 'Longest swim', distances('swim'), (m) => `${Math.round(m).toLocaleString('en-US')} m`),
    ...record('vo2', 'vo2', 'Highest VO2 max', input.vo2.map((v) => ({ date: v.date, value: v.vo2Max })), (v) => v.toFixed(1)),
    ...record('steps', 'steps', 'Most steps in a day', input.steps, (v) => Math.round(v).toLocaleString('en-US')),
    ...input.lifts
      // A lift done once is a best by default, which isn't news.
      .filter((pr) => pr.previousE1rmKg !== null)
      .map((pr): Milestone => ({ id: `lift-${pr.exerciseId}`, kind: 'strength', title: `Best ${pr.name}`, value: `${Math.round(kgToLb(pr.weightKg))} lb × ${pr.reps}`, detail: null, date: pr.date })),
    ...totals.flatMap((x) => x.reached),
    ...weight.reached,
    ...proteinStreaks(input.food),
  ];

  return {
    reached: reached.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    next: [...weight.next, ...totals.flatMap((x) => x.next)],
  };
}

/** Distance added up over everything recorded. Only the latest mark is listed; passing 100 makes 50 old news. */
function totalMarks(sport: Sport, rows: readonly Dated[]): { reached: Milestone[]; next: NextMark[] } {
  const { convert, unit, verb } = SPORT_TOTALS[sport];
  const marks: readonly number[] = TUNABLES.milestones.totals[sport];
  let total = 0;
  const passes: { mark: number; date: DateKey }[] = [];
  for (const row of byDate(rows)) {
    const before = total;
    total += convert(row.value);
    const mark = marks.filter((m) => m > before && m <= total).at(-1);
    if (mark !== undefined) passes.push({ mark, date: row.date });
  }
  const passed = passes.at(-1);
  const name = (mark: number) => `${mark.toLocaleString('en-US')} ${unit} ${verb}`;
  const ahead = marks.find((m) => m > total);
  const from = passed?.mark ?? 0;
  return {
    reached: passed ? [{ id: `total-${sport}`, kind: sport, title: 'Total distance', value: name(passed.mark), detail: null, date: passed.date }] : [],
    next: total > 0 && ahead !== undefined ? [{ id: `next-${sport}`, kind: sport, title: name(ahead), remaining: `${Math.ceil(ahead - total)} ${unit} to go`, progress: (total - from) / (ahead - from) }] : [],
  };
}

/** Every few pounds from the starting weight toward the goal, then the goal itself. */
function weightMarks(points: readonly TrendPoint[], startKg: number | null, goalKg: number | null): { reached: Milestone[]; next: NextMark[] } {
  const none = { reached: [], next: [] };
  if (startKg === null || goalKg === null || points.length === 0) return none;
  const start = kgToLb(startKg);
  const goal = kgToLb(goalKg);
  const distance = Math.abs(goal - start);
  if (distance < 1) return none;
  const sign = goal > start ? 1 : -1;
  const step = TUNABLES.milestones.weightStepLb;

  // How far toward the goal each reading is, so losing and gaining read the same from here on.
  const moved = points.map((p) => ({ date: p.date, value: (kgToLb(p.averageKg) - start) * sign }));
  const marks = [...Array.from({ length: Math.ceil(distance / step) - 1 }, (_, i) => (i + 1) * step), distance];
  // Crossing means being short of the mark first: weighing less years ago isn't progress on this goal.
  const crossedOn = (mark: number) => moved.find((p, i) => p.value >= mark && moved.slice(0, i).some((q) => q.value < mark))?.date;

  let latest: { mark: number; date: DateKey } | null = null;
  for (const mark of marks) {
    const date = crossedOn(mark);
    if (date) latest = { mark, date };
  }
  const now = moved.at(-1)!.value;
  const ahead = marks.find((m) => m > now);
  const from = ahead === undefined ? 0 : (marks.filter((m) => m <= now).at(-1) ?? 0);
  const word = sign < 0 ? 'lost' : 'gained';

  return {
    reached: latest ? [latest.mark === distance ? { id: 'weight-goal', kind: 'weight', title: 'Goal weight reached', value: `${goal.toFixed(0)} lb`, detail: null, date: latest.date } : { id: 'weight-mark', kind: 'weight', title: 'Toward your goal weight', value: `${latest.mark} lb ${word}`, detail: null, date: latest.date }] : [],
    next: ahead === undefined ? [] : [{ id: 'next-weight', kind: 'weight', title: ahead === distance ? `Goal weight, ${goal.toFixed(0)} lb` : `${ahead} lb ${word}`, remaining: `${(ahead - now).toFixed(1)} lb to go`, progress: Math.max(0, (now - from) / (ahead - from)) }],
  };
}

/** The longest run of days in a row on the protein target, once it reaches a mark. An unlogged day breaks it. */
function proteinStreaks(days: readonly FoodDay[]): Milestone[] {
  const tolerance = TUNABLES.progress.proteinToleranceFraction;
  const hit = byDate(days).filter((d) => d.targetProteinG !== null && d.proteinG >= d.targetProteinG * (1 - tolerance));
  let length = 0;
  let previous: DateKey | null = null;
  let best: { mark: number; date: DateKey } | null = null;
  for (const { date } of hit) {
    length = previous !== null && addDays(previous, 1) === date ? length + 1 : 1;
    previous = date;
    if ((TUNABLES.milestones.proteinStreaks as readonly number[]).includes(length) && length > (best?.mark ?? 0)) best = { mark: length, date };
  }
  return best ? [{ id: 'protein-streak', kind: 'protein', title: 'Protein target in a row', value: `${best.mark} days`, detail: null, date: best.date }] : [];
}

export function isNewMilestone(m: Milestone, today: DateKey): boolean {
  return daysBetween(m.date, today) < TUNABLES.milestones.newForDays;
}

/**
 * The newest few, one per kind, so a good week in the gym doesn't crowd out everything else.
 * Fastest runs each count separately: a new 5K record must not hide the mile.
 */
export function highlights(reached: readonly Milestone[], count: number = TUNABLES.milestones.shownOnProgress): Milestone[] {
  const seen = new Set<string>();
  return reached
    .filter((m) => {
      const group = isFastestRun(m) ? m.id : m.kind;
      return !seen.has(group) && seen.add(group);
    })
    .slice(0, count);
}
