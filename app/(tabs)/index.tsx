import { and, asc, desc, eq, gte, isNull, lte } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Text, View } from 'react-native';

import { TUNABLES } from '@/config/tunables';
import { db } from '@/db/client';
import { dayTargets, totalsOn } from '@/db/repos/nutritionRepo';
import { ensureWeek, sessionOnDate } from '@/db/repos/planRepo';
import { currentRaceContext } from '@/db/repos/raceRepo';
import { activities, bodyMeasurements, checkins, dailyMetrics, foodLogs, nutritionTargets, plannedSessions, races, settings, syncState } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import { addDays, startOfWeek, todayKey } from '@/domain/dates';
import { ACWR_LABELS, type AcwrLabel } from '@/domain/load';
import { raceCountdown, RACE_TYPES } from '@/domain/plan/race';
import type { PlannedSession, SessionDetail } from '@/domain/plan/types';
import { READINESS_LABELS, type ReadinessBand } from '@/domain/readiness';
import { trendArrow, vo2Summary } from '@/domain/vo2';
import { yearlyGoalsSummary, yearOf, yearStartKey } from '@/domain/yearlyGoals';
import { TabHeader } from '@/features/navigation/TabHeader';
import { SessionCard } from '@/features/plan/SessionCard';
import { DoneToday } from '@/features/today/DoneToday';
import { StepsCard } from '@/features/today/StepsCard';
import { YearlyGoalsCard } from '@/features/today/YearlyGoalsCard';
import { CheckinForm } from '@/features/recovery/CheckinForm';
import { RpePrompt } from '@/features/recovery/RpePrompt';
import { TrendsCard } from '@/features/today/TrendsCard';
import { WeekStrip } from '@/features/today/WeekStrip';
import { shortSessionTitle, WeekList } from '@/features/today/WeekList';
import { useSessionActions } from '@/features/plan/useSessionActions';
import { todayLayout } from '@/domain/todayLayout';
import { Disclosure } from '@/ui/Disclosure';
import { MetricValue } from '@/ui/MetricValue';
import { beginWorkout } from '@/features/workout/startWorkout';
import { keyExpiryNotice } from '@/sources/garminApiMapping';
import { PHONE_HEALTH } from '@/sources/phoneHealth';
import { manualRefreshToday } from '@/sync/appStart';
import { ensureNotificationPermission } from '@/sync/notifications';
import { AUTO_BACKUP_KEYS } from '@/sync/backupKeys';
import { GARMIN_KEY_EXPIRES_KEY, LAST_ERROR_KEY } from '@/sync/syncService';
import { PagedStatCards, SectionHeader, StatPair, type StatCardProps, type Tone } from '@/ui/cards';
import { Body, Button, Card, Screen } from '@/ui/components';
import { formatSyncFreshness } from '@/ui/format';
import { HeartIcon, RefreshIcon } from '@/ui/icons';
import { M3Enter, M3Expand, M3Pressable, M3Spin, M3Sheet, hapticSuccess } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const ACWR_TONES: Record<AcwrLabel, Tone> = { low: 'neutral', sweet_spot: 'accent', caution: 'warning', high: 'danger', insufficient: 'neutral' };
const READY_TONES: Record<ReadinessBand, Tone> = { good: 'accent', moderate: 'warning', low: 'danger', unknown: 'neutral' };

function hoursMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Morning dashboard in Material 3 Expressive (Material You Ocean) with staggered native motion. */
export default function TodayTab() {
  const [nowTick, setNowTick] = useState(() => Date.now());
  const today = todayKey(new Date(nowTick));
  const tomorrow = addDays(today, 1);
  const [editing, setEditing] = useState(false);
  const [picked, selectDay] = useState<string | null>(null);
  useEffect(() => {
    const update = () => setNowTick(Date.now());
    const timer = setInterval(update, 60000);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') update(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, []);
  useEffect(() => { selectDay(null); ensureWeek(startOfWeek(today), today); }, [today]);
  const yearStart = yearStartKey(yearOf(today));
  const weekStart = startOfWeek(today);
  const { data: metricsRows } = useLiveQuery(db.select().from(dailyMetrics).where(eq(dailyMetrics.date, today)), [today]);
  const { data: checkinRows } = useLiveQuery(db.select().from(checkins).where(eq(checkins.date, today)), [today]);
  const { data: sessionRows, updatedAt: sessionsAt } = useLiveQuery(db.select().from(plannedSessions).where(eq(plannedSessions.date, today)), [today]);
  const { data: weekRows } = useLiveQuery(
    db
      .select()
      .from(plannedSessions)
      .where(and(gte(plannedSessions.date, weekStart), lte(plannedSessions.date, addDays(weekStart, 6)))),
    [weekStart],
  );
  const { data: logRows } = useLiveQuery(db.select().from(foodLogs).where(eq(foodLogs.date, today)), [today]);
  const { updatedAt: targetsAt } = useLiveQuery(db.select({ id: nutritionTargets.id }).from(nutritionTargets).orderBy(desc(nutritionTargets.id)).limit(1));
  const { updatedAt: racesAt } = useLiveQuery(db.select({ id: races.id }).from(races));
  const { data: weightRows } = useLiveQuery(db.select().from(bodyMeasurements).orderBy(asc(bodyMeasurements.measuredAt)));
  const { data: settingsRows } = useLiveQuery(db.select().from(settings).where(eq(settings.id, 1)));
  const { data: activityRows } = useLiveQuery(db.select().from(activities).where(eq(activities.date, today)), [today]);
  const { data: ytdActivityRows } = useLiveQuery(
    db
      .select({
        date: activities.date,
        type: activities.type,
        distanceM: activities.distanceM,
        duplicateOf: activities.duplicateOf,
      })
      .from(activities)
      .where(and(gte(activities.date, yearStart), lte(activities.date, today), isNull(activities.duplicateOf))),
    [yearStart, today],
  );
  const { data: syncRows } = useLiveQuery(db.select().from(syncState));
  const { data: historyRows } = useLiveQuery(
    db
      .select({ date: dailyMetrics.date, vo2Max: dailyMetrics.vo2Max, steps: dailyMetrics.steps })
      .from(dailyMetrics)
      .where(gte(dailyMetrics.date, addDays(today, -365)))
      .orderBy(asc(dailyMetrics.date)),
    [today],
  );
  const [notifGranted, setNotifGranted] = useState<boolean | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const race = useDbValue(() => currentRaceContext(today), [today, racesAt]);

  useFocusEffect(
    useCallback(() => {
      setNowTick(Date.now());
      void ensureNotificationPermission().then(setNotifGranted);
    }, []),
  );

  const onRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await manualRefreshToday();
      if (res.ok) hapticSuccess();
    } finally {
      setNowTick(Date.now());
      setRefreshing(false);
    }
  }, [refreshing]);

  const metrics = metricsRows[0];
  const checkin = checkinRows[0];
  const settingsRow = settingsRows[0];
  const sessionRow = sessionRows[0];
  const fallbackSession = useDbValue(() => sessionOnDate(today), [today, sessionsAt]);
  const session = sessionRow?.date === today ? { ...sessionRow, detail: sessionRow.detail as unknown as SessionDetail } : fallbackSession;
  const weekSessions = weekRows.map((r) => ({ ...r, detail: r.detail as unknown as SessionDetail })) as PlannedSession[];

  const { openActions, sheet } = useSessionActions(weekSessions);
  const selected = picked && picked !== today ? weekSessions.find((s) => s.date === picked) ?? session : session;
  const recorded = activityRows.filter((a) => a.duplicateOf === null && a.date === today);
  const linked = recorded.find((a) => a.id === sessionRow?.activityId || (session?.id != null && session.id === a.plannedSessionId));
  const { evening, showRecovery, promptCheckIn } = todayLayout(new Date(nowTick).getHours(), recorded.length > 0 || session?.status === 'done');
  useEffect(() => {
    if (evening) ensureWeek(startOfWeek(tomorrow), today);
  }, [evening, today, tomorrow]);
  const next = useDbValue(() => evening ? sessionOnDate(tomorrow) : undefined, [evening, tomorrow, sessionsAt]);

  const readinessBand = ((metrics?.readinessBreakdown as { band?: ReadinessBand } | null)?.band ?? 'unknown') as ReadinessBand;
  const acwr = metrics?.acwr ?? null;
  const acwrLabel: AcwrLabel = acwr === null ? 'insufficient' : acwr < 0.8 ? 'low' : acwr <= 1.3 ? 'sweet_spot' : acwr <= 1.5 ? 'caution' : 'high';
  const asleepMin = (metrics?.sleepBreakdown as { asleepMin?: number } | null)?.asleepMin ?? null;

  const vo2 = vo2Summary(
    historyRows.flatMap((r) => (r.vo2Max === null ? [] : [{ date: r.date, vo2Max: r.vo2Max }])),
    today,
  );
  const stepHistory = historyRows.flatMap((r) => (r.steps === null ? [] : [{ date: r.date, value: r.steps }]));
  const stepGoal = settingsRow?.stepGoal ?? 8000;
  const stepsToday = metrics?.steps ?? null;
  const yearlyGoals = yearlyGoalsSummary(
    {
      runM: settingsRow?.yearlyRunGoalM ?? null,
      cyclingM: settingsRow?.yearlyCyclingGoalM ?? null,
      swimM: settingsRow?.yearlySwimGoalM ?? null,
    },
    ytdActivityRows,
    today,
  );

  const weighIns = weightRows.flatMap((r) => (r.weightKg === null ? [] : [{ date: r.date, weightKg: r.weightKg }]));

  const targets = useDbValue(() => dayTargets(today), [today, targetsAt, sessionsAt]);
  const eaten = useDbValue(() => totalsOn(today), [today, logRows]);
  const noSource = settingsRow && !settingsRow.healthConnectConnected && settingsRow.dataSource === 'health_connect';

  const syncValue = (key: string) => syncRows.find((r) => r.key === key)?.value || null;
  const lastSyncMsRaw = syncValue('lastSyncMs');
  const lastSyncMs = lastSyncMsRaw ? Number(lastSyncMsRaw) : null;
  const sourceLabel =
    settingsRow?.dataSource === 'mock'
      ? 'Demo'
      : settingsRow?.dataSource === 'garmin_api'
        ? 'Garmin'
        : PHONE_HEALTH.name;
  const freshnessText = refreshing ? `Syncing ${sourceLabel}…` : `${formatSyncFreshness(lastSyncMs, nowTick)} · ${sourceLabel}`;
  const garminProblem =
    settingsRow?.dataSource === 'garmin_api'
      ? (syncValue(LAST_ERROR_KEY) ?? keyExpiryNotice(syncValue(GARMIN_KEY_EXPIRES_KEY), today, TUNABLES.garmin.keyWarningDays)?.message ?? null)
      : null;

  const backupProblem = syncValue(AUTO_BACKUP_KEYS.folder) !== null && syncValue(AUTO_BACKUP_KEYS.error) !== null;

  const pages: [StatCardProps, StatCardProps][] = [
    [
      {
        label: 'Readiness',
        value: metrics?.readiness != null ? String(metrics.readiness) : '—',
        scallop: metrics?.readiness != null,
        chip: { label: READINESS_LABELS[readinessBand], tone: READY_TONES[readinessBand] },
        onPress: () => router.push('/insights/readiness'),
      },
      {
        label: 'Sleep',
        value: metrics?.sleepScore != null ? String(metrics.sleepScore) : '—',
        chip: { label: asleepMin !== null ? `${hoursMinutes(asleepMin)} asleep` : 'No sleep data', tone: asleepMin !== null ? 'tertiary' : 'neutral' },
        onPress: () => router.push('/insights/sleep'),
      },
    ],
    [
      {
        label: 'Training load',
        value: acwr === null ? '—' : acwr.toFixed(2),
        chip: { label: ACWR_LABELS[acwrLabel], tone: ACWR_TONES[acwrLabel] },
        onPress: () => router.push('/insights/load'),
      },
      {
        label: 'VO2 max',
        value: vo2.latest ? vo2.latest.vo2Max.toFixed(1) : '—',
        chip: {
          label: vo2.change === null ? (vo2.latest ? 'One reading' : 'No reading') : `${trendArrow(vo2.trend)} ${vo2.change > 0 ? '+' : ''}${vo2.change.toFixed(1)}`,
          tone: vo2.trend === 'rising' ? 'tertiary' : vo2.trend === 'falling' ? 'warning' : 'neutral',
        },
        onPress: () => router.push('/insights/vo2'),
      },
    ],
  ];

  const nutrition = (
    <M3Enter index={evening ? 1 : 3}>
        <SectionHeader title="Food" action={{ label: 'Log', onPress: () => router.navigate('/food') }} />
        {targets ? (
          <StatPair
            left={{
              label: 'Calories',
              value: Math.round(eaten.kcal).toLocaleString(),
              unit: `/ ${Math.round(targets.kcal).toLocaleString()}`,
              progress: targets.kcal > 0 ? eaten.kcal / targets.kcal : 0,
              progressColor: eaten.kcal > targets.kcal ? colors.warning : colors.primary,
              chip:
                eaten.kcal > targets.kcal
                  ? { label: `${Math.round(eaten.kcal - targets.kcal)} over`, tone: 'warning' }
                  : { label: `${Math.round(targets.kcal - eaten.kcal).toLocaleString()} left` },
              onPress: () => router.navigate('/food'),
            }}
            right={{
              label: 'Protein',
              value: String(Math.round(eaten.proteinG)),
              unit: `/ ${Math.round(targets.proteinG)} g`,
              progress: targets.proteinG > 0 ? eaten.proteinG / targets.proteinG : 0,
              progressColor: eaten.proteinG >= targets.proteinG ? colors.success : colors.tertiary,
              chip:
                eaten.proteinG >= targets.proteinG
                  ? { label: 'Target hit', tone: 'accent' }
                  : { label: `${Math.round(targets.proteinG - eaten.proteinG)} g to go`, tone: 'tertiary' },
              onPress: () => router.navigate('/food'),
            }}
          />
        ) : (
          <Card>
            <Body dim>Targets appear once your profile is saved.</Body>
          </Card>
        )}
      </M3Enter>
  );

  return (
    <Screen scrollKey="index" bottomInset refreshing={refreshing} onRefresh={() => void onRefresh()}>
      <TabHeader greeting />

      <View style={styles.context}>
        <M3Pressable accessibilityRole="button" onPress={() => router.push('/insights/readiness')} style={styles.readiness}>
          <Text style={styles.scoreLabel}>Readiness</Text>
          <MetricValue style={styles.scoreLabel} value={String(metrics?.readiness ?? '—')} />
        </M3Pressable>
        {!noSource ? (
          <View style={styles.freshnessRow}>
            <M3Pressable
              accessibilityRole="button"
              accessibilityLabel="Sync now"
              onPress={() => void onRefresh()}
              haptic="tap"
              scaleTo={0.96}
              style={styles.freshnessPill}
            >
              <M3Spin spinning={refreshing}>
                <RefreshIcon color={refreshing ? colors.primary : colors.onSurfaceVariant} size={13} />
              </M3Spin>
              <Text style={[styles.freshnessText, refreshing && { color: colors.primary }]}>{freshnessText}</Text>
            </M3Pressable>
          </View>
        ) : null}

      </View>

      {noSource ? (
        <M3Enter index={0}>
          <Card tone="tertiary">
            <Text style={styles.tertiaryTitle}>Connect Garmin data to get sleep, readiness and training load.</Text>
            <Button variant="primary" label={`Set up ${PHONE_HEALTH.name} (or demo data)`} onPress={() => router.push('/edit/health')} />
          </Card>
        </M3Enter>
      ) : null}
      {garminProblem ? (
        <M3Enter index={0}>
          <Card style={{ backgroundColor: colors.warningContainer }}>
            <Text style={{ color: colors.onWarningContainer, fontSize: font.body, ...typeface('bodyMedium') }}>{garminProblem}</Text>
            <Button variant="secondary" label="Open Garmin settings" onPress={() => router.push('/edit/health')} />
          </Card>
        </M3Enter>
      ) : null}
      {backupProblem ? (
        <M3Enter index={0}>
          <Card style={{ backgroundColor: colors.warningContainer }}>
            <Text style={{ color: colors.onWarningContainer, fontSize: font.body, ...typeface('bodyMedium') }}>The last automatic backup failed.</Text>
            <Button variant="secondary" label="Open backup settings" onPress={() => router.push('/edit/backup')} />
          </Card>
        </M3Enter>
      ) : null}
      {notifGranted === false ? (
        <M3Enter index={0}>
          <Card style={{ backgroundColor: colors.warningContainer }}>
            <Text style={{ color: colors.onWarningContainer, fontSize: font.small }}>
              Notifications are off, so the morning digest can't be delivered. Allow them in system settings for this app.
            </Text>
          </Card>
        </M3Enter>
      ) : null}

      <M3Enter index={0}>
        {selected ? (
          <SessionCard key={selected.date} session={selected} isToday={selected.date === today} featured
            actualMin={linked && selected.date === today ? Math.round(linked.durationSec / 60) : undefined}
            onActions={() => openActions(selected)} />
        ) : <Card><Body dim>No session scheduled today.</Body></Card>}
        <WeekStrip sessions={weekSessions} start={weekStart} today={today} selected={selected?.date ?? today} onSelect={selectDay} />
        {selected === session && session && session.addOn && session.status === 'done' && !activityRows.some((a) => a.type === 'strength') ? (
          <Button
            variant="secondary"
            label="Start the 10-min core add-on"
            onPress={() => {
              const { workoutId } = beginWorkout('strength_light', 'normal', null);
              router.push(`/workout/${workoutId}`);
            }}
          />
        ) : null}
      </M3Enter>

      {evening ? (
        <M3Enter index={1}>
          <M3Pressable style={styles.raceBanner} accessibilityRole="button"
            onPress={() => {
              if (!next?.id) return router.navigate('/train');
              if (next.detail.kind === 'race') return router.push('/insights/race');
              if (next.detail.kind === 'run') return router.push(`/run/${next.id}`);
              if (next.detail.kind === 'bike') return router.push(`/ride/${next.id}`);
              router.push(`/plan/${next.id}`);
            }}>
            <Text style={styles.raceTitle}>Tomorrow · {next ? next.status === 'planned' ? shortSessionTitle(next) : next.status : 'View plan'} ›</Text>
            {next && next.targetMin > 0 && next.status === 'planned' ? <Text style={styles.raceSub}>{next.targetMin} min planned</Text> : null}
          </M3Pressable>
        </M3Enter>
      ) : null}
      {!checkin && promptCheckIn ? (
        <M3Expand>
          <M3Pressable
            accessibilityRole="button"
            onPress={() => setEditing(true)}
            haptic="tap"
            scaleTo={0.975}
            style={styles.checkinBanner}
          >
            <View style={styles.checkinIcon}>
              <HeartIcon color={colors.onPrimary} size={20} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.checkinTitle}>Morning check-in</Text>
              <Text style={styles.checkinSub}>Energy, soreness, any pain · 3 taps</Text>
            </View>
            <View style={styles.checkinPill}>
              <Text style={styles.checkinPillText}>Log ›</Text>
            </View>
          </M3Pressable>
        </M3Expand>
      ) : null}
      {evening ? nutrition : null}
      {showRecovery ? (
        <M3Enter index={1}>
          <DoneToday activities={recorded} />
          <RpePrompt />
          <SectionHeader title="Recovery" />
          <PagedStatCards pages={pages} />
        </M3Enter>
      ) : null}
      {!checkin && !promptCheckIn ? <Button variant="secondary" label="Log check-in" onPress={() => setEditing(true)} /> : null}

      {!showRecovery && !evening ? <M3Enter index={1}><PagedStatCards pages={pages} /></M3Enter> : null}
      {!showRecovery ? <RpePrompt /> : null}
      {!evening ? nutrition : null}
      {!showRecovery && evening ? <PagedStatCards pages={pages} /> : null}
      {race ? (
        <M3Enter index={2}>
          <M3Pressable onPress={() => router.push('/insights/race')} haptic="tap" scaleTo={0.975} style={styles.raceBanner}>
            <Text style={styles.raceTitle}>
              {race.race.name} · {RACE_TYPES[race.race.type].short}
            </Text>
            <Text style={styles.raceSub}>{raceCountdown(race)}. Tap for the race plan ›</Text>
          </M3Pressable>
        </M3Enter>
      ) : null}
      <M3Enter index={4}>
        <StepsCard steps={stepsToday} goal={stepGoal} activeKcal={metrics?.activeKcal ?? null} onPress={() => router.push('/edit/routine')} />
        {yearlyGoals.items.length ? <Disclosure label="Yearly distance goals"><YearlyGoalsCard summary={yearlyGoals} /></Disclosure> : null}
        <Disclosure label="Weekly agenda"><WeekList sessions={weekSessions} today={today} /></Disclosure>
        <Disclosure label="Weight & step trends"><TrendsCard today={today} weighIns={weighIns} steps={stepHistory} stepGoal={stepGoal} /></Disclosure>
      </M3Enter>
      {sheet}
      <M3Sheet visible={editing} onClose={() => setEditing(false)}>
        <CheckinForm key={today} sheet onSaved={() => setEditing(false)} />
      </M3Sheet>
    </Screen>
  );
}

const styles = themedStyles(() => ({
  context: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.xs, marginBottom: space.sm },
  readiness: { flexDirection: 'row', gap: space.xs, alignItems: 'center', paddingHorizontal: 12, minHeight: 42, borderRadius: 24, backgroundColor: colors.secondaryContainer },
  scoreLabel: { color: colors.onSecondaryContainer, fontSize: font.small, ...typeface('heading') },
  freshnessRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  freshnessPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: 12,
    minHeight: 42,
    borderRadius: radius.pill,
  },
  freshnessText: {
    color: colors.onSurfaceVariant,
    fontSize: font.caption + 1,
    ...typeface('bodyMedium'),
  },
  tertiaryTitle: { color: colors.onTertiaryContainer, fontSize: font.body, ...typeface('bodyMedium'), lineHeight: 22 },
  checkinBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.primaryContainer,
    borderRadius: radius.xl,
    paddingHorizontal: space.lg,
    paddingVertical: space.md + 2,
    marginBottom: space.md,
  },
  checkinIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkinTitle: { color: colors.onPrimaryContainer, fontSize: font.body + 1, ...typeface('title') },
  checkinSub: { color: colors.onPrimaryContainer, opacity: 0.82, fontSize: font.small - 1, ...typeface('body'), marginTop: 1 },
  checkinPill: {
    backgroundColor: colors.scrimSoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  checkinPillText: { color: colors.onPrimaryContainer, fontSize: font.small, ...typeface('bodyBold') },
  raceBanner: {
    backgroundColor: colors.tertiaryContainer,
    borderRadius: radius.xl,
    padding: space.lg,
    marginBottom: space.md,
    gap: 4,
  },
  raceTitle: { color: colors.onTertiaryContainer, fontSize: font.body + 1, ...typeface('title') },
  raceSub: { color: colors.onTertiaryContainer, opacity: 0.84, fontSize: font.small, ...typeface('body') },
}));
