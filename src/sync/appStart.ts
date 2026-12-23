/**
 * What happens when the app opens: sync from the data source, make sure this week's plan
 * exists, apply today's check-in, and keep the daily notifications scheduled.
 */
import { addDays, startOfWeek, todayKey } from '@/domain/dates';
import { adjustToday, ensureWeek, linkActivitiesToSessions, maybeReestimateVdot, refreshWeek } from '@/db/repos/planRepo';
import { ensureNutritionTargets } from '@/db/repos/nutritionRepo';

import { prepareDueReview } from './weeklyReview';
import { backUpIfDue } from './autoBackup';
import { registerBackgroundSync } from './backgroundTask';
import { checkPostSyncCelebrations, seedCelebrationBaselineIfNeeded } from './celebrationEngine';
import { scheduleDailyNotifications } from './digest';
import { backfillRecentGarminFits } from './fitSync';
import { configureNotifications } from './notifications';
import { activeSource, fillMissingRunTimes, syncNow, type SyncResult } from './syncService';
import { publishWidget } from './widget';

let started = false;

export async function onAppStart(): Promise<void> {
  const today = todayKey();
  const weekStart = startOfWeek(today);

  // Cheap, synchronous, must happen before screens render their first frame.
  ensureWeek(weekStart, today);
  ensureNutritionTargets(today);
  adjustToday(today);
  seedCelebrationBaselineIfNeeded(today);

  if (started) return;
  started = true;

  await configureNotifications();
  await registerBackgroundSync();

  if (activeSource()) {
    await syncNow();
    linkActivitiesToSessions(addDays(today, -7), today);
    maybeReestimateVdot(today);
  }
  ensureNutritionTargets(today);
  refreshWeek(startOfWeek(today), today);
  adjustToday(today);
  prepareDueReview();
  checkPostSyncCelebrations(today);
  publishWidget();
  await scheduleDailyNotifications();
  backUpIfDue();
  // Last, because it can take a minute the first time.
  await fillMissingRunTimes();
  await backfillRecentGarminFits(4);
}

/** Lighter refresh when the app returns to the foreground during the day. */
export async function onAppForeground(): Promise<void> {
  const today = todayKey();
  ensureWeek(startOfWeek(today), today);
  adjustToday(today);
  if (activeSource()) {
    await syncNow();
    linkActivitiesToSessions(addDays(today, -7), today);
    void backfillRecentGarminFits(3);
  }
  ensureNutritionTargets(today);
  refreshWeek(startOfWeek(today), today);
  adjustToday(today);
  prepareDueReview();
  checkPostSyncCelebrations(today);
  publishWidget();
  await scheduleDailyNotifications();
  backUpIfDue();
}

/** On-demand pull-to-refresh from the Today tab. */
export async function manualRefreshToday(): Promise<SyncResult> {
  const today = todayKey();
  const weekStart = startOfWeek(today);
  const result = await syncNow();
  if (result.ok) {
    linkActivitiesToSessions(addDays(today, -7), today);
    refreshWeek(weekStart, today);
    adjustToday(today);
    ensureNutritionTargets(today);
    publishWidget();
    checkPostSyncCelebrations(today);
    void backfillRecentGarminFits(3);
  }
  return result;
}
