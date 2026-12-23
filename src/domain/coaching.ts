import { addDays, parseTimeOfDay, todayKey, WEEKDAYS, type DateKey, type Weekday } from './dates';
import { isRun } from './plan/weekBuilder';
import type { PlannedSession } from './plan/types';

export interface ReviewSchedule {
  weeklyReviewDay: Weekday;
  weeklyReviewTime: string;
  weeklyReviewEnabled: boolean;
}

/** Expo weekly triggers number Sunday 1 through Saturday 7. */
export function weeklyTrigger(settings: ReviewSchedule) {
  const minutes = parseTimeOfDay(settings.weeklyReviewTime);
  if (!settings.weeklyReviewEnabled || minutes === null) return null;
  return { weekday: (WEEKDAYS.indexOf(settings.weeklyReviewDay) + 1) % 7 + 1, hour: Math.floor(minutes / 60), minute: minutes % 60 };
}

export function lastReviewDate(settings: ReviewSchedule, now: Date) {
  const trigger = weeklyTrigger(settings);
  if (!trigger) return null;
  const elapsed = (now.getDay() + 1 - trigger.weekday + 7) % 7;
  const before = now.getHours() * 60 + now.getMinutes() < trigger.hour * 60 + trigger.minute;
  return addDays(todayKey(now), -elapsed || (before ? -7 : 0));
}

export function weeklyAdvice(end: DateKey, sessions: PlannedSession[], lowDays: number, runMinutes: number, previousMinutes: number) {
  const past = sessions.filter((s) => s.date >= addDays(end, -6) && s.date <= end);
  const next = sessions.filter((s) => s.date > end && s.date <= addDays(end, 7) && s.status === 'planned');
  const runs = past.filter(isRun);
  const missed = runs.filter((s) => (s.status === 'planned' && s.date < end) || s.status === 'skipped' || s.status === 'dropped');
  const race = next.find((s) => s.sessionType === 'race');
  const quality = next.find((s) => s.sessionType === 'run_quality' && !s.movedFrom && s.detail.kind === 'run' && s.detail.focus !== 'easy');
  const priority = race ?? next.find((s) => s.sessionType === 'run_long') ?? next.find(isRun) ?? next.find((s) => s.sessionType !== 'rest');
  const recovery = lowDays >= 2 || missed.length > 0;
  const change = !race && recovery && quality ? quality.date : null;
  const observation = lowDays >= 2 ? lowDays + ' low-readiness days this week.' :
    missed.length ? missed.length + ' planned run' + (missed.length === 1 ? '' : 's') + ' missed or unlogged.' :
      runs.length ? runs.filter((s) => s.status === 'done').length + ' of ' + runs.length + ' scheduled runs complete.' : 'No running sessions scheduled this week.';
  const focus = race ? 'Keep the days around your race clear.' : change ? 'Replace the next quality workout with an easy run. Keep the rest of the week as planned.' :
    recovery ? 'Keep the recovery days in your plan. Leave missed sessions behind.' :
    priority ? 'Protect time for your next key session.' : 'Choose your available training days for the coming week.';
  return { end, observation, focus, change, priority: priority?.date ?? null, runMinutes: Math.round(runMinutes), previousMinutes: Math.round(previousMinutes) };
}
