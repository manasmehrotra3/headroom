import { BadgeHeading } from '@/ui/SharedBadge';
import { and, eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Text, View } from 'react-native';

import { TUNABLES } from '@/config/tunables';
import { db } from '@/db/client';
import { exerciseHistory } from '@/db/repos/workoutRepo';
import { activities, planChanges, plannedSessions, workoutLogs } from '@/db/schema';
import { todayKey, WEEKDAY_LABELS, weekdayOf } from '@/domain/dates';
import type { SessionDetail } from '@/domain/plan/types';
import { SESSION_TYPES } from '@/domain/schedule';
import { suggestWeight } from '@/domain/strength/progression';
import { estimateSessionSec } from '@/domain/strength/sessionTime';
import { plannedSets } from '@/domain/strength/workoutBuilder';
import { lengthsOf } from '@/domain/swimming/workouts';
import { beginWorkout, previewWorkout, templateName } from '@/features/workout/startWorkout';
import { Chip } from '@/ui/cards';
import { Body, Button, Card, RowGroup, RowLink, Screen, SectionLabel, Title } from '@/ui/components';
import { segmentedCorners } from '@/ui/expressive';
import { formatLb, formatLongDate } from '@/ui/format';
import { M3Enter, M3Pressable } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const STATUS_NOTE: Partial<Record<string, string>> = {
  done: 'Done.',
  skipped: 'Skipped. Nothing was moved.',
  sick: 'Sick day.',
  travel: 'Travel day.',
  dropped: "Dropped: it didn't fit anywhere without breaking a rule.",
};

/** Full plan for one day in Material 3 Expressive: strength, mobility, swims, tennis, or rest. */
export default function PlanDayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Number(id);
  const today = todayKey();

  const { data: rows } = useLiveQuery(db.select().from(plannedSessions).where(eq(plannedSessions.id, sessionId)), [sessionId]);
  const row = rows[0];
  const date = row?.date ?? '';
  const { data: changeRows } = useLiveQuery(db.select().from(planChanges).where(eq(planChanges.date, date)), [date]);
  const { data: workoutRows } = useLiveQuery(db.select().from(workoutLogs).where(eq(workoutLogs.plannedSessionId, sessionId)), [sessionId]);
  const { data: activityRows } = useLiveQuery(
    db
      .select()
      .from(activities)
      .where(and(eq(activities.date, date), eq(activities.plannedSessionId, sessionId))),
    [date, sessionId],
  );

  const detail = row?.detail as unknown as SessionDetail | undefined;
  const isStrength = detail?.kind === 'strength' || detail?.kind === 'mobility';

  const built = useMemo(() => (row && isStrength ? previewWorkout(row.sessionType, row.variant) : null), [row?.sessionType, row?.variant, isStrength]);
  const suggestions = useMemo(
    () =>
      built?.exercises.map((e) =>
        suggestWeight(
          e.exercise,
          e.reps,
          exerciseHistory(e.exercise.id, null, 4).map((h) => ({ sets: h.sets })),
        ),
      ) ?? [],
    [built],
  );

  if (!row || !detail) {
    return (
      <Screen edges={['bottom']}>
        <Body dim>That day isn&apos;t in the plan any more.</Body>
      </Screen>
    );
  }

  const type = SESSION_TYPES[row.sessionType];
  const heading = detail.kind === 'swim' ? detail.title : (templateName(row.sessionType) ?? type.label);
  const variant = row.variant === 'easy' ? 'easy version' : row.variant === 'deload' ? 'deload week' : null;
  const subtitle = [
    formatLongDate(row.date),
    row.sessionType === 'rest' ? 'rest' : `${row.targetMin} min`,
    variant,
    row.addOn ? `+${TUNABLES.plan.addOnMin} min core add-on` : null,
    row.movedFrom ? `moved from ${WEEKDAY_LABELS[weekdayOf(row.movedFrom)]}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const workout = workoutRows.find((w) => w.status !== 'abandoned');
  const estimateMin = built ? Math.round(estimateSessionSec(built.exercises) / 60) : null;

  return (
    <>
      <Stack.Screen options={{ title: heading }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <BadgeHeading link={'session-' + sessionId} name={detail.kind}>
            <Title subtitle={subtitle}>{heading}</Title>
          </BadgeHeading>
          {row.status !== 'planned' ? (
            <View style={{ marginBottom: space.sm }}>
              <Chip label={STATUS_NOTE[row.status] ?? row.status} tone={row.status === 'done' ? 'accent' : 'neutral'} />
            </View>
          ) : null}
          {row.reason ? (
            <Card tone="low">
              <Body dim>{row.reason}</Body>
            </Card>
          ) : null}
        </M3Enter>

        {isStrength && built ? (
          <M3Enter index={1}>
            <SectionLabel>
              {built.exercises.length} exercises · {plannedSets(built.exercises)} sets
            </SectionLabel>
            <View style={styles.segStack}>
              {built.exercises.map((e, i) => {
                const suggestion = suggestions[i];
                const unit = e.exercise.loadType === 'time' ? 's' : 'reps';
                const range = e.reps[0] === e.reps[1] ? `${e.reps[0]}` : `${e.reps[0]}–${e.reps[1]}`;
                return (
                  <M3Pressable
                    key={e.exercise.id}
                    onPress={() => router.push(`/exercises/${e.exercise.id}`)}
                    haptic="tap"
                    scaleTo={0.985}
                    style={[styles.tile, segmentedCorners(i === 0, i === built.exercises.length - 1)]}
                  >
                    <View style={styles.row}>
                      <Text style={styles.name} numberOfLines={2}>
                        {i + 1}. {e.exercise.name}
                      </Text>
                      <View style={styles.setBadge}>
                        <Text style={styles.sets}>
                          {e.sets} × {range} {unit}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.meta}>
                      {e.exercise.station} · rest {e.restSec}s{suggestion?.weightKg ? ` · suggested ${formatLb(suggestion.weightKg, 0)}` : ''}
                    </Text>
                    {suggestion?.weightKg ? <Text style={styles.suggestion}>{suggestion.reason}</Text> : null}
                    {e.swapReason ? <Text style={styles.swap}>{e.swapReason}</Text> : null}
                  </M3Pressable>
                );
              })}
            </View>
            {built.notes.length > 0 || estimateMin ? (
              <Card tone="low">
                {built.notes.map((note, i) => (
                  <Body key={i} dim>
                    • {note}
                  </Body>
                ))}
                {estimateMin ? <Body dim>About {estimateMin} min including the warm-up, counting the top of every rep range.</Body> : null}
                <Body dim>Tap an exercise for setup, cues and alternatives. Weights rebuild from your last sessions when you press Start.</Body>
              </Card>
            ) : null}
          </M3Enter>
        ) : null}

        {detail.kind === 'swim' ? (
          <M3Enter index={1}>
            <SectionLabel>
              {detail.totalM.toLocaleString('en-US')} m · {TUNABLES.swim.poolLengthM} m pool
            </SectionLabel>
            <View style={styles.segStack}>
              {detail.steps.map((step, i) => {
                const lengths = lengthsOf(step.distanceM);
                return (
                  <View key={i} style={[styles.tile, segmentedCorners(i === 0, i === detail.steps.length - 1)]}>
                    <View style={styles.row}>
                      <Text style={styles.name}>
                        {i + 1}. {step.label}
                      </Text>
                      <View style={styles.setBadge}>
                        <Text style={styles.sets}>
                          {step.reps} × {step.distanceM} m
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.meta}>
                      {lengths === 1 ? 'one length each' : `${lengths} lengths each`} · rest {step.rest}
                    </Text>
                    <Text style={styles.suggestion}>{step.note}</Text>
                  </View>
                );
              })}
            </View>
            <Card tone="low">
              <Body dim>
                Record it on the watch as a pool swim with the pool set to {TUNABLES.swim.poolLengthM} m. It syncs on its own and ticks this session off.
              </Body>
            </Card>
          </M3Enter>
        ) : null}

        {detail.kind === 'tennis' ? (
          <M3Enter index={1}>
            <SectionLabel>The session</SectionLabel>
            <Card>
              <Body>{row.targetMin} min of tennis.</Body>
              <Body dim>It syncs from the watch on its own if you record it. If you don&apos;t, log it by hand so the week&apos;s load stays right.</Body>
            </Card>
          </M3Enter>
        ) : null}

        {detail.kind === 'rest' ? (
          <M3Enter index={1}>
            <SectionLabel>The session</SectionLabel>
            <Card tone="low">
              <Body>Nothing scheduled.</Body>
              <Body dim>Walking, stretching and an early night all count. A rest day is what makes the rest of the week work.</Body>
            </Card>
          </M3Enter>
        ) : null}

        {row.addOn ? (
          <M3Enter index={2}>
            <Card tone="tertiary">
              <Text style={styles.tertiaryTitle}>Core & hips add-on: {TUNABLES.plan.addOnMin} min</Text>
              <Text style={styles.tertiarySub}>There&apos;s room under the {TUNABLES.schedule.dailyCapMin}-minute cap for it. Start it after the main session.</Text>
            </Card>
          </M3Enter>
        ) : null}

        {activityRows.length > 0 ? (
          <M3Enter index={3}>
            <SectionLabel>What you actually did</SectionLabel>
            <RowGroup>
              {activityRows.map((a) => (
                <RowLink
                  key={a.id}
                  label={a.title ?? a.type}
                  value={`${Math.round(a.durationSec / 60)} min${a.avgHr ? ` · ${a.avgHr} bpm` : ''}`}
                  onPress={() => router.push(`/activity/${a.id}`)}
                />
              ))}
            </RowGroup>
          </M3Enter>
        ) : null}

        {changeRows.length > 0 ? (
          <M3Enter index={4}>
            <SectionLabel>Why this day looks like this</SectionLabel>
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

        {workout ? (
          <Button
            variant={workout.status === 'in_progress' ? 'primary' : 'secondary'}
            label={workout.status === 'in_progress' ? 'Resume this workout' : 'See the logged sets'}
            onPress={() => router.push(`/workout/${workout.id}`)}
          />
        ) : isStrength && row.status === 'planned' && row.date <= today ? (
          <Button
            label="Start the session"
            onPress={() => {
              const { workoutId } = beginWorkout(row.sessionType, row.variant, row.id);
              router.replace(`/workout/${workoutId}`);
            }}
          />
        ) : null}
        {detail.kind === 'tennis' && row.status === 'planned' ? <Button variant="secondary" label="Log tennis" onPress={() => router.push('/log/activity')} /> : null}

        <View style={{ height: space.md }} />
      </Screen>
    </>
  );
}

const styles = themedStyles(() => ({
  segStack: { gap: 3, marginBottom: space.md },
  tile: { backgroundColor: colors.surface, paddingHorizontal: space.lg, paddingVertical: space.md, gap: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  name: { color: colors.onSurface, fontSize: font.body, ...typeface('heading'), flexShrink: 1 },
  setBadge: { backgroundColor: colors.primaryContainer, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  sets: { color: colors.onPrimaryContainer, fontSize: font.small, ...typeface('bodyBold'), fontVariant: ['tabular-nums'] },
  meta: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body') },
  suggestion: { color: colors.onSurfaceVariant, fontSize: font.small - 1, ...typeface('body') },
  swap: { color: colors.tertiary, fontSize: font.small - 1, ...typeface('bodyMedium') },
  tertiaryTitle: { color: colors.onTertiaryContainer, fontSize: font.body, ...typeface('heading') },
  tertiarySub: { color: colors.onTertiaryContainer, opacity: 0.85, fontSize: font.small, ...typeface('body') },
}));
