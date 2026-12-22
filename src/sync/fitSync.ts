/**
 * Orchestrates Garmin FIT file downloads (via the Personal API) and local `.fit` / `.zip`
 * imports, parsing them into `activities.fit_detail` and refreshing run best efforts.
 */
import { desc, eq } from 'drizzle-orm';
import { File } from 'expo-file-system';

import { db } from '@/db/client';
import { upsertActivity } from '@/db/repos/activityRepo';
import { linkActivitiesToSessions } from '@/db/repos/planRepo';
import { loadProfile, loadSettings } from '@/db/repos/profileRepo';
import { getDailyMetrics } from '@/db/repos/recoveryRepo';
import { activities } from '@/db/schema';
import { ageInYear, toDateKey } from '@/domain/dates';
import { parseFitFile } from '@/domain/fit/parser';
import { mergeFitDetail } from '@/domain/fit/types';
import { estimateMaxHr, estimateRpeFromHr, trimp } from '@/domain/load';
import { downloadGarminActivityFit, garminActivityIdFromExternal } from '@/sources/garminApi';
import { TUNABLES } from '@/config/tunables';

import { dedupeRange, recomputeRange } from './syncService';

function userMaxHr(): number {
  const profile = loadProfile();
  return profile?.maxHr ?? estimateMaxHr(profile ? ageInYear(profile.birthYear) : 35);
}

/** Downloads and attaches FIT details for one synced Garmin activity. */
export async function fetchFitForActivity(activityId: number): Promise<{ ok: boolean; message: string }> {
  const row = db.select().from(activities).where(eq(activities.id, activityId)).get();
  if (!row) return { ok: false, message: 'Activity not found.' };

  const garminId = garminActivityIdFromExternal(row.externalId);
  if (garminId === null) {
    return { ok: false, message: 'This session was not synced from Garmin direct. You can still attach a .fit file manually.' };
  }

  try {
    const bytes = await downloadGarminActivityFit(garminId);
    const parsed = parseFitFile(bytes, { source: 'garmin_api', maxHr: userMaxHr() });
    const merged = mergeFitDetail(row.fitDetail, parsed.detail);
    db.update(activities)
      .set({
        fitDetail: merged,
        ...(parsed.bestEfforts && !row.bestEfforts ? { bestEfforts: parsed.bestEfforts } : {}),
      })
      .where(eq(activities.id, activityId))
      .run();
    return {
      ok: true,
      message: `Loaded ${parsed.detail.laps.length} lap${parsed.detail.laps.length === 1 ? '' : 's'} and ${parsed.detail.samples.length} data points.`,
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Quietly fetches FIT details for the most recent Garmin direct activities that do not have
 * them yet. Capped to a small batch per sync so normal sync stays fast and gentle on rate limits.
 */
export async function backfillRecentGarminFits(limit = 5): Promise<number> {
  if (loadSettings().dataSource !== 'garmin_api') return 0;
  const candidates = db
    .select({ id: activities.id, externalId: activities.externalId, fitDetail: activities.fitDetail })
    .from(activities)
    .orderBy(desc(activities.startedAt))
    .limit(25)
    .all()
    .filter(
      (r) =>
        garminActivityIdFromExternal(r.externalId) !== null &&
        r.fitDetail?.source !== 'garmin_api' &&
        r.fitDetail?.source !== 'import',
    )
    .slice(0, limit);

  let loaded = 0;
  for (const c of candidates) {
    const res = await fetchFitForActivity(c.id);
    if (res.ok) loaded += 1;
    else break; // Stop early if offline or rate-limited.
  }
  return loaded;
}

/**
 * Reads a local `.fit` or `.zip` file chosen by the user.
 * - If `attachToActivityId` is given, attaches the parsed FIT detail to that existing session.
 * - Otherwise, creates (or updates) an activity from the FIT file's summary and recomputes the day.
 */
export async function importFitFromUri(
  uri: string,
  attachToActivityId?: number,
): Promise<{ ok: boolean; message: string; activityId?: number }> {
  try {
    const file = new File(uri);
    const bytes = await file.bytes();
    const maxHr = userMaxHr();
    const parsed = parseFitFile(bytes, { source: 'import', maxHr });

    if (attachToActivityId !== undefined) {
      const existing = db.select().from(activities).where(eq(activities.id, attachToActivityId)).get();
      if (!existing) return { ok: false, message: 'Activity not found.' };
      const merged = mergeFitDetail(existing.fitDetail, parsed.detail);
      db.update(activities)
        .set({
          fitDetail: merged,
          ...(parsed.bestEfforts && !existing.bestEfforts ? { bestEfforts: parsed.bestEfforts } : {}),
        })
        .where(eq(activities.id, attachToActivityId))
        .run();
      return { ok: true, message: 'FIT file attached.', activityId: attachToActivityId };
    }

    if (!parsed.summary) {
      return { ok: false, message: 'The FIT file had no session start time or duration.' };
    }

    const s = parsed.summary;
    const profile = loadProfile();
    const date = toDateKey(new Date(s.startMs));
    const restingHr = getDailyMetrics(date)?.restingHr ?? null;
    const estimated = estimateRpeFromHr(s.avgHr, restingHr, maxHr);
    const rpe = estimated ?? TUNABLES.load.defaultRpe[s.type];

    const id = upsertActivity({
      source: 'manual',
      externalId: `fit:${s.startMs}:${s.durationSec}`,
      type: s.type,
      title: s.title,
      startedAt: new Date(s.startMs),
      endedAt: new Date(s.endMs),
      distanceM: s.distanceM,
      avgHr: s.avgHr,
      maxHr: s.maxHr,
      activeKcal: s.activeKcal,
      bestEfforts: parsed.bestEfforts,
      fitDetail: parsed.detail,
      rpe,
      rpeEstimated: true,
      trimp:
        s.type === 'run' && s.avgHr !== null && restingHr !== null
          ? trimp(s.durationSec, s.avgHr, restingHr, maxHr, profile?.sex ?? 'male')
          : null,
    });

    dedupeRange(date, date);
    recomputeRange(date, date);
    linkActivitiesToSessions(date, date);
    return {
      ok: true,
      message: `Imported ${s.title} (${Math.round(s.durationSec / 60)} min, ${parsed.detail.laps.length} laps).`,
      activityId: id,
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}
