import { and, eq, gte, isNull, lte } from 'drizzle-orm';

import { TUNABLES } from '@/config/tunables';
import { db } from '@/db/client';
import { activities } from '@/db/schema';
import { ensureWeek, weekSessions } from '@/db/repos/planRepo';
import { loadSettings } from '@/db/repos/profileRepo';
import { dailyMetricsBetween } from '@/db/repos/recoveryRepo';
import { lastReviewDate, weeklyAdvice } from '@/domain/coaching';
import { addDays, startOfWeek, todayKey, type DateKey } from '@/domain/dates';

import { getSyncValue, setSyncValue } from './syncService';

export const SNAPSHOT = 'weeklyReviewSnapshot';
export const SCHEDULE_START = 'weeklyReviewStart';

export function reviewAdvice(end: DateKey) {
  const from = addDays(end, -6);
  const start = startOfWeek(end);
  const sessions = [-7, 0, 7].flatMap((offset) => weekSessions(addDays(start, offset)));
  const lowDays = dailyMetricsBetween(from, end).filter((d) => d.readiness !== null && d.readiness < TUNABLES.readiness.moderate).length;
  const runs = db.select({ date: activities.date, durationSec: activities.durationSec }).from(activities).where(
    and(isNull(activities.duplicateOf), eq(activities.type, 'run'), gte(activities.date, addDays(end, -13)), lte(activities.date, end)),
  ).all();
  const minutes = (current: boolean) => runs.reduce((n, a) => n + ((a.date >= from) === current ? a.durationSec / 60 : 0), 0);
  return weeklyAdvice(end, sessions, lowDays, minutes(true), minutes(false));
}

// Native notifications deliver the reminder. JS computes once when active, on a background
// opportunity, or on the next open after the scheduled time, even if permission was denied.
export function prepareDueReview(now = new Date()) {
  const prefs = loadSettings();
  const end = lastReviewDate(prefs, now);
  if (!end) return;
  const due = end + 'T' + prefs.weeklyReviewTime;
  if (due < (getSyncValue(SCHEDULE_START) ?? '') || getSyncValue('weeklyReviewPrepared') === due) return;
  const today = todayKey(now);
  ensureWeek(startOfWeek(today), today);
  ensureWeek(startOfWeek(addDays(end, 7)), today);
  setSyncValue(SNAPSHOT, JSON.stringify(reviewAdvice(end)));
  setSyncValue('weeklyReviewPrepared', due);
}
