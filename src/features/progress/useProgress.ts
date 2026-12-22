import { useLiveQuery } from 'drizzle-orm/expo-sqlite';

import { db } from '@/db/client';
import { readProgress, type ProgressData } from '@/db/repos/progressRepo';
import { activities, bodyMeasurements, dailyMetrics, foodLogs, nutritionTargets, plannedSessions, profile, workoutLogs } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import type { DateKey } from '@/domain/dates';
import type { ProgressRange } from '@/domain/progress';

/** Progress for a range, re-read only when one of the tables behind it changes (see useDbValue). */
export function useProgress(range: ProgressRange, today: DateKey): ProgressData {
  // One row is enough: these exist for their `updatedAt`, which moves on any change to the table.
  // Sets are only counted once their workout is finished, so workout_logs covers them.
  const stamps = [
    useLiveQuery(db.select({ id: activities.id }).from(activities).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: bodyMeasurements.id }).from(bodyMeasurements).limit(1)).updatedAt,
    useLiveQuery(db.select({ date: dailyMetrics.date }).from(dailyMetrics).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: foodLogs.id }).from(foodLogs).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: nutritionTargets.id }).from(nutritionTargets).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: plannedSessions.id }).from(plannedSessions).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: profile.id }).from(profile).limit(1)).updatedAt,
    useLiveQuery(db.select({ id: workoutLogs.id }).from(workoutLogs).limit(1)).updatedAt,
  ];
  return useDbValue(() => readProgress(range, today), [range, today, ...stamps]);
}
