import type { PlannedSession } from './plan/types';

/** Display strings shared by RemoteViews and WidgetKit. Don't expose check-in notes. */
export function todayWidget(session: PlannedSession | undefined, readiness: number | null) {
  const score = readiness === null ? 'Readiness —' : 'Readiness ' + readiness;
  const inactive = { skipped: 'Skipped', dropped: 'Dropped', sick: 'Sick day', travel: 'Travel day' };
  if (!session) return { kind: 'rest', title: 'No plan', detail: 'Open Headroom', minutes: null, score };
  const { detail, sessionType, status, variant, targetMin } = session;
  if (status !== 'planned' && status !== 'done') {
    return { kind: 'rest', title: inactive[status], detail: 'No workout due', minutes: null, score };
  }
  let title: string;
  let hint = '';
  switch (detail.kind) {
    case 'race': title = 'Race day'; hint = detail.race.name; break;
    case 'rest': title = 'Rest day'; hint = 'Time to recover'; break;
    case 'run':
      title = sessionType === 'run_long' ? 'Long run' : detail.title;
      if (detail.steps.some((s) => s.kind === 'stride')) hint = 'With strides';
      else if (detail.focus === 'easy') hint = 'Easy effort';
      break;
    case 'bike':
      title = detail.title;
      hint = detail.brickRunMin ? '+' + detail.brickRunMin + ' min run' : detail.indoor ? 'Indoors' : 'Outdoors';
      break;
    case 'swim': [title, hint = ''] = detail.title.split(' · '); break;
    case 'strength':
      title = sessionType === 'strength_lower' ? 'Lower body' : sessionType === 'strength_upper' ? 'Upper body' : 'Light strength';
      hint = 'Strength';
      break;
    case 'mobility': title = 'Mobility'; break;
    case 'tennis': title = 'Tennis'; break;
  }
  // Target minutes aren't a record of the time the athlete actually completed.
  if (status === 'done') return { kind: 'done', title, detail: 'Completed', minutes: null, score };
  const minutes = targetMin > 0 && detail.kind !== 'rest' && detail.kind !== 'race' ? Math.round(targetMin) : null;
  if (minutes && variant !== 'normal') hint = variant === 'deload' ? 'Deload' : 'Easy version';
  return { kind: detail.kind, title, detail: [minutes && minutes + ' min', hint].filter(Boolean).join(' · '), minutes, score };
}
