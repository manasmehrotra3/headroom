/**
 * Orchestrates celebration detection against SQLite state and dispatches events to the global UI host.
 * Seen keys and the user's enabled toggle live in `sync_state` so they persist across restarts
 * and travel with local backups automatically.
 */
import { asc, eq } from 'drizzle-orm';

import { db } from '@/db/client';
import { activitiesBetween } from '@/db/repos/activityRepo';
import { dayTargets, totalsOn } from '@/db/repos/nutritionRepo';
import { loadProfile, loadSettings } from '@/db/repos/profileRepo';
import { readMilestones } from '@/db/repos/progressRepo';
import { getDailyMetrics } from '@/db/repos/recoveryRepo';
import { bodyMeasurements, syncState } from '@/db/schema';
import {
  collectBaselineSeenKeys,
  detectFoodCelebration,
  detectMilestoneCelebrations,
  detectStepGoalCelebration,
  detectWeightCelebration,
  previewCelebrationEvent,
  type CelebrationEvent,
} from '@/domain/celebrations';
import { todayKey, type DateKey } from '@/domain/dates';
import { weightTrend } from '@/domain/weightTrend';
import { showCelebrations } from '@/stores/celebrations';

export const CELEBRATIONS_ENABLED_KEY = 'celebrationsEnabled';
const SEEN_KEYS_KEY = 'celebrationsSeenV1';
const BASELINE_SEEDED_KEY = 'celebrationsBaselineV1';
const BEGINNING: DateKey = '1970-01-01';
const MAX_SEEN_KEYS = 400;

function readStateValue(key: string): string | null {
  return db.select().from(syncState).where(eq(syncState.key, key)).get()?.value ?? null;
}

function writeStateValue(key: string, value: string): void {
  db.insert(syncState).values({ key, value }).onConflictDoUpdate({ target: syncState.key, set: { value } }).run();
}

export function areCelebrationsEnabled(): boolean {
  return readStateValue(CELEBRATIONS_ENABLED_KEY) !== '0';
}

export function setCelebrationsEnabled(enabled: boolean): void {
  writeStateValue(CELEBRATIONS_ENABLED_KEY, enabled ? '1' : '0');
}

function loadSeenKeys(): Set<string> {
  const raw = readStateValue(SEEN_KEYS_KEY);
  if (!raw) return new Set();
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((k): k is string => typeof k === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenKeys(seen: Set<string>, additions: readonly string[]): void {
  if (additions.length === 0) return;
  for (const key of additions) seen.add(key);
  const list = [...seen];
  const trimmed = list.length > MAX_SEEN_KEYS ? list.slice(list.length - MAX_SEEN_KEYS) : list;
  writeStateValue(SEEN_KEYS_KEY, JSON.stringify(trimmed));
}

function allWeightTrendPoints() {
  const rows = db
    .select({ date: bodyMeasurements.date, weightKg: bodyMeasurements.weightKg })
    .from(bodyMeasurements)
    .orderBy(asc(bodyMeasurements.measuredAt))
    .all();
  return weightTrend(rows.flatMap((r) => (r.weightKg === null ? [] : [{ date: r.date, weightKg: r.weightKg }])));
}

/**
 * Seeds already-reached milestones, weight marks, and today's goals once on first upgrade so
 * existing users are not flooded with historical achievements on launch.
 */
export function seedCelebrationBaselineIfNeeded(today: DateKey = todayKey()): void {
  if (readStateValue(BASELINE_SEEDED_KEY) === '1') return;
  try {
    const profile = loadProfile();
    const settingsRow = loadSettings();
    const { reached } = readMilestones(today);
    const points = allWeightTrendPoints();
    const todayTargets = dayTargets(today);
    const todayFood = totalsOn(today);
    const metrics = getDailyMetrics(today);

    const baseline = collectBaselineSeenKeys({
      reached,
      points,
      startWeightKg: profile?.startWeightKg ?? null,
      goalWeightKg: profile?.goalWeightKg ?? null,
      today,
      todayFood,
      todayTargets,
      todaySteps: metrics?.steps ?? null,
      stepGoal: settingsRow?.stepGoal ?? 8000,
    });
    const seen = loadSeenKeys();
    saveSeenKeys(seen, baseline);
    writeStateValue(BASELINE_SEEDED_KEY, '1');
  } catch {
    // Non-critical: never block app startup.
  }
}

/** Checks today's protein and calorie targets right after any food log mutation. */
export function checkFoodCelebrations(date: DateKey = todayKey()): void {
  try {
    const today = todayKey();
    if (date !== today) return;
    seedCelebrationBaselineIfNeeded(today);
    if (!areCelebrationsEnabled()) return;

    const seen = loadSeenKeys();
    const result = detectFoodCelebration({
      date,
      today,
      totals: totalsOn(date),
      targets: dayTargets(date),
      seen,
    });
    if (!result.event) return;
    saveSeenKeys(seen, result.markSeen);
    showCelebrations([result.event]);
  } catch {
    // Never interrupt food logging.
  }
}

/** Checks weight drops, 7-day trend lows, 5 lb marks, and goal weight right after a weigh-in. */
export function checkWeightCelebrations(today: DateKey = todayKey()): void {
  try {
    seedCelebrationBaselineIfNeeded(today);
    if (!areCelebrationsEnabled()) return;

    const profile = loadProfile();
    const seen = loadSeenKeys();
    const result = detectWeightCelebration({
      points: allWeightTrendPoints(),
      startWeightKg: profile?.startWeightKg ?? null,
      goalWeightKg: profile?.goalWeightKg ?? null,
      today,
      seen,
    });
    if (!result.event) return;
    saveSeenKeys(seen, result.markSeen);
    showCelebrations([result.event]);
  } catch {
    // Never interrupt weigh-in logging.
  }
}

/**
 * Checks running PBs (1K, Mile, 5K, 10K, Half, Marathon), strength PRs, synced weight drops,
 * and daily step goals after a foreground sync, manual activity log, FIT import, or workout finish.
 */
export function checkPostSyncCelebrations(today: DateKey = todayKey()): void {
  try {
    seedCelebrationBaselineIfNeeded(today);
    if (!areCelebrationsEnabled()) return;

    const seen = loadSeenKeys();
    const events: CelebrationEvent[] = [];
    const newlySeen: string[] = [];

    const { reached } = readMilestones(today);
    const milestonesRes = detectMilestoneCelebrations({
      reached,
      activities: activitiesBetween(BEGINNING, today),
      today,
      seen,
    });
    events.push(...milestonesRes.events);
    newlySeen.push(...milestonesRes.markSeen);

    const profile = loadProfile();
    const weightRes = detectWeightCelebration({
      points: allWeightTrendPoints(),
      startWeightKg: profile?.startWeightKg ?? null,
      goalWeightKg: profile?.goalWeightKg ?? null,
      today,
      seen,
    });
    if (weightRes.event) {
      events.push(weightRes.event);
      newlySeen.push(...weightRes.markSeen);
    }

    const settingsRow = loadSettings();
    const metrics = getDailyMetrics(today);
    const stepRes = detectStepGoalCelebration({
      date: today,
      today,
      steps: metrics?.steps ?? null,
      stepGoal: settingsRow?.stepGoal ?? 8000,
      seen,
    });
    if (stepRes.event) {
      events.push(stepRes.event);
      newlySeen.push(...stepRes.markSeen);
    }

    if (events.length === 0) return;
    saveSeenKeys(seen, newlySeen);
    showCelebrations(events);
  } catch {
    // Never interrupt sync or workout save.
  }
}

/** Launches a sample 5K PB celebration sheet so the user can preview animations from Settings. */
export function triggerCelebrationPreview(): void {
  showCelebrations([previewCelebrationEvent()]);
}
