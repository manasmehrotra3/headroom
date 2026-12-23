import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { eq } from 'drizzle-orm';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { db } from '@/db/client';
import { ensureWeek, markSessionDay, moveSessionTo } from '@/db/repos/planRepo';
import { isReserved } from '@/domain/plan/weekBuilder';
import { currentRaceContext } from '@/db/repos/raceRepo';
import { inProgressWorkout } from '@/db/repos/workoutRepo';
import { PHASE_LABELS, RACE_TYPES, raceCountdown } from '@/domain/plan/race';
import { planChanges, plannedSessions, races, settings, workoutLogs } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import { addDays, startOfWeek, todayKey, WEEKDAY_LABELS, weekdayOf, type DateKey } from '@/domain/dates';
import type { PlannedSession, SessionDetail } from '@/domain/plan/types';
import { SessionCard } from '@/features/plan/SessionCard';
import { TabHeader } from '@/features/navigation/TabHeader';
import { Body, Button, Card, RowGroup, RowLink, Screen, SectionLabel } from '@/ui/components';
import { ConnectedButtonGroup, segmentedCorners } from '@/ui/expressive';
import { formatMonthDay } from '@/ui/format';
import { M3Enter, M3Expand, M3Pressable, M3Sheet } from '@/ui/motion';
import { showSnackbar } from '@/ui/Snackbar';
import { colors, font, radius, space, TAP_MIN, themedStyles, typeface } from '@/ui/theme';

export default function TrainTab() {
  const today = todayKey();
  const [weekStart, setWeekStart] = useState(startOfWeek(today));
  const [weekDir, setWeekDir] = useState<'up' | 'left' | 'right'>('up');
  useState(() => ensureWeek(weekStart, today));

  const { data: rows } = useLiveQuery(db.select().from(plannedSessions).where(eq(plannedSessions.weekStart, weekStart)), [weekStart]);
  const { data: changeRows } = useLiveQuery(db.select().from(planChanges).where(eq(planChanges.weekStart, weekStart)), [weekStart]);
  const [actionsFor, setActionsFor] = useState<PlannedSession | null>(null);
  const [sheetSession, setSheetSession] = useState<PlannedSession | null>(null);
  const [moving, setMoving] = useState(false);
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

  const openActions = (session: PlannedSession) => {
    setMoving(false);
    setSheetSession(session);
    setActionsFor(session);
  };

  const closeActions = () => {
    setActionsFor(null);
    setMoving(false);
  };

  const act = (status: 'sick' | 'travel' | 'skipped') => {
    if (!actionsFor) return;
    const dayLabel = WEEKDAY_LABELS[weekdayOf(actionsFor.date)];
    markSessionDay(actionsFor.date, status);
    setActionsFor(null);
    const label = status === 'skipped' ? 'skipped' : status === 'sick' ? 'sick day' : 'travel day';
    showSnackbar({ message: `Marked ${dayLabel} as ${label}.` });
  };
  const move = (toDate: DateKey) => {
    if (!actionsFor) return;
    const fromLabel = WEEKDAY_LABELS[weekdayOf(actionsFor.date)];
    const toLabel = WEEKDAY_LABELS[weekdayOf(toDate)];
    moveSessionTo(actionsFor.date, toDate);
    setActionsFor(null);
    setMoving(false);
    showSnackbar({ message: `Swapped ${fromLabel} with ${toLabel}.`, tone: 'accent' });
  };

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

  const activeSheet = actionsFor ?? sheetSession;
  const swappableDays = activeSheet
    ? sessions.filter((s) => !isReserved(s) && s.date !== activeSheet.date && s.status === 'planned' && s.date >= today)
    : [];

  return (
    <Screen bottomInset>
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

      <M3Sheet visible={actionsFor !== null} onClose={closeActions}>
        {activeSheet ? (
          <>
            <Text style={styles.sheetTitle}>
              {WEEKDAY_LABELS[weekdayOf(activeSheet.date)]}: {activeSheet.detail.kind === 'run' ? activeSheet.detail.title : activeSheet.sessionType.replace('_', ' ')}
            </Text>
            {moving ? (
              <M3Expand key="move-step" style={{ gap: space.md }}>
                <Body dim>Swap with which day?</Body>
                <View style={styles.segStack}>
                  {swappableDays.map((s, i) => (
                    <M3Pressable
                      key={s.date}
                      onPress={() => move(s.date)}
                      haptic="select"
                      style={[styles.option, segmentedCorners(i === 0, i === swappableDays.length - 1)]}
                    >
                      <Text style={styles.optionText}>
                        {WEEKDAY_LABELS[weekdayOf(s.date)]} · {s.detail.kind === 'run' ? s.detail.title : s.sessionType.replace('_', ' ')}
                      </Text>
                    </M3Pressable>
                  ))}
                </View>
                <Button variant="secondary" label="Back" onPress={() => setMoving(false)} />
              </M3Expand>
            ) : (
              <M3Expand key="main-step" style={{ gap: space.md }}>
                <View style={styles.segStack}>
                  {[
                    { label: 'Move to another day', onPress: () => setMoving(true) },
                    { label: 'Skip it (nothing moves)', onPress: () => act('skipped') },
                    { label: 'Sick day (re-place + next day easy)', onPress: () => act('sick') },
                    { label: 'Travel day (re-place if a free day fits)', onPress: () => act('travel') },
                  ].map((item, i, all) => (
                    <M3Pressable
                      key={item.label}
                      onPress={item.onPress}
                      haptic="tap"
                      style={[styles.option, segmentedCorners(i === 0, i === all.length - 1)]}
                    >
                      <Text style={styles.optionText}>{item.label}</Text>
                    </M3Pressable>
                  ))}
                </View>
                <Button variant="secondary" label="Cancel" onPress={closeActions} />
              </M3Expand>
            )}
          </>
        ) : null}
      </M3Sheet>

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
  sheetTitle: { color: colors.onSurface, fontSize: font.large, ...typeface('title'), textTransform: 'capitalize' },
  segStack: { gap: 3 },
  option: {
    minHeight: TAP_MIN,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    backgroundColor: colors.surface,
  },
  optionText: { color: colors.onSurface, fontSize: font.body, ...typeface('bodyMedium') },
}));
