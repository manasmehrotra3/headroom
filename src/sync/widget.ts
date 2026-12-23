/**
 * Keeps the home and lock screen widgets in step with the app, on both platforms.
 *
 * The two work differently. The Android widgets read the app's database directly, so they only
 * need telling to draw again. iOS widgets run in their own process and cannot open that database,
 * so the app writes a small JSON snapshot to the App Group they share and asks WidgetKit to redraw.
 *
 * Either way this runs after anything that changes steps, step goal, VO2 max, yearly distance
 * goals, or logged activities.
 */
import { ExtensionStorage } from '@bacons/apple-targets';
import { Platform } from 'react-native';

import { refreshAndroidWidget } from '../../modules/widget-refresh';

import { TUNABLES } from '@/config/tunables';
import { activitiesBetween } from '@/db/repos/activityRepo';
import { loadSettings } from '@/db/repos/profileRepo';
import { getDailyMetrics, vo2PointsBetween } from '@/db/repos/recoveryRepo';
import { addDays, todayKey } from '@/domain/dates';
import { widgetSnapshot } from '@/domain/widget';
import { yearOf, yearStartKey, yearlyGoalsSummary } from '@/domain/yearlyGoals';

/** Must match app.json's ios.entitlements and the widget's Swift code. */
export const APP_GROUP = 'group.com.manasmehrotra.headroom';
/** The key the Swift widgets read. */
export const WIDGET_SNAPSHOT_KEY = 'widget';

export function publishWidget(): void {
  try {
    if (Platform.OS === 'android') {
      refreshAndroidWidget();
      return;
    }
    if (Platform.OS !== 'ios') return;

    const today = todayKey();
    const currentSettings = loadSettings();
    const ytdActivities = activitiesBetween(yearStartKey(yearOf(today)), today);
    const yearlyGoals = yearlyGoalsSummary(
      {
        runM: currentSettings.yearlyRunGoalM ?? null,
        cyclingM: currentSettings.yearlyCyclingGoalM ?? null,
        swimM: currentSettings.yearlySwimGoalM ?? null,
      },
      ytdActivities,
      today,
    );

    const snapshot = widgetSnapshot({
      today,
      stepsToday: getDailyMetrics(today)?.steps ?? null,
      stepGoal: currentSettings.stepGoal,
      vo2Points: vo2PointsBetween(addDays(today, -TUNABLES.vo2.trendWindowDays), today),
      yearlyGoals,
      now: Date.now(),
    });
    // One JSON string rather than separate keys: the storage module saves plain numbers as
    // integers, which would turn a VO2 max of 45.3 into 45.
    new ExtensionStorage(APP_GROUP).set(WIDGET_SNAPSHOT_KEY, JSON.stringify(snapshot));
    ExtensionStorage.reloadWidget();
  } catch {
    // The widget is a nicety; never let it break a sync.
  }
}
