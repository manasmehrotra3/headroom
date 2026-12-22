/**
 * Pulls data from the active source (the phone's health store, Garmin directly, or demo data) into the database, then
 * recomputes the daily numbers: sleep score, readiness, training load.
 * Runs when the app opens and from the background task before the morning digest.
 */
import { and, eq, gte, lte, ne } from 'drizzle-orm';
import { Platform } from 'react-native';

import { TUNABLES } from '@/config/tunables';
import { db } from '@/db/client';
import { activitiesBetween, firstActivityDate, upsertActivity } from '@/db/repos/activityRepo';
import { linkActivitiesToSessions } from '@/db/repos/planRepo';
import { loadProfile, loadSettings } from '@/db/repos/profileRepo';
import { dailyMetricsBetween, getCheckin, getDailyMetrics, sleepBetween, upsertDailyMetrics, upsertSleep } from '@/db/repos/recoveryRepo';
import { activities, bodyMeasurements, sleepSessions, syncState } from '@/db/schema';
import { runsWithoutTimes } from '@/domain/bestTimes';
import { addDays, ageInYear, toDateKey, todayKey, type DateKey } from '@/domain/dates';
import { findDuplicates } from '@/domain/dedupe';
import { dailyLoads, estimateMaxHr, estimateRpeFromHr, loadSummary, trimp } from '@/domain/load';
import { mean, median, readiness } from '@/domain/readiness';
import { pickMainSleep, sleepScore, sleepTimingBaseline } from '@/domain/sleepScore';
import { appleHealthSource } from '@/sources/appleHealth';
import { garminApiSource } from '@/sources/garminApi';
import { healthConnectSource } from '@/sources/healthConnect';

import { publishWidget } from './widget';
import { mockSource } from '@/sources/mock';
import type { ActivitySource, SourceData } from '@/sources/types';

const LAST_SYNC_KEY = 'lastSyncMs';
export const LAST_ERROR_KEY = 'lastSyncError';
/** The day the Garmin key stops working, "YYYY-MM-DD". Not a secret, unlike the key itself. */
export const GARMIN_KEY_EXPIRES_KEY = 'garminKeyExpires';

/** Set once the past year's runs and telemetry have been read from Garmin. Renamed when new fields are added, so it backfills once. */
const RUN_TIMES_KEY = 'garminTelemetryFilledV2';

export function getSyncValue(key: string): string | null {
  return db.select().from(syncState).where(eq(syncState.key, key)).get()?.value ?? null;
}

export function setSyncValue(key: string, value: string): void {
  db.insert(syncState).values({ key, value }).onConflictDoUpdate({ target: syncState.key, set: { value } }).run();
}

export function lastSyncAt(): Date | null {
  const value = getSyncValue(LAST_SYNC_KEY);
  return value ? new Date(Number(value)) : null;
}

/** Why the last sync failed, or null if it worked. Shown on Today, since most syncs run unattended. */
export function lastSyncError(): string | null {
  return getSyncValue(LAST_ERROR_KEY) || null;
}

export function activeSource(): ActivitySource | null {
  const settings = loadSettings();
  if (settings.dataSource === 'mock') return mockSource;
  // Whether a key is saved is only known by asking secure storage, so a missing key shows up as a failed sync.
  if (settings.dataSource === 'garmin_api') return garminApiSource;
  // "health_connect" means the phone's own store: Health Connect on Android, Apple Health on iOS.
  if (!settings.healthConnectConnected) return null;
  return Platform.OS === 'ios' ? appleHealthSource : healthConnectSource;
}

export interface SyncResult {
  ok: boolean;
  message: string;
  activities: number;
  sleep: number;
}

/**
 * Full sync: read, store, dedupe, recompute. Safe to call often; reads overlap the last sync.
 * `fromMsOverride` forces a wider window than the usual overlap, which is what the backfill uses.
 */
export async function syncNow(source: ActivitySource | null = activeSource(), fromMsOverride?: number): Promise<SyncResult> {
  if (!source) return { ok: false, message: 'No data source connected.', activities: 0, sleep: 0 };

  const now = Date.now();
  const last = lastSyncAt();
  const usual = last ? last.getTime() - TUNABLES.sync.overlapDays * 86400000 : now - TUNABLES.sync.initialDays * 86400000;
  const fromMs = fromMsOverride === undefined ? usual : Math.min(usual, fromMsOverride);

  let data: SourceData;
  try {
    data = await source.read(fromMs, now);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    setSyncValue(LAST_ERROR_KEY, message);
    return { ok: false, message, activities: 0, sleep: 0 };
  }

  setSyncValue(LAST_ERROR_KEY, '');
  storeSourceData(source, data);
  const fromDate = toDateKey(new Date(fromMs));
  const toDate = todayKey();
  dedupeRange(fromDate, toDate);
  recomputeRange(fromDate, toDate);
  linkActivitiesToSessions(fromDate, toDate);
  setSyncValue(LAST_SYNC_KEY, String(now));
  publishWidget();
  return { ok: true, message: `Synced ${data.activities.length} activities and ${data.sleep.length} nights.`, activities: data.activities.length, sleep: data.sleep.length };
}

/**
 * Re-reads as far back as Health Connect will allow instead of the usual few days of overlap.
 *
 * Two reasons to run it: an update added a new metric (VO2 max, say) and its history would
 * otherwise start from today, or you have just connected Garmin and want whatever history it
 * backfilled. Reading past the oldest record simply returns nothing, and everything upserts by
 * record id, so this is safe to run more than once.
 */
export async function backfillSync(source: ActivitySource | null = activeSource()): Promise<SyncResult> {
  return syncNow(source, Date.now() - TUNABLES.sync.backfillDays * 86400000);
}

/**
 * Garmin's fastest splits only arrive with a fresh read, so runs synced before the app kept them
 * have none. This reads the past year again, once, after an update or after restoring an older
 * backup. A failed read is tried again the next time the app opens.
 */
export async function fillMissingRunTimes(): Promise<void> {
  if (loadSettings().dataSource !== 'garmin_api' || getSyncValue(RUN_TIMES_KEY)) return;
  const today = todayKey();
  const window = { from: addDays(today, -TUNABLES.sync.backfillDays), to: today };
  const list = activitiesBetween(window.from, window.to);
  const missingTelemetry = list.some((a) => a.source === 'garmin_api' && !a.fitDetail);
  if ((runsWithoutTimes(list, window) > 0 || missingTelemetry) && !(await backfillSync()).ok) return;
  setSyncValue(RUN_TIMES_KEY, today);
}

function storeSourceData(source: ActivitySource, data: SourceData): void {
  const profile = loadProfile();
  const maxHr = profile?.maxHr ?? estimateMaxHr(profile ? ageInYear(profile.birthYear) : 35);
  const sex = profile?.sex ?? 'male';

  for (const a of data.activities) {
    const date = toDateKey(new Date(a.startMs));
    const restingHr = getDailyMetrics(date)?.restingHr ?? data.daily.find((d) => d.date === date)?.restingHr ?? null;
    const estimated = estimateRpeFromHr(a.avgHr, restingHr, maxHr);
    const rpe = estimated ?? TUNABLES.load.defaultRpe[a.type];
    const durationSec = (a.endMs - a.startMs) / 1000;
    upsertActivity({
      source: source.id,
      externalId: a.externalId,
      type: a.type,
      title: a.title,
      startedAt: new Date(a.startMs),
      endedAt: new Date(a.endMs),
      distanceM: a.distanceM,
      avgHr: a.avgHr,
      maxHr: a.maxHr,
      activeKcal: a.activeKcal,
      bestEfforts: a.bestEfforts ?? null,
      fitDetail: a.fitDetail ?? null,
      rpe,
      rpeEstimated: true,
      trimp: a.type === 'run' && a.avgHr !== null && restingHr !== null ? trimp(durationSec, a.avgHr, restingHr, maxHr, sex) : null,
    });
  }

  for (const s of data.sleep) {
    const sleepDate = toDateKey(new Date(s.endMs));
    // After a change of source the same night arrives again under a different id, the way a
    // weigh-in does below. Both copies would then sit in the table and compete in pickMainSleep,
    // and the older one wins ties, so the night keeps being scored from the source you left.
    // The source being read now is the one you chose, so its copy replaces any other source's.
    db.delete(sleepSessions).where(and(eq(sleepSessions.date, sleepDate), ne(sleepSessions.source, source.id))).run();
    upsertSleep({
      date: sleepDate,
      externalId: s.externalId,
      source: source.id,
      startedAt: new Date(s.startMs),
      endedAt: new Date(s.endMs),
      stages: s.stages,
      sourceScore: s.score,
    });
  }

  for (const d of data.daily) {
    upsertDailyMetrics(d.date, { restingHr: d.restingHr, hrvRmssd: d.hrvRmssd, steps: d.steps, activeKcal: d.activeKcal, ...(d.vo2Max === null ? {} : { vo2Max: d.vo2Max }) });
  }

  // Weigh-ins remember where they came from; demo weigh-ins file as Health Connect as before.
  const weightSource = source.id === 'apple_health' || source.id === 'garmin_api' ? source.id : ('health_connect' as const);
  for (const w of data.weights) {
    const measuredAt = new Date(w.ms);
    // After a change of source the same weigh-in arrives again under a different id. Keep the first copy.
    const twin = db
      .select({ externalId: bodyMeasurements.externalId })
      .from(bodyMeasurements)
      .where(and(gte(bodyMeasurements.measuredAt, new Date(w.ms - 60000)), lte(bodyMeasurements.measuredAt, new Date(w.ms + 60000))))
      .all()
      .find((row) => row.externalId !== null && row.externalId !== w.externalId);
    if (twin) continue;
    const row = { date: toDateKey(measuredAt), measuredAt, weightKg: w.kg, source: weightSource, externalId: w.externalId };
    db.insert(bodyMeasurements).values(row).onConflictDoUpdate({ target: bodyMeasurements.externalId, set: row }).run();
  }
}

/** Marks activities that describe the same session (watch recording + app workout, etc). */
export function dedupeRange(from: DateKey, to: DateKey): void {
  const rows = activitiesBetween(from, to);
  const dupes = findDuplicates(rows.map((r) => ({ id: r.id, startedAt: r.startedAt.getTime(), durationSec: r.durationSec, type: r.type, source: r.source })));
  for (const row of rows) {
    const keep = dupes.get(row.id) ?? null;
    if (row.duplicateOf !== keep) db.update(activities).set({ duplicateOf: keep }).where(eq(activities.id, row.id)).run();
  }
}

export function recomputeRange(from: DateKey, to: DateKey): void {
  for (let date = from; date <= to; date = addDays(date, 1)) recomputeDay(date);
}

/** Sleep score, readiness and load for one day, from whatever data exists. */
export function recomputeDay(date: DateKey): void {
  const profile = loadProfile();
  const t = TUNABLES;

  // Sleep: main sleep ending on this date, consistency vs the previous 7 nights.
  const nights = sleepBetween(addDays(date, -t.sleep.consistencyBaselineDays), date).map((s) => ({
    date: s.date,
    startMs: s.startedAt.getTime(),
    endMs: s.endedAt.getTime(),
    stages: s.stages,
    sourceScore: s.sourceScore,
  }));
  const main = pickMainSleep(nights.filter((n) => n.date === date));
  const baseline = sleepTimingBaseline(nights.filter((n) => n.date !== date));
  const sleep = main ? sleepScore(main, profile?.sleepTargetMin ?? t.defaults.sleepTargetMin, baseline, main.sourceScore) : null;

  // Readiness: today's signals vs baselines that exclude today.
  const today = getDailyMetrics(date);
  const rhrHistory = dailyMetricsBetween(addDays(date, -t.readiness.restingHrBaselineDays), addDays(date, -1))
    .map((m) => m.restingHr)
    .filter((v): v is number => v !== null);
  const hrvHistory = dailyMetricsBetween(addDays(date, -t.readiness.hrvBaselineDays), addDays(date, -1))
    .map((m) => m.hrvRmssd)
    .filter((v): v is number => v !== null);
  const checkin = getCheckin(date);
  const ready = readiness({
    sleepScore: sleep?.score ?? null,
    restingHr: today?.restingHr ?? null,
    restingHrBaseline: median(rhrHistory),
    hrvRmssd: today?.hrvRmssd ?? null,
    hrvBaseline: mean(hrvHistory),
    checkin: checkin ? { energy: checkin.energy, soreness: checkin.soreness } : null,
  });

  // Load: ACWR from every non-duplicate activity in the last 28 days.
  const loads = dailyLoads(activitiesBetween(addDays(date, -t.load.chronicDays), date));
  const load = loadSummary(loads, date, firstActivityDate());

  upsertDailyMetrics(date, {
    sleepScore: sleep?.score ?? null,
    sleepBreakdown: sleep ? { ...sleep } : null,
    readiness: ready.score,
    readinessBreakdown: { band: ready.band, components: ready.components },
    acuteLoad: load.acute,
    chronicLoad: load.chronic,
    acwr: load.acwr,
    computedAt: new Date(),
  });
}

/** Activities in a range still counted (not duplicates). */
export function countedActivities(from: DateKey, to: DateKey) {
  return db
    .select()
    .from(activities)
    .where(and(gte(activities.date, from), lte(activities.date, to)))
    .all()
    .filter((a) => a.duplicateOf === null);
}
