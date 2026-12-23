import { BadgeHeading } from '@/ui/SharedBadge';
import { eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Text, View } from 'react-native';

import { db } from '@/db/client';
import { upsertActivity } from '@/db/repos/activityRepo';
import { currentVdot, setSessionStatus } from '@/db/repos/planRepo';
import { activities, plannedSessions } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import { compareRun, type RunPlan } from '@/domain/running/workouts';
import { formatPace } from '@/domain/units';
import { recomputeRange } from '@/sync/syncService';
import { Body, Button, Card, Screen, SectionLabel, Title } from '@/ui/components';
import { segmentedCorners } from '@/ui/expressive';
import { formatLongDate } from '@/ui/format';
import { M3Enter } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

/** Structured run in Material 3 Expressive: segmented steps with VDOT paces and planned vs actual. */
export default function RunScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessionId = Number(id);
  const { data: rows } = useLiveQuery(db.select().from(plannedSessions).where(eq(plannedSessions.id, sessionId)));
  const session = rows[0];
  const { data: activityRows } = useLiveQuery(
    db
      .select()
      .from(activities)
      .where(eq(activities.id, session?.activityId ?? -1)),
    [session?.activityId],
  );
  const activity = activityRows[0];
  const plan = session?.detail as unknown as RunPlan | undefined;
  const vdot = useDbValue(() => currentVdot(), []);

  if (!session || !plan || plan.kind !== 'run') {
    return (
      <Screen edges={['bottom']}>
        <Body dim>Not a run.</Body>
      </Screen>
    );
  }

  const markDone = () =>
    Alert.alert('Mark as done?', "Use this if the watch didn't record it. The planned duration is logged at RPE 5.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Mark done',
        onPress: () => {
          const startedAt = new Date(`${session.date}T07:00:00`);
          const activityId = upsertActivity({
            source: 'manual',
            type: 'run',
            title: plan.title,
            startedAt,
            endedAt: new Date(startedAt.getTime() + plan.totalMin * 60000),
            rpe: 5,
            rpeEstimated: false,
            plannedSessionId: session.id,
          });
          setSessionStatus(session.id, 'done', activityId);
          recomputeRange(session.date, session.date);
          router.back();
        },
      },
    ]);

  const comparison = activity ? compareRun(plan, { durationSec: activity.durationSec, distanceM: activity.distanceM, avgHr: activity.avgHr }) : null;

  return (
    <>
      <Stack.Screen options={{ title: plan.title }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <BadgeHeading link={'session-' + sessionId} name={'run'}>
            <Title subtitle={`${formatLongDate(session.date)} · ${plan.totalMin} min · ≈${plan.estimatedMiles.toFixed(1)} mi`}>{plan.title}</Title>
          </BadgeHeading>
          {session.reason ? (
            <Card tone="low">
              <Body dim>{session.reason}</Body>
            </Card>
          ) : null}
        </M3Enter>

        <M3Enter index={1}>
          <SectionLabel>Structure</SectionLabel>
          <View style={styles.segStack}>
            {plan.steps.map((step, i) => (
              <View key={i} style={[styles.stepRow, segmentedCorners(i === 0, i === plan.steps.length - 1)]}>
                <Text style={styles.stepTitle}>
                  {step.reps && step.reps > 1 ? `${step.reps} × ` : ''}
                  {step.minutes} min {step.label}
                </Text>
                <View style={styles.paceBadge}>
                  <Text style={styles.paceText}>{step.paceSecPerMile ? formatPace(step.paceSecPerMile) : 'by feel'}</Text>
                </View>
              </View>
            ))}
          </View>
          <Card tone="low">
            <Body dim>
              {vdot ? `Paces from VDOT ${vdot.toFixed(1)}. ` : 'Add a 5K time in Settings → Running to get paces. '}
              Easy should feel conversational; tempo is &ldquo;comfortably hard&rdquo;; intervals are hard but repeatable.
            </Body>
          </Card>
        </M3Enter>

        <M3Enter index={2}>
          <SectionLabel>Planned vs actual</SectionLabel>
          {comparison && activity ? (
            <Card tone="primary">
              <Text style={styles.verdict}>{comparison.verdict}</Text>
              <Text style={styles.verdictMeta}>
                Distance {comparison.actualMiles?.toFixed(2) ?? '—'} mi vs ≈{comparison.plannedMiles.toFixed(2)} · Time {Math.round(comparison.actualMin)} vs {comparison.plannedMin}{' '}
                min
                {comparison.avgHr ? ` · Avg HR ${comparison.avgHr}` : ''}
                {activity.trimp ? ` · TRIMP ${Math.round(activity.trimp)}` : ''}
              </Text>
              <Button
                variant="secondary"
                label={activity.fitDetail ? 'Inspect FIT laps & zones' : 'Open activity details'}
                onPress={() => router.push(`/activity/${activity.id}`)}
              />
            </Card>
          ) : (
            <Card>
              <Body dim>Once the run syncs from your watch it appears here automatically. If it didn&apos;t record, mark it done by hand.</Body>
              {session.status === 'planned' ? <Button variant="secondary" label="Mark as done" onPress={markDone} /> : null}
            </Card>
          )}
        </M3Enter>

        {session.addOn ? (
          <M3Enter index={3}>
            <Card tone="tertiary">
              <Text style={styles.addOnTitle}>After the run: 10-min core & hips</Text>
              <Text style={styles.addOnSub}>There&apos;s room under the cap for the add-on. Start it from Today once you&apos;re back.</Text>
            </Card>
          </M3Enter>
        ) : null}
        <View style={{ height: space.md }} />
      </Screen>
    </>
  );
}

const styles = themedStyles(() => ({
  segStack: { gap: 3, marginBottom: space.md },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  stepTitle: { color: colors.onSurface, fontSize: font.body, ...typeface('heading'), flexShrink: 1 },
  paceBadge: { backgroundColor: colors.primaryContainer, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  paceText: { color: colors.onPrimaryContainer, fontSize: font.small, ...typeface('bodyBold'), fontVariant: ['tabular-nums'] },
  verdict: { color: colors.onPrimaryContainer, fontSize: font.body, ...typeface('heading'), lineHeight: 21 },
  verdictMeta: { color: colors.onPrimaryContainer, opacity: 0.85, fontSize: font.small, ...typeface('body'), lineHeight: 19 },
  addOnTitle: { color: colors.onTertiaryContainer, fontSize: font.body, ...typeface('heading') },
  addOnSub: { color: colors.onTertiaryContainer, opacity: 0.85, fontSize: font.small, ...typeface('body') },
}));
