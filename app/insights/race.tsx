import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useReducer } from 'react';
import { Text, View } from 'react-native';

import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { db } from '@/db/client';
import { activities } from '@/db/schema';
import { loadSettings } from '@/db/repos/profileRepo';
import { averageSwimPaceSecPer100m } from '@/domain/racePredictor';
import { RaceDashboard } from '@/features/progress/RaceDashboard';
import { currentVdot, weekSessions } from '@/db/repos/planRepo';
import { currentRaceContext, listRaces, recentRaceActivities } from '@/db/repos/raceRepo';
import { averageSpeedKmh } from '@/domain/cycling/workouts';
import { addDays, startOfWeek, todayKey, weekdayOf, WEEKDAYS, WEEKDAY_LABELS } from '@/domain/dates';
import {
  estimateRaceTime,
  longSessionMin,
  PHASE_LABELS,
  PHASE_NOTES,
  RACE_TYPES,
  raceCountdown,
  raceContext,
} from '@/domain/plan/race';
import { SESSION_TYPES } from '@/domain/schedule';
import { formatDuration } from '@/domain/units';
import { Chip } from '@/ui/cards';
import { Body, Button, Card, Screen, SectionLabel, Title } from '@/ui/components';
import { ScallopBadge, segmentedCorners } from '@/ui/expressive';
import { formatShortDate } from '@/ui/format';
import { M3Enter } from '@/ui/motion';
import { ScrubChart } from '@/ui/progressCharts';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

/** The race dashboard in Material 3 Expressive: countdown, phase, ramp, predicted finish, and readiness gaps. */
export default function RaceScreen() {
  const today = todayKey();
  const params = useLocalSearchParams<{ raceId?: string }>();
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  useFocusEffect(useCallback(() => { refresh(); }, []));
  const stamp = useLiveQuery(db.select({ id: activities.id }).from(activities).limit(1)).updatedAt;
  const data = useMemo(() => {
    const selected = listRaces().find((r) => r.id === Number(params.raceId));
    const context = selected ? raceContext(selected, today) : currentRaceContext(today);
    if (!context) return null;
    const spec = RACE_TYPES[context.race.type];
    const samples = recentRaceActivities(today);
    const bikeSpeedKmh = averageSpeedKmh(samples.filter((a) => a.type === 'cycling'));
    const swimPaceSecPer100m = averageSwimPaceSecPer100m(samples.filter((a) => a.type === 'swim'));
    const estimate = estimateRaceTime(context.race.type, { vdot: currentVdot(), bikeSpeedKmh, swimPaceSecPer100m });
    const week = weekSessions(startOfWeek(today));
    return { context, spec, samples, estimate, week, enabled: loadSettings().raceDashboard };
  }, [today, version, stamp, params.raceId]);

  if (!data) {
    return (
      <>
        <Stack.Screen options={{ title: 'Race plan' }} />
        <Screen edges={['bottom']}>
          <Title>No race booked</Title>
          <Card tone="low">
            <Body dim>Add a race and the plan builds toward it: phases, a growing long ride and long run, and a taper.</Body>
            <Button label="Add a race" onPress={() => router.push('/edit/races')} />
          </Card>
        </Screen>
      </>
    );
  }

  const { context, spec, estimate, week } = data;
  const weeksLeft = Math.max(1, Math.ceil(context.weeks));
  const upcoming = Array.from({ length: Math.min(weeksLeft, 20) }, (_, i) => weeksLeft - i);
  const kind = spec.discipline === 'tri' ? 'bike' : 'run';
  const ramp = upcoming.map((w) => longSessionMin(kind, w, context.race.type));

  return (
    <>
      <Stack.Screen options={{ title: context.race.name }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <View style={styles.heroCard}>
            <ScallopBadge
              label={context.weeks <= 0 ? 'Race' : `${weeksLeft}w`}
              size={80}
              backgroundColor={colors.tertiaryContainer}
              textColor={colors.onTertiaryContainer}
            />
            <View style={{ flex: 1, gap: 6 }}>
              <Chip label={PHASE_LABELS[context.phase]} tone="tertiary" />
              <Text style={styles.heroTitle}>{raceCountdown(context)}</Text>
              <Text style={styles.heroSub}>
                {spec.label} · {formatShortDate(context.race.date)}
              </Text>
            </View>
          </View>
        </M3Enter>

        {data.enabled && context.weeks >= 0 ? (
          <RaceDashboard key={context.race.id} context={context} today={today} samples={data.samples} predicted={estimate.totalSec} />
        ) : null}
        <M3Enter index={1}>
          <Card tone="tertiary">
            <Text style={styles.phaseTitle}>{PHASE_LABELS[context.phase]}</Text>
            <Text style={styles.phaseBody}>{PHASE_NOTES[context.phase]}</Text>
          </Card>
        </M3Enter>

        <M3Enter index={2}>
          <SectionLabel>Phase targets before adjustments</SectionLabel>
          <Card>
            {context.longRideMin > 0 ? (
              <Text style={styles.targetLine}>
                Long ride: {context.longRideMin} min{context.brickRunMin ? ` + ${context.brickRunMin} min brick run` : ''}
              </Text>
            ) : null}
            <Text style={styles.targetLine}>Long run: {context.longRunMin} min</Text>
            <Body dim>
              Weekdays stay under the 50-minute cap; the weekend long session gets its own allowance, growing toward{' '}
              {kind === 'bike' ? `${spec.peakLongRideMin} min on the bike` : `${spec.peakLongRunMin} min running`} at peak.
            </Body>
          </Card>
        </M3Enter>

        {ramp.length > 1 ? (
          <M3Enter index={3}>
            <ScrubChart
              title={`${kind === 'bike' ? 'Long ride' : 'Long run'} ramp to race day`}
              headline={`${Math.round(Math.max(...ramp))} min peak`}
              caption="Target duration by weeks remaining"
              kind="line"
              series={[{ label: kind === 'bike' ? 'Ride' : 'Run', color: kind === 'bike' ? colors.sportCycling : colors.sportRun, values: ramp }]}
              labels={upcoming.map((w) => `${w}w`)}
              formatAxis={(v) => `${Math.round(v)}m`}
              describe={(i) => ({ headline: `${Math.round(ramp[i])} min`, caption: `${upcoming[i]} week${upcoming[i] === 1 ? '' : 's'} out` })}
            />
          </M3Enter>
        ) : null}

        <M3Enter index={4}>
          <SectionLabel>Predicted finish</SectionLabel>
          <Card>
            <Text style={styles.finishTime}>{estimate.totalSec === null ? '—' : formatDuration(estimate.totalSec)}</Text>
            <View style={styles.segStack}>
              {estimate.splits.map((split, idx) => (
                <View key={split.label} style={[styles.splitRow, segmentedCorners(idx === 0, idx === estimate.splits.length - 1)]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.splitLabel}>{split.label}</Text>
                    <Text style={styles.splitNote}>{split.note}</Text>
                  </View>
                  <Text style={styles.splitVal}>{split.sec === null ? '—' : formatDuration(split.sec)}</Text>
                </View>
              ))}
            </View>
            {context.race.goalTimeSec ? <Body dim>Your goal: {formatDuration(context.race.goalTimeSec)}</Body> : null}
            {estimate.caveats.map((c) => (
              <Body key={c} dim>
                • {c}
              </Body>
            ))}
          </Card>
        </M3Enter>

        <M3Enter index={6}>
          <SectionLabel>This week’s plan</SectionLabel>
          <View style={styles.segStack}>
            {week.map((session, idx) => (
              <View key={session.date} style={[styles.weekRow, segmentedCorners(idx === 0, idx === WEEKDAYS.length - 1)]}>
                <Text style={styles.weekDay}>{WEEKDAY_LABELS[weekdayOf(session.date)]}</Text>
                <Text style={styles.weekSession} numberOfLines={1}>
                  {session.detail.kind === 'race' ? session.detail.race.name : session.detail.kind === 'run' ? session.detail.title : SESSION_TYPES[session.sessionType].label}
                </Text>
              </View>
            ))}
          </View>
          <Body dim>Turn this off in Settings → Races if you&apos;d rather keep your own week.</Body>
          <View style={{ height: space.md }} />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="Edit races" onPress={() => router.push('/edit/races')} />
            </View>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="This week" onPress={() => router.push('/train')} />
            </View>
          </View>
          <Body dim>{`\nNext week starts ${formatShortDate(addDays(startOfWeek(today), 7))}.`}</Body>
        </M3Enter>
      </Screen>
    </>
  );
}

const styles = themedStyles(() => ({
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.lg,
    marginBottom: space.md,
  },
  heroTitle: { color: colors.onSurface, fontSize: font.large + 2, ...typeface('title') },
  heroSub: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body') },
  phaseTitle: { color: colors.onTertiaryContainer, fontSize: font.body + 1, ...typeface('heading') },
  phaseBody: { color: colors.onTertiaryContainer, opacity: 0.85, fontSize: font.small + 1, ...typeface('body'), lineHeight: 20 },
  targetLine: { color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  finishTime: { color: colors.onSurface, fontSize: font.display, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  segStack: { gap: 3, marginBottom: space.sm },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
  },
  splitLabel: { color: colors.onSurface, fontSize: font.body, ...typeface('bodyMedium') },
  splitNote: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('body') },
  splitVal: { color: colors.onSurface, fontSize: font.body, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  gapTile: { paddingHorizontal: space.lg, paddingVertical: space.md },
  gapText: { fontSize: font.body, ...typeface('bodyMedium'), lineHeight: 21 },
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  weekDay: { color: colors.onSurfaceVariant, fontSize: font.body, ...typeface('bodyMedium') },
  weekSession: { color: colors.onSurface, fontSize: font.body, ...typeface('heading'), flexShrink: 1, textAlign: 'right' },
}));
