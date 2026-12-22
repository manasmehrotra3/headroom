import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { currentVdot } from '@/db/repos/planRepo';
import { currentRaceContext, longestSessions, recentRides } from '@/db/repos/raceRepo';
import { averageSpeedKmh } from '@/domain/cycling/workouts';
import { addDays, startOfWeek, todayKey, WEEKDAYS, WEEKDAY_LABELS } from '@/domain/dates';
import {
  estimateRaceTime,
  longSessionMin,
  PHASE_LABELS,
  PHASE_NOTES,
  RACE_TYPES,
  raceCountdown,
  raceReadiness,
  raceWeekSchedule,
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
  const [data] = useState(() => {
    const context = currentRaceContext(today);
    if (!context) return null;
    const spec = RACE_TYPES[context.race.type];
    const longest = longestSessions();
    const vdot = currentVdot();
    const bikeSpeed = averageSpeedKmh(recentRides());
    return {
      context,
      spec,
      longest,
      vdot,
      estimate: estimateRaceTime(context.race.type, { vdot, bikeSpeedKmh: bikeSpeed, swimPaceSecPer100m: null }),
      gaps: raceReadiness(context, longest),
      week: raceWeekSchedule(context.race.type, undefined, startOfWeek(today)),
      bikeSpeed,
    };
  });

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

  const { context, spec, estimate, gaps, week } = data;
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
              label={`${weeksLeft}w`}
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

        <M3Enter index={1}>
          <Card tone="tertiary">
            <Text style={styles.phaseTitle}>{PHASE_LABELS[context.phase]}</Text>
            <Text style={styles.phaseBody}>{PHASE_NOTES[context.phase]}</Text>
          </Card>
        </M3Enter>

        <M3Enter index={2}>
          <SectionLabel>This week&apos;s endurance targets</SectionLabel>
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

        <M3Enter index={5}>
          <SectionLabel>Are you ready?</SectionLabel>
          <View style={styles.segStack}>
            {gaps.map((gap, idx) => (
              <View
                key={gap.message}
                style={[
                  styles.gapTile,
                  segmentedCorners(idx === 0, idx === gaps.length - 1),
                  { backgroundColor: gap.ok ? colors.successContainer : colors.warningContainer },
                ]}
              >
                <Text style={[styles.gapText, { color: gap.ok ? colors.onSuccessContainer : colors.onWarningContainer }]}>
                  {gap.ok ? '✓ ' : '! '}
                  {gap.message}
                </Text>
              </View>
            ))}
          </View>
        </M3Enter>

        <M3Enter index={6}>
          <SectionLabel>The race week template</SectionLabel>
          <View style={styles.segStack}>
            {WEEKDAYS.map((day, idx) => (
              <View key={day} style={[styles.weekRow, segmentedCorners(idx === 0, idx === WEEKDAYS.length - 1)]}>
                <Text style={styles.weekDay}>{WEEKDAY_LABELS[day]}</Text>
                <Text style={styles.weekSession} numberOfLines={1}>
                  {SESSION_TYPES[week[day]].label}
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
