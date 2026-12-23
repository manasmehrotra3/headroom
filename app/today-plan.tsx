import { Redirect } from 'expo-router';

import { sessionOnDate } from '@/db/repos/planRepo';
import { todayKey } from '@/domain/dates';

// Resolve at tap time so a midnight rollover or plan refresh cannot open a stale ID.
export default function TodayPlan() {
  const session = sessionOnDate(todayKey());
  if (!session?.id || session.status !== 'planned') return <Redirect href="/" />;
  if (session.detail.kind === 'race') return <Redirect href={{ pathname: '/insights/race', params: { raceId: session.detail.race.id } }} />;
  if (session.detail.kind === 'run') return <Redirect href={`/run/${session.id}`} />;
  if (session.detail.kind === 'bike') return <Redirect href={`/ride/${session.id}`} />;
  return <Redirect href={`/plan/${session.id}`} />;
}
