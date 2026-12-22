import { asc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { bodyMeasurements, profile } from '@/db/schema';
import { addDays, type DateKey } from '@/domain/dates';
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
import { weightTrend } from '@/domain/weightTrend';

import { activitiesBetween, firstActivityDate } from './activityRepo';
import { foodDaysBetween } from './nutritionRepo';
import { vo2PointsBetween } from './recoveryRepo';
import { allDoneSets } from './workoutRepo';

/** Everything the Progress tab and its detail screens show for one range. */
export function readProgress(range: ProgressRange, today: DateKey) {
  const window = progressWindow(range, today);
  const activities = activitiesBetween(window.previous.from, today);
  const historyStart = firstActivityDate();

  const goalWeightKg = db.select({ goal: profile.goalWeightKg }).from(profile).where(eq(profile.id, 1)).get()?.goal ?? null;
  const weighIns = db
    .select({ date: bodyMeasurements.date, weightKg: bodyMeasurements.weightKg })
    .from(bodyMeasurements)
    .orderBy(asc(bodyMeasurements.measuredAt))
    .all()
    .flatMap((r) => (r.weightKg === null ? [] : [{ date: r.date, weightKg: r.weightKg }]));

  const sets: SetRecord[] = allDoneSets().map(({ set, date }) => ({ exerciseId: set.exerciseId, date, weightKg: set.weightKg, reps: set.reps }));

  // Today's food is still being eaten, so the food window ends yesterday.
  const foodWindow = progressWindow(range, addDays(today, -1));

  return {
    window,
    training: trainingTime(activities, window, historyStart),
    run: sportProgress(activities, 'run', window, historyStart),
    cycling: sportProgress(activities, 'cycling', window, historyStart),
    swim: sportProgress(activities, 'swim', window, historyStart),
    pace: paceTrend(activities, window),
    vo2: vo2Progress(vo2PointsBetween(window.from, today), window),
    weight: weightProgress(weightTrend(weighIns), goalWeightKg, window),
    goalWeightKg,
    strength: strengthProgress(sets, window),
    strengthPrs: strengthPrs(sets, window.from, today),
    food: foodProgress(foodDaysBetween(foodWindow.previous.from, foodWindow.to), foodWindow),
  };
}

export type ProgressData = ReturnType<typeof readProgress>;
