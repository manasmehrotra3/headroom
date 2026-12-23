import { asc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { bodyMeasurements, profile } from '@/db/schema';
import { getExercise } from '@/data/exercises';
import { bestTimes } from '@/domain/bestTimes';
import { addDays, startOfYear, type DateKey } from '@/domain/dates';
import { findMilestones } from '@/domain/milestones';
import {
  foodProgress,
  paceTrend,
  progressWindow,
  sportProgress,
  strengthProgress,
  trainingTime,
  vo2Progress,
  weightProgress,
  type ProgressRange,
} from '@/domain/progress';
import { strengthPrs, type SetRecord } from '@/domain/review';
import { weightTrend, type TrendPoint } from '@/domain/weightTrend';

import { activitiesBetween, firstActivityDate } from './activityRepo';
import { foodDaysBetween } from './nutritionRepo';
import { dailyMetricsBetween, vo2PointsBetween } from './recoveryRepo';
import { allDoneSets } from './workoutRepo';

function weightGoal(): { startWeightKg: number | null; goalWeightKg: number | null } {
  const row = db.select({ startWeightKg: profile.startWeightKg, goalWeightKg: profile.goalWeightKg }).from(profile).where(eq(profile.id, 1)).get();
  return row ?? { startWeightKg: null, goalWeightKg: null };
}

/** Every weigh-in with its 7-day average. */
function allWeights(from?: DateKey): TrendPoint[] {
  const rows = db.select({ date: bodyMeasurements.date, weightKg: bodyMeasurements.weightKg }).from(bodyMeasurements).orderBy(asc(bodyMeasurements.measuredAt)).all();
  return weightTrend(rows.filter((r) => !from || r.date >= from).flatMap((r) => (r.weightKg === null ? [] : [{ date: r.date, weightKg: r.weightKg }])));
}

function strengthSets(): SetRecord[] {
  return allDoneSets().map(({ set, date }) => ({ exerciseId: set.exerciseId, date, weightKg: set.weightKg, reps: set.reps }));
}

/** Everything the Progress tab and its detail screens show for one range. */
export function readProgress(range: ProgressRange, today: DateKey) {
  const window = progressWindow(range, today);
  const activities = activitiesBetween(window.previous.from, today);
  const historyStart = firstActivityDate();

  const { goalWeightKg } = weightGoal();
  const sets = strengthSets().filter((s) => range !== 'YTD' || s.date >= window.from);

  // Today's food is still being eaten, so the food window ends yesterday.
  const foodWindow = range === 'YTD' ? window : progressWindow(range, addDays(today, -1));

  return {
    window,
    training: trainingTime(activities, window, historyStart),
    run: sportProgress(activities, 'run', window, historyStart),
    cycling: sportProgress(activities, 'cycling', window, historyStart),
    swim: sportProgress(activities, 'swim', window, historyStart),
    pace: paceTrend(activities, window),
    bestTimes: bestTimes(activities, window),
    vo2: vo2Progress(vo2PointsBetween(window.from, today), window),
    weight: weightProgress(allWeights(range === 'YTD' ? window.from : undefined), goalWeightKg, window),
    goalWeightKg,
    strength: strengthProgress(sets, window),
    strengthPrs: strengthPrs(sets, window.from, today),
    food: foodProgress(foodDaysBetween(foodWindow.previous.from, foodWindow.to), foodWindow),
  };
}

export type ProgressData = ReturnType<typeof readProgress>;

/** Before any possible record, to read a table's whole history. */
const BEGINNING: DateKey = '1970-01-01';

export function readMilestones(today: DateKey, ytd = false) {
  const from = ytd ? startOfYear(today) : BEGINNING;
  const metrics = dailyMetricsBetween(from, today);
  const weight = allWeights(from).filter((w) => w.date <= today);
  const goal = weightGoal();
  return findMilestones({
    activities: activitiesBetween(from, today),
    weight,
    startWeightKg: ytd ? weight[0]?.weightKg ?? null : goal.startWeightKg,
    goalWeightKg: goal.goalWeightKg,
    vo2: metrics.flatMap((m) => (m.vo2Max === null ? [] : [{ date: m.date, vo2Max: m.vo2Max }])),
    steps: metrics.flatMap((m) => (m.steps === null ? [] : [{ date: m.date, value: m.steps }])),
    lifts: strengthPrs(strengthSets().filter((s) => s.date >= from), from, today).map((pr) => ({ ...pr, name: getExercise(pr.exerciseId).name })),
    food: foodDaysBetween(from, ytd ? today : addDays(today, -1)),
  });
}
