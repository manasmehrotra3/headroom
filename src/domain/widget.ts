/**
 * What the iOS home and lock screen widgets show, computed here so the widget itself only
 * formats. The Android widgets read the database directly; iOS widgets can't reach the app's
 * database, so the app hands them this small snapshot instead.
 *
 * Keeping the VO2 max trend and yearly goal maths here means iOS uses the same rules as the app
 * rather than duplicating business logic in Swift.
 */
import type { DateKey } from './dates';
import { vo2Summary, type Vo2Point, type Vo2Trend } from './vo2';
import { yearClock, type YearlyGoalSport, type YearlyGoalsSummary } from './yearlyGoals';

export interface WidgetYearlyGoal {
  sport: YearlyGoalSport;
  doneMi: number;
  goalMi: number;
  remainingMi: number;
  /** 0..1 clamped fill ratio. */
  progress: number;
  /** Integer percentage (can exceed 100). */
  percent: number;
  paceDeltaMi: number;
  neededPerWeekMi: number | null;
  hit: boolean;
}

export interface WidgetYearlyGoals {
  year: number;
  dayOfYear: number;
  daysInYear: number;
  elapsedFraction: number;
  items: WidgetYearlyGoal[];
}

export interface WidgetSnapshot {
  steps: number | null;
  stepGoal: number;
  vo2: number | null;
  vo2Change: number | null;
  vo2Trend: Vo2Trend;
  yearlyGoals: WidgetYearlyGoals;
  /** When the numbers were last refreshed, epoch ms. */
  updatedAt: number;
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const round4 = (v: number) => Math.round(v * 10000) / 10000;

export function widgetSnapshot(input: {
  today: DateKey;
  stepsToday: number | null;
  stepGoal: number;
  vo2Points: Vo2Point[];
  yearlyGoals?: YearlyGoalsSummary;
  now: number;
}): WidgetSnapshot {
  const vo2 = vo2Summary(input.vo2Points, input.today);
  const clock = input.yearlyGoals ?? { ...yearClock(input.today), items: [] };
  return {
    // Whole numbers only: the widget decodes steps as an integer.
    steps: input.stepsToday === null ? null : Math.round(input.stepsToday),
    stepGoal: Math.max(1, Math.round(input.stepGoal)),
    vo2: vo2.latest ? round1(vo2.latest.vo2Max) : null,
    vo2Change: vo2.change,
    vo2Trend: vo2.trend,
    yearlyGoals: {
      year: clock.year,
      dayOfYear: clock.dayOfYear,
      daysInYear: clock.daysInYear,
      elapsedFraction: round4(clock.elapsedFraction),
      items: clock.items.map((item) => ({
        sport: item.sport,
        doneMi: round1(item.doneMi),
        goalMi: round1(item.goalMi),
        remainingMi: round1(item.remainingMi),
        progress: round4(item.progress),
        percent: item.percent,
        paceDeltaMi: round1(item.paceDeltaMi),
        neededPerWeekMi: item.neededPerWeekMi === null ? null : round1(item.neededPerWeekMi),
        hit: item.hit,
      })),
    },
    updatedAt: input.now,
  };
}
