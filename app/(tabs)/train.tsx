import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { eq } from 'drizzle-orm';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { db } from '@/db/client';
import { ensureWeek } from '@/db/repos/planRepo';
import { useSessionActions } from '@/features/plan/useSessionActions';
import { currentRaceContext } from '@/db/repos/raceRepo';
import { inProgressWorkout } from '@/db/repos/workoutRepo';
import { PHASE_LABELS, RACE_TYPES, raceCountdown } from '@/domain/plan/race';
import { planChanges, plannedSessions, races, settings, workoutLogs } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import { addDays, startOfWeek, todayKey, type DateKey } from '@/domain/dates';
import type { PlannedSession, SessionDetail } from '@/domain/plan/types';
import { SessionCard } from '@/features/plan/SessionCard';
import { TabHeader } from '@/features/navigation/TabHeader';
import { Body, Button, Card, RowGroup, RowLink, Screen, SectionLabel } from '@/ui/components';
import { ConnectedButtonGroup } from '@/ui/expressive';
import { formatMonthDay } from '@/ui/format';
import { M3Enter } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

export default function TrainTab() {
  const today = todayKey();
  const [weekStart, setWeekStart] = useState(startOfWeek(today));
  const [weekDir, setWeekDir] = useState<'up' | 'left' | 'right'>('up');
  useState(() => ensureWeek(weekStart, today));

  const { data: rows } = useLiveQuery(db.select().from(plannedSessions).where(eq(plannedSessions.weekStart, weekStart)), [weekStart]);
  const { data: changeRows } = useLiveQuery(db.select().from(planChanges).where(eq(planChanges.weekStart, weekStart)), [weekStart]);
  const { updatedAt: workoutsAt } = useLiveQuery(db.select({ id: workoutLogs.id }).from(workoutLogs).where(eq(workoutLogs.status, 'in_progress')));
  const { updatedAt: racesAt } = useLiveQuery(db.select({ id: races.id }).from(races));

  const open = useDbValue(() => inProgressWorkout(), [workoutsAt]);
  const { data: preferences } = useLiveQuery(db.select().from(settings));
  const race = useDbValue(() => currentRaceContext(today), [today, racesAt]);

  const sessions: PlannedSession[] = [...rows].sort((a, b) => (a.date < b.date ? -1 : 1)).map((r) => ({ ...r, detail: r.detail as unknown as SessionDetail }));

  const showWeek = (start: DateKey) => {
    if (start !== weekStart) {
      setWeekDir(start > weekStart ? 'right' : 'left');
    }
    ensureWeek(start, today);
    setWeekStart(start);
  };

  const { openActions, sheet } = useSessionActions(sessions);

  const thisWeek = startOfWeek(today);
  const isThisWeek = weekStart === thisWeek;
  const weekTitle = isThisWeek
    ? 'This week'
    : weekStart === addDays(thisWeek, 7)
      ? 'Next week'
      : weekStart === addDays(thisWeek, -7)
        ? 'Last week'
        : `Week of ${formatMonthDay(weekStart)}`;

  const weekNavValue: 'prev' | 'current' | 'next' =
    weekStart < thisWeek ? 'prev' : weekStart > thisWeek ? 'next' : 'current';

  const onWeekNav = (id: 'prev' | 'current' | 'next') => {
    if (id === 'prev') showWeek(addDays(weekStart, -7));
    else if (id === 'next') showWeek(addDays(weekStart, 7));
    else showWeek(thisWeek);
  };

  return (
    <Screen scrollKey="train" bottomInset>
      <TabHeader
        title={weekTitle}
        subtitle={isThisWeek ? 'Every change comes with its reason. Tap ▾ on any session to move or skip.' : "Preview built from this week's data."}
        calendar={{ label: 'Training calendar', onPress: () => router.push('/progress/calendar') }}
      />

      <M3Enter index={0} style={{ marginBottom: space.md }}>
        <ConnectedButtonGroup
          options={[
            { id: 'prev', label: '‹ Prev' },
            { id: 'current', label: 'This week' },
            { id: 'next', label: 'Next ›' },
          ]}
          value={weekNavValue}
          onChange={onWeekNav}
          size="large"
        />
      </M3Enter>

      {race ? (
        <M3Enter index={1}>
          <Card tone="tertiary">
            <View style={styles.raceTop}>
              <Text style={styles.raceTitle}>
                {race.race.name} · {RACE_TYPES[race.race.type].short}
              </Text>
              <View style={styles.racePill}>
                <Text style={styles.racePillText}>{raceCountdown(race)}</Text>
              </View>
            </View>
            <Text style={styles.raceMeta}>
              {PHASE_LABELS[race.phase]} phase{race.longRideMin ? `, long ride ${race.longRideMin} min` : ''}
              {race.longRunMin ? `, long run ${race.longRunMin} min` : ''}.
            </Text>
            <Button variant="primary" label={preferences[0]?.raceDashboard ? 'Race readiness & plan' : 'Open race plan'} onPress={() => router.push('/insights/race')} />
          </Card>
        </M3Enter>
      ) : null}

      {open ? (
        <M3Enter index={1}>
          <Card tone="primary">
            <Text style={styles.resumeTitle}>A workout is still open.</Text>
            <Button label="Resume workout" onPress={() => router.push(`/workout/${open.id}`)} />
          </Card>
        </M3Enter>
      ) : null}

      {sessions.map((s, idx) => (
        <M3Enter key={`${weekStart}-${s.id}`} index={Math.min(idx + 1, 6)} direction={weekDir}>
          <SessionCard session={s} isToday={s.date === today} onActions={() => openActions(s)} />
        </M3Enter>
      ))}

      {changeRows.length > 0 ? (
        <M3Enter index={6}>
          <SectionLabel>Why the plan looks like this</SectionLabel>
          <Card tone="low">
            {[...changeRows]
              .reverse()
              .filter((c, i, all) => all.findIndex((other) => other.date === c.date && other.ruleId === c.ruleId) === i)
              .map((c) => (
                <Body key={c.id} dim>
                  • {c.reason}
                </Body>
              ))}
          </Card>
        </M3Enter>
      ) : null}

      <SectionLabel>More</SectionLabel>
      <RowGroup>
        <RowLink label="Training calendar" onPress={() => router.push('/progress/calendar')} />
        <RowLink label="Exercise library" onPress={() => router.push('/exercises')} />
        <RowLink label="Log an activity (tennis, walk, yoga…)" onPress={() => router.push('/log/activity')} />
        <RowLink label="Running paces" onPress={() => router.push('/edit/paces')} />
        <RowLink label="Run history" onPress={() => router.push({ pathname: '/insights/runs', params: { sport: 'run' } })} />
        <RowLink label="Races" onPress={() => router.push('/edit/races')} />
      </RowGroup>

      {sheet}
      <View style={{ height: space.sm }} />
      <Text style={{ color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body') }}>Changes this week: {changeRows.length}</Text>
    </Screen>
  );
}

const styles = themedStyles(() => ({
  raceTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  raceTitle: { color: colors.onTertiaryContainer, fontSize: font.body + 1, ...typeface('title'), flexShrink: 1 },
  racePill: { backgroundColor: colors.scrimSoft, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  racePillText: { color: colors.onTertiaryContainer, fontSize: font.caption + 1, ...typeface('label') },
  raceMeta: { color: colors.onTertiaryContainer, opacity: 0.86, fontSize: font.small, ...typeface('body'), lineHeight: 19 },
  resumeTitle: { color: colors.onPrimaryContainer, fontSize: font.body + 1, ...typeface('heading') },
}));
