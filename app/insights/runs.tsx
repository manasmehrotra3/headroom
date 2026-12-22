import { Stack, router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Text, View } from 'react-native';

import { activitiesBetween, type ActivityRow } from '@/db/repos/activityRepo';
import { addDays, todayKey } from '@/domain/dates';
import { paceAtSimilarHr, typicalRunHr } from '@/domain/review';
import { formatDuration, formatPace, metersToMiles, paceSecPerMile } from '@/domain/units';
import { Body, Card, Screen, SCREEN_PADDING, SectionLabel, Title } from '@/ui/components';
import { ConnectedButtonGroup, segmentedCorners } from '@/ui/expressive';
import { formatMonthDay, formatShortDate } from '@/ui/format';
import { M3Pressable } from '@/ui/motion';
import { ScrubChart } from '@/ui/progressCharts';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const RANGES = [
  { id: '42', label: '6 weeks' },
  { id: '90', label: '3 months' },
  { id: '365', label: 'A year' },
] as const;

/** Every run you've done, newest first, with interactive pace and HR scrub charts. */
export default function RunHistory() {
  const today = todayKey();
  const [range, setRange] = useState<(typeof RANGES)[number]['id']>('90');

  const { runs, newestFirst, withPace, paceSeries, hrSeries, refHr, atHr, totalMiles, totalMin } = useMemo(() => {
    const all = activitiesBetween(addDays(today, -Number(range)), today)
      .filter((a) => a.type === 'run' && a.duplicateOf === null)
      .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
    const paceRuns = all.filter((r) => r.distanceM !== null && r.distanceM > 400);
    const hr = typicalRunHr(all);
    return {
      runs: all,
      newestFirst: [...all].reverse(),
      withPace: paceRuns,
      paceSeries: paceRuns.map((r) => Math.round(paceSecPerMile(r.distanceM!, r.durationSec))),
      hrSeries: all.map((r) => r.avgHr),
      refHr: hr,
      atHr:
        hr === null
          ? null
          : paceAtSimilarHr(
              paceRuns.map((r) => ({ date: r.date, paceSecPerMile: paceSecPerMile(r.distanceM!, r.durationSec), avgHr: r.avgHr ?? 0 })),
              hr,
            ),
      totalMiles: paceRuns.reduce((sum, r) => sum + metersToMiles(r.distanceM!), 0),
      totalMin: all.reduce((sum, r) => sum + r.durationSec / 60, 0),
    };
  }, [today, range]);

  const renderRun = useCallback(
    ({ item: run, index }: { item: ActivityRow; index: number }) => {
      const pace = run.distanceM && run.distanceM > 400 ? paceSecPerMile(run.distanceM, run.durationSec) : null;
      return (
        <M3Pressable
          style={[styles.row, segmentedCorners(index === 0, index === newestFirst.length - 1)]}
          onPress={() => router.push(`/activity/${run.id}`)}
          haptic="tap"
          scaleTo={0.985}
        >
          <View style={{ flex: 1 }}>
            <View style={styles.rowTop}>
              <Text style={styles.title} numberOfLines={1}>
                {formatShortDate(run.date)} · {run.title}
              </Text>
              {run.fitDetail ? (
                <View style={styles.fitBadge}>
                  <Text style={styles.fitBadgeText}>FIT</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.meta}>
              {run.distanceM ? `${metersToMiles(run.distanceM).toFixed(2)} mi · ` : ''}
              {formatDuration(run.durationSec)}
              {pace ? ` · ${formatPace(pace)}` : ''}
            </Text>
            <Text style={styles.meta}>
              {run.avgHr ? `avg HR ${run.avgHr}` : 'no heart rate'}
              {run.trimp ? ` · TRIMP ${Math.round(run.trimp)}` : ''}
              {run.rpe ? ` · RPE ${run.rpe}${run.rpeEstimated ? ' (est)' : ''}` : ''}
            </Text>
          </View>
          <Text style={styles.chev}>›</Text>
        </M3Pressable>
      );
    },
    [newestFirst.length],
  );

  return (
    <>
      <Stack.Screen options={{ title: 'Run history' }} />
      <Screen edges={['bottom']} scroll={false}>
        <FlatList
          data={newestFirst}
          keyExtractor={(run) => String(run.id)}
          renderItem={renderRun}
          ItemSeparatorComponent={() => <View style={{ height: 3 }} />}
          contentContainerStyle={SCREEN_PADDING}
          ListHeaderComponent={
            <>
              <Title subtitle={`${runs.length} runs · ${totalMiles.toFixed(1)} mi · ${Math.round(totalMin / 60)} h`}>Runs</Title>
              <View style={{ marginBottom: space.md }}>
                <ConnectedButtonGroup options={RANGES} value={range} onChange={setRange} size="large" />
              </View>

              {paceSeries.length > 1 ? (
                <ScrubChart
                  title="Pace per mile"
                  headline={formatPace(paceSeries.at(-1)!)}
                  caption="Higher on the chart is faster"
                  kind="line"
                  invert
                  series={[{ label: 'Pace', color: colors.sportRun, values: paceSeries }]}
                  labels={withPace.map((r) => formatMonthDay(r.date))}
                  formatAxis={(v) => formatPace(v).replace(' /mi', '')}
                  describe={(i) => ({ headline: formatPace(paceSeries[i]), caption: `${formatShortDate(withPace[i].date)} · ${metersToMiles(withPace[i].distanceM!).toFixed(2)} mi` })}
                />
              ) : null}

              {hrSeries.filter(Boolean).length > 1 ? (
                <ScrubChart
                  title="Average heart rate"
                  headline={hrSeries.at(-1) ? `${hrSeries.at(-1)} bpm` : '—'}
                  caption="Latest run average"
                  kind="line"
                  series={[{ label: 'HR', color: colors.danger, values: hrSeries }]}
                  labels={runs.map((r) => formatMonthDay(r.date))}
                  formatAxis={(v) => `${Math.round(v)}`}
                  describe={(i) => ({ headline: hrSeries[i] ? `${hrSeries[i]} bpm` : 'No HR', caption: formatShortDate(runs[i].date) })}
                />
              ) : null}

              {atHr && atHr.changeSecPerMile !== null ? (
                <Card tone="primary">
                  <Text style={styles.atHrTitle}>
                    At a similar effort ({refHr} bpm) you&apos;re {Math.abs(Math.round(atHr.changeSecPerMile))} s/mi {atHr.changeSecPerMile <= 0 ? 'faster' : 'slower'} than at the start of this range.
                  </Text>
                  <Text style={styles.atHrSub}>Comparing runs at the same heart rate is the fairest read on fitness: it takes weather, hills and effort out of it.</Text>
                </Card>
              ) : null}

              <SectionLabel>Every run</SectionLabel>
            </>
          }
          ListEmptyComponent={
            <Card tone="low">
              <Body dim>No runs in this range yet.</Body>
            </Card>
          }
        />
      </Screen>
    </>
  );
}

const styles = themedStyles(() => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { color: colors.onSurface, fontSize: font.body, ...typeface('heading'), flexShrink: 1 },
  fitBadge: {
    backgroundColor: colors.tertiaryContainer,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  fitBadgeText: { color: colors.onTertiaryContainer, fontSize: 10, ...typeface('label') },
  meta: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), marginTop: 2, fontVariant: ['tabular-nums'] },
  chev: { color: colors.onSurfaceVariant, fontSize: font.large },
  atHrTitle: { color: colors.onPrimaryContainer, fontSize: font.body, ...typeface('heading'), lineHeight: 21 },
  atHrSub: { color: colors.onPrimaryContainer, opacity: 0.84, fontSize: font.small, ...typeface('body'), lineHeight: 19 },
}));
