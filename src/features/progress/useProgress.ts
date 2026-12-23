import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { db } from '@/db/client';
import { readMilestones, readProgress, type ProgressData } from '@/db/repos/progressRepo';
import { activities, bodyMeasurements, dailyMetrics, foodLogs, nutritionTargets, plannedSessions, profile, workoutLogs } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import type { DateKey } from '@/domain/dates';
import type { ProgressRange } from '@/domain/progress';

/** Changes whenever any table behind the Progress screens does (see useDbValue). */
function useProgressStamps(): readonly unknown[] {
  // One row is enough: these exist for their `updatedAt`, which moves on any change to the table.
  // Sets are only counted once their workout is finished, so workout_logs covers them.
  return [
    useLiveQuery(db.select({ id: activities.id }).from(activities).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: bodyMeasurements.id }).from(bodyMeasurements).limit(1)).updatedAt,
    useLiveQuery(db.select({ date: dailyMetrics.date }).from(dailyMetrics).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: foodLogs.id }).from(foodLogs).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: nutritionTargets.id }).from(nutritionTargets).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: plannedSessions.id }).from(plannedSessions).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: profile.id }).from(profile).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: workoutLogs.id }).from(workoutLogs).limit(1)).updatedAt,
  ];
}

/** Progress for a range, re-read only when something behind it changes. */
export function useProgress(range: ProgressRange, today: DateKey): ProgressData {
  return useDbValue(() => readProgress(range, today), [range, today, ...useProgressStamps()]);
}

/** Milestones over all history, re-read only when something behind them changes. */
export function useMilestones(today: DateKey, ytd = false): ReturnType<typeof readMilestones> {
  return useDbValue(() => readMilestones(today, ytd), [today, ytd, ...useProgressStamps()]);
}
