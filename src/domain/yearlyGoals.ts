/**
 * Yearly distance goals for running, cycling, and swimming.
 *
 * Stored in the database as SI metres (null when unset) and presented in miles across
 * Settings, the Today landing card, and home/lock screen widgets.
 */
import { daysBetween, type DateKey } from './dates';
import type { Sport } from './progress';
import { metersToMiles } from './units';

export const YEARLY_GOAL_SPORTS = ['run', 'cycling', 'swim'] as const satisfies readonly Sport[];
export type YearlyGoalSport = (typeof YEARLY_GOAL_SPORTS)[number];

export interface YearlyGoalTargets {
  runM: number | null;
  cyclingM: number | null;
  swimM: number | null;
}

export interface YearlyActivitySample {
  date: DateKey;
  type: string;
  distanceM: number | null;
  duplicateOf: number | null;
}

export interface YearlyGoalProgress {
  sport: YearlyGoalSport;
  goalM: number;
  doneM: number;
  goalMi: number;
  doneMi: number;
  remainingMi: number;
  /** 0..1 clamped fill ratio for progress bars. */
  progress: number;
  /** Unclamped percentage (e.g. 104 when past goal). */
  percent: number;
  hit: boolean;
  /** Positive = ahead of linear yearly pace, negative = behind (in miles). */
  paceDeltaMi: number;
  /** Miles per week needed over the remaining year; null when goal is hit or under 7 days remain. */
  neededPerWeekMi: number | null;
}

export interface YearlyGoalsSummary {
  year: number;
  dayOfYear: number;
  daysInYear: number;
  /** 0..1 fraction of the calendar year elapsed as of `today`. */
  elapsedFraction: number;
  daysRemaining: number;
  /** Only sports with a positive goal set, in display order: run, cycling, swim. */
  items: YearlyGoalProgress[];
}

export function yearOf(date: DateKey): number {
  return Number(date.slice(0, 4));
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function yearStartKey(year: number): DateKey {
  return `${year}-01-01`;
}

export function yearEndKey(year: number): DateKey {
  return `${year}-12-31`;
}

export function yearClock(today: DateKey): {
  year: number;
  dayOfYear: number;
  daysInYear: number;
  elapsedFraction: number;
  daysRemaining: number;
} {
  const year = yearOf(today);
  const daysInYear = isLeapYear(year) ? 366 : 365;
  const rawDay = daysBetween(yearStartKey(year), today) + 1;
  const dayOfYear = Math.min(daysInYear, Math.max(1, rawDay));
  const daysRemaining = Math.max(0, daysInYear - dayOfYear);
  return {
    year,
    dayOfYear,
    daysInYear,
    elapsedFraction: dayOfYear / daysInYear,
    daysRemaining,
  };
}

function goalForSport(targets: YearlyGoalTargets, sport: YearlyGoalSport): number | null {
  const value = sport === 'run' ? targets.runM : sport === 'cycling' ? targets.cyclingM : targets.swimM;
  return value !== null && Number.isFinite(value) && value > 0 ? value : null;
}

/** Computes YTD distance progress and linear pace status for every configured yearly goal. */
export function yearlyGoalsSummary(
  targets: YearlyGoalTargets,
  activities: readonly YearlyActivitySample[],
  today: DateKey,
): YearlyGoalsSummary {
  const clock = yearClock(today);
  const from = yearStartKey(clock.year);

  const totalsM: Record<YearlyGoalSport, number> = { run: 0, cycling: 0, swim: 0 };
  for (const a of activities) {
    if (a.duplicateOf !== null) continue;
    if (a.date < from || a.date > today) continue;
    if (a.distanceM === null || !Number.isFinite(a.distanceM) || a.distanceM <= 0) continue;
    if (a.type === 'run' || a.type === 'cycling' || a.type === 'swim') {
      totalsM[a.type] += a.distanceM;
    }
  }

  const items: YearlyGoalProgress[] = [];
  for (const sport of YEARLY_GOAL_SPORTS) {
    const goalM = goalForSport(targets, sport);
    if (goalM === null) continue;

    const doneM = totalsM[sport];
    const goalMi = metersToMiles(goalM);
    const doneMi = metersToMiles(doneM);
    const remainingMi = Math.max(0, goalMi - doneMi);
    const ratio = doneM / goalM;
    const progress = Math.min(1, Math.max(0, ratio));
    const percent = Math.round(ratio * 100);
    const hit = doneM >= goalM;
    const expectedMi = goalMi * clock.elapsedFraction;
    const paceDeltaMi = doneMi - expectedMi;
    const neededPerWeekMi = !hit && clock.daysRemaining >= 7 ? remainingMi / (clock.daysRemaining / 7) : null;

    items.push({
      sport,
      goalM,
      doneM,
      goalMi,
      doneMi,
      remainingMi,
      progress,
      percent,
      hit,
      paceDeltaMi,
      neededPerWeekMi,
    });
  }

  return { ...clock, items };
}

/** Formats miles cleanly: whole numbers from 100 up, 1 decimal below 100 (trimming trailing .0). */
export function formatGoalMiles(miles: number): string {
  const abs = Math.abs(miles);
  if (abs >= 100) return Math.round(miles).toLocaleString('en-US');
  const rounded = Math.round(miles * 10) / 10;
  return Number.isInteger(rounded) ? rounded.toLocaleString('en-US') : rounded.toFixed(1);
}

/** Compact ahead/behind pace label for chips and badges. */
export function formatPaceDelta(item: Pick<YearlyGoalProgress, 'hit' | 'paceDeltaMi'>): string {
  if (item.hit) return 'Goal hit';
  const rounded = Math.round(item.paceDeltaMi * 10) / 10;
  if (Math.abs(rounded) < 0.1) return 'On pace';
  return `${rounded > 0 ? '+' : '-'}${formatGoalMiles(Math.abs(rounded))} mi`;
}

/** Remaining distance and optional weekly target line. */
export function formatRemainingLine(item: Pick<YearlyGoalProgress, 'hit' | 'remainingMi' | 'neededPerWeekMi' | 'doneMi' | 'goalMi'>): string {
  if (item.hit) {
    const bonus = item.doneMi - item.goalMi;
    return bonus >= 0.1 ? `Goal hit · +${formatGoalMiles(bonus)} mi bonus` : 'Goal hit';
  }
  const left = `${formatGoalMiles(item.remainingMi)} mi left`;
  if (item.neededPerWeekMi === null) return left;
  return `${left} · ${formatGoalMiles(item.neededPerWeekMi)} mi/wk`;
}

export const YEARLY_SPORT_META: Record<YearlyGoalSport, { title: string; short: string; placeholder: string }> = {
  run: { title: 'Running', short: 'Run', placeholder: 'e.g. 1000' },
  cycling: { title: 'Cycling', short: 'Ride', placeholder: 'e.g. 2500' },
  swim: { title: 'Swimming', short: 'Swim', placeholder: 'e.g. 50' },
};
