import { BadgeHeading } from '@/ui/SharedBadge';
import { eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Text, View } from 'react-native';

import { db } from '@/db/client';
import { upsertActivity } from '@/db/repos/activityRepo';
import { setSessionStatus } from '@/db/repos/planRepo';
import { currentBikeZones } from '@/db/repos/raceRepo';
import { activities, plannedSessions } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import { zoneTarget, type BikePlan } from '@/domain/cycling/workouts';
import { metersToMiles } from '@/domain/units';
import { recomputeRange } from '@/sync/syncService';
import { Body, Button, Card, Screen, SectionLabel, Title } from '@/ui/components';
import { segmentedCorners } from '@/ui/expressive';
import { formatLongDate } from '@/ui/format';
import { M3Enter } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

/** Structured ride in Material 3 Expressive: segmented steps, HR zones, brick run, and planned vs actual. */
export default function RideScreen() {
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
  const plan = session?.detail as unknown as BikePlan | undefined;
  const zones = useDbValue(() => currentBikeZones(), []);

  if (!session || !plan || plan.kind !== 'bike') {
    return (
      <Screen edges={['bottom']}>
        <Body dim>Not a ride.</Body>
      </Screen>
    );
  }

  const markDone = () =>
    Alert.alert('Mark as done?', "Use this if the watch didn't record it. The planned duration is logged at RPE 5.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Mark done',
        onPress: () => {
          const startedAt = new Date(`${session.date}T08:00:00`);
          const activityId = upsertActivity({
            source: 'manual',
            type: 'cycling',
            title: plan.title,
            startedAt,
            endedAt: new Date(startedAt.getTime() + (plan.totalMin + plan.brickRunMin) * 60000),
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

  return (
    <>
      <Stack.Screen options={{ title: plan.title }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <BadgeHeading link={'session-' + sessionId} name={'bike'}>
            <Title
            subtitle={`${formatLongDate(session.date)} · ${plan.totalMin} min${plan.brickRunMin ? ` + ${plan.brickRunMin} min run` : ''} · ${plan.indoor ? 'indoors on the trainer' : 'outdoors'}`}
          >
            {plan.title}
          </Title>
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
                <View style={styles.stepTop}>
                  <Text style={styles.stepTitle}>
                    {step.reps && step.reps > 1 ? `${step.reps} × ` : ''}
                    {step.minutes} min {step.label}
                  </Text>
                  <View style={styles.zoneBadge}>
                    <Text style={styles.zoneText}>{zoneTarget(step.zone, zones)}</Text>
                  </View>
                </View>
                <Text style={styles.cadence}>{step.cadence}</Text>
              </View>
            ))}
          </View>
        </M3Enter>

        {plan.brickRunMin > 0 ? (
          <M3Enter index={2}>
            <Card tone="tertiary">
              <Text style={styles.brickTitle}>Brick run: {plan.brickRunMin} min straight off the bike</Text>
              <Text style={styles.brickSub}>
                Rack the bike and go. The first few minutes feel strange; that&apos;s the point. Run easy, shorter strides, higher cadence.
              </Text>
            </Card>
          </M3Enter>
        ) : null}

        <M3Enter index={3}>
          <Card tone="low">
            <Body dim>
              {zones
                ? `Zones from an estimated cycling max of ${zones.maxHr} bpm (about 10 below your running max).`
                : 'Add your max heart rate in Settings → Running to get heart-rate zones; until then use the RPE cues.'}
            </Body>
          </Card>

          <SectionLabel>Planned vs actual</SectionLabel>
          {activity ? (
            <Card tone="primary">
              <Text style={styles.verdict}>
                Rode {activity.distanceM ? `${metersToMiles(activity.distanceM).toFixed(1)} mi` : ''} in {Math.round(activity.durationSec / 60)} min (planned {plan.totalMin}).
              </Text>
              <Text style={styles.verdictMeta}>
                {activity.avgHr ? `Avg HR ${activity.avgHr}` : 'No heart rate'}
                {activity.distanceM ? ` · ${((activity.distanceM / 1000 / activity.durationSec) * 3600).toFixed(1)} km/h average` : ''}
              </Text>
              <Button
                variant="secondary"
                label={activity.fitDetail ? 'Inspect FIT laps & zones' : 'Open activity details'}
                onPress={() => router.push(`/activity/${activity.id}`)}
              />
            </Card>
          ) : (
            <Card>
              <Body dim>Once the ride syncs from your watch it appears here. If it didn&apos;t record, mark it done by hand.</Body>
              {session.status === 'planned' ? <Button variant="secondary" label="Mark as done" onPress={markDone} /> : null}
            </Card>
          )}
        </M3Enter>
        <View style={{ height: space.md }} />
      </Screen>
    </>
  );
}

const styles = themedStyles(() => ({
  segStack: { gap: 3, marginBottom: space.md },
  stepRow: { backgroundColor: colors.surface, paddingHorizontal: space.lg, paddingVertical: space.md, gap: 4 },
  stepTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  stepTitle: { color: colors.onSurface, fontSize: font.body, ...typeface('heading'), flexShrink: 1 },
  zoneBadge: { backgroundColor: colors.primaryContainer, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, flexShrink: 1 },
  zoneText: { color: colors.onPrimaryContainer, fontSize: font.caption + 1, ...typeface('bodyBold') },
  cadence: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body') },
  brickTitle: { color: colors.onTertiaryContainer, fontSize: font.body, ...typeface('heading') },
  brickSub: { color: colors.onTertiaryContainer, opacity: 0.85, fontSize: font.small, ...typeface('body'), lineHeight: 19 },
  verdict: { color: colors.onPrimaryContainer, fontSize: font.body, ...typeface('heading') },
  verdictMeta: { color: colors.onPrimaryContainer, opacity: 0.85, fontSize: font.small, ...typeface('body') },
}));
