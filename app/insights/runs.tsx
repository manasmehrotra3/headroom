import { and, asc, gte, isNull, lte, sql } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { db } from '@/db/client';
import { activities, ACTIVITY_TYPES, type ActivityType } from '@/db/schema';
import { todayKey } from '@/domain/dates';
import { historyStart, isProgressRange, PROGRESS_RANGES, type HistoryRange } from '@/domain/progress';
import { paceAtSimilarHr, typicalRunHr } from '@/domain/review';
import { formatDuration, formatPace, METERS_PER_MILE, metersToMiles, paceSecPerMile } from '@/domain/units';
import { Body, Card, Screen, SCREEN_PADDING, SectionLabel } from '@/ui/components';
import { ConnectedButtonGroup, segmentedCorners } from '@/ui/expressive';
import { formatHoursMinutes, formatMonthDay, formatShortDate } from '@/ui/format';
import { ACTIVITY_ICONS, CheckIcon, ExpandIcon, WorkoutsIcon } from '@/ui/icons';
import { M3Enter, M3Pressable, M3Sheet } from '@/ui/motion';
import { ScrubChart } from '@/ui/progressCharts';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const EXTRA_RANGES = [
  { id: '6W', label: '6 weeks' },
  { id: '3M', label: '3 months' },
  { id: 'all', label: 'All time' },
] as const;

const labels: Record<ActivityType, string> = {
  run: 'Run', cycling: 'Cycling', swim: 'Swim', tennis: 'Tennis', strength: 'Strength training', walk: 'Walk', yoga: 'Yoga', other: 'Other',
};
const categories = ['all', 'run', 'cycling', 'swim', 'strength', 'tennis', 'walk', 'yoga', 'other'] as const;
type Filter = ActivityType | 'all';
const categoryName = (key: Filter) => key === 'all' ? 'All workouts' : labels[key];
const categoryIcon = (key: Filter) => key === 'all' ? WorkoutsIcon : ACTIVITY_ICONS[key];

function sportTint(sport: ActivityType) {
  switch (sport) {
    case 'run': return colors.sportRun;
    case 'swim': return colors.sportSwim;
    case 'cycling': return colors.sportCycling;
    case 'tennis': return colors.warning;
    case 'strength': return colors.success;
    case 'yoga': return colors.tertiary;
    default: return colors.onSurfaceVariant;
  }
}

export default function WorkoutHistory() {
  const today = todayKey();
  const params = useLocalSearchParams<{ sport?: string; range?: string }>();
  const [sport, setSport] = useState<Filter>(() => ACTIVITY_TYPES.find((id) => id === params.sport) ?? 'all');
  const [selecting, setSelecting] = useState(false);
  const { height } = useWindowDimensions();
  const SportIcon = categoryIcon(sport);
  const [range, setRange] = useState<HistoryRange>(isProgressRange(params.range) ? params.range : '3M');
  const [moreRanges, setMoreRanges] = useState(false);
  const extra = isProgressRange(range) ? 'More' : range === 'all' ? 'All' : range;
  const from = historyStart(range, today);
  // Fetch only summary fields, even when browsing years of FIT recordings.
  const { data: history } = useLiveQuery(db.select({
    id: activities.id, date: activities.date, type: activities.type, title: activities.title, durationSec: activities.durationSec,
    distanceM: activities.distanceM, avgHr: activities.avgHr, rpe: activities.rpe, rpeEstimated: activities.rpeEstimated,
    trimp: activities.trimp, hasFit: sql<number>`${activities.fitDetail} IS NOT NULL`,
  }).from(activities).where(and(isNull(activities.duplicateOf), gte(activities.date, from), lte(activities.date, today)))
    .orderBy(asc(activities.startedAt)), [from, today]);
  const rows = useMemo(() => sport === 'all' ? history : history.filter((r) => r.type === sport), [history, sport]);
  const counts = useMemo(() => {
    const bySport = new Map<Filter, number>([['all', history.length]]);
    for (const r of history) bySport.set(r.type, (bySport.get(r.type) ?? 0) + 1);
    return bySport;
  }, [history]);

  const { newestFirst, withPace, paceSeries, hrSeries, refHr, atHr, totalMiles, totalMin } = useMemo(() => {
    const all = rows;
    const paceRuns = sport === 'run' ? all.filter((r) => r.distanceM !== null && r.distanceM > 400) : [];
    const hr = typicalRunHr(all);
    return {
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
      totalMiles: all.reduce((sum, r) => sum + metersToMiles(r.distanceM ?? 0), 0),
      totalMin: all.reduce((sum, r) => sum + r.durationSec / 60, 0),
    };
  }, [rows, sport]);

  const renderWorkout = useCallback(
    ({ item: workout, index }: { item: (typeof rows)[number]; index: number }) => {
      const Icon = ACTIVITY_ICONS[workout.type];
      const name = workout.title.trim();
      const showName = name && name.toLowerCase() !== labels[workout.type].toLowerCase() && name.toLowerCase() !== workout.type;
      const pace = workout.type === 'run' && workout.distanceM && workout.distanceM > 400 ? paceSecPerMile(workout.distanceM, workout.durationSec) : null;
      return (
        <M3Pressable
          style={[styles.row, segmentedCorners(index === 0, index === newestFirst.length - 1)]}
          onPress={() => router.push(`/activity/${workout.id}`)}
          haptic="tap"
          scaleTo={0.985}
        >
          <View style={styles.iconWell}><Icon size={23} color={sportTint(workout.type)} /></View>
          <View style={{ flex: 1 }}>
            <View style={styles.rowTop}>
              <Text style={styles.title} numberOfLines={1}>{showName ? name : labels[workout.type]}</Text>
              <Text style={styles.duration}>{formatDuration(workout.durationSec)}</Text>
            </View>
            <Text style={styles.meta}>
              {formatShortDate(workout.date)}{workout.date.slice(0, 4) !== today.slice(0, 4) ? ', ' + workout.date.slice(0, 4) : ''}
              {workout.distanceM ? ' · ' + (workout.type === 'swim' ? Math.round(workout.distanceM) + ' m' : metersToMiles(workout.distanceM).toFixed(2) + ' mi') : ''}
              {pace ? ' · ' + formatPace(pace) : ''}
            </Text>
            <View style={styles.detailRow}>
              {workout.avgHr ? <Text style={styles.meta}>{workout.avgHr} bpm</Text> : null}
              {workout.rpe ? <Text style={styles.meta}>RPE {workout.rpe}{workout.rpeEstimated ? ' est.' : ''}</Text> : null}
              {workout.trimp ? <Text style={styles.meta}>TRIMP {Math.round(workout.trimp)}</Text> : null}
              {workout.hasFit ? <View style={styles.fitBadge}><Text style={styles.fitBadgeText}>FIT</Text></View> : null}
            </View>
          </View>
        </M3Pressable>
      );
    },
    [newestFirst.length, today],
  );

  return (
    <>
      <Stack.Screen options={{ title: 'All workout history' }} />
      <Screen edges={['bottom']} scroll={false}>
        <FlatList
          data={newestFirst}
          keyExtractor={(workout) => String(workout.id)}
          renderItem={renderWorkout}
          ItemSeparatorComponent={() => <View style={{ height: 3 }} />}
          contentContainerStyle={SCREEN_PADDING}
          ListHeaderComponent={
            <>
              <M3Enter index={0} style={styles.filters}>
                <M3Pressable
                  accessibilityRole="button"
                  accessibilityLabel={'Choose workout type, ' + categoryName(sport)}
                  accessibilityState={{ expanded: selecting }}
                  onPress={() => setSelecting(true)}
                  morphRadius={{ rest: radius.lg, pressed: radius.md }}
                  style={styles.selector}
                >
                  <View style={styles.selectorIcon}><SportIcon color={colors.onPrimary} size={26} /></View>
                  <M3Enter key={sport} direction="fade" style={{ flex: 1 }}>
                    <Text style={styles.category}>{categoryName(sport)}</Text>
                    <Text style={styles.summary}>
                      {rows.length} {rows.length === 1 ? 'session' : 'sessions'} · {formatHoursMinutes(Math.round(totalMin))}
                      {totalMiles && sport !== 'all' ? ' · ' + (sport === 'swim' ? Math.round(totalMiles * METERS_PER_MILE) + ' m' : totalMiles.toFixed(1) + ' mi') : ''}
                    </Text>
                  </M3Enter>
                  <View style={styles.expand}><ExpandIcon size={21} color={colors.onPrimaryContainer} /></View>
                </M3Pressable>
                <ConnectedButtonGroup
                  options={[...PROGRESS_RANGES, { id: 'more', label: extra, dropdown: true }]}
                  value={isProgressRange(range) ? range : 'more'}
                  onChange={(id) => isProgressRange(id) ? setRange(id) : setMoreRanges(true)}
                  size="compact" fullWidth
                />
              </M3Enter>

              <M3Enter key={sport + range} index={1}>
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

              {sport !== 'all' && hrSeries.filter(Boolean).length > 1 ? (
                <ScrubChart
                  title="Average heart rate"
                  headline={hrSeries.at(-1) ? `${hrSeries.at(-1)} bpm` : '—'}
                  caption="Latest workout average"
                  kind="line"
                  series={[{ label: 'HR', color: colors.danger, values: hrSeries }]}
                  labels={rows.map((r) => formatMonthDay(r.date))}
                  formatAxis={(v) => `${Math.round(v)}`}
                  describe={(i) => ({ headline: hrSeries[i] ? `${hrSeries[i]} bpm` : 'No HR', caption: formatShortDate(rows[i].date) })}
                />
              ) : null}

              {atHr && atHr.changeSecPerMile !== null ? (
                <Card tone="primary">
                  <Text style={styles.atHrTitle}>
                    At a similar effort ({refHr} bpm) you&apos;re {Math.abs(Math.round(atHr.changeSecPerMile))} s/mi {atHr.changeSecPerMile <= 0 ? 'faster' : 'slower'} than at the start of this range.
                  </Text>
                  <Text style={styles.atHrSub}>Weather and elevation can still affect pace at a similar heart rate.</Text>
                </Card>
              ) : null}

              </M3Enter>
              <SectionLabel>Newest first</SectionLabel>
            </>
          }
          ListEmptyComponent={
            <Card tone="low">
              <Body dim>No matching workouts. Try another sport or date range.</Body>
            </Card>
          }
        />
      </Screen>
      <M3Sheet visible={moreRanges} onClose={() => setMoreRanges(false)}>
        <Text style={styles.sheetTitle}>More date ranges</Text>
        {EXTRA_RANGES.map(({ id, label }) => (
          <M3Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: range === id }}
            style={[styles.selector, range !== id && { backgroundColor: colors.surfaceHigh }]}
            onPress={() => { setRange(id); setMoreRanges(false); }} haptic="select">
            <Text style={[styles.optionName, range === id && { color: colors.onPrimaryContainer }]}>{label}</Text>
            {range === id ? <CheckIcon color={colors.onPrimaryContainer} size={20} /> : null}
          </M3Pressable>
        ))}
      </M3Sheet>
      <M3Sheet visible={selecting} onClose={() => setSelecting(false)}>
        <Text style={styles.sheetTitle}>Workout type</Text>
        <ScrollView style={{ maxHeight: height * 0.62 }} contentContainerStyle={{ gap: space.sm }}>
          {[0, 3, 6].map((start, i) => (
            <M3Enter key={start} index={i} style={styles.gridRow}>
              {categories.slice(start, start + 3).map((id) => {
                const Icon = categoryIcon(id);
                const selected = id === sport;
                const tint = selected ? colors.onPrimary : id === 'all' ? colors.primary : sportTint(id);
                return (
                  <M3Pressable key={id} accessibilityRole="button" accessibilityState={{ selected }}
                    accessibilityLabel={categoryName(id) + ', ' + (counts.get(id) ?? 0) + ' workouts'}
                    style={[styles.option, selected && styles.selected]}
                    morphRadius={{ rest: selected ? radius.xl : radius.md, pressed: radius.sm }}
                    haptic="select" onPress={() => { setSport(id); setSelecting(false); }}>
                    <Icon size={26} color={tint} />
                    <Text style={[styles.optionName, selected && { color: colors.onPrimary }]}>
                      {id === 'strength' ? 'Strength' : id === 'all' ? 'All' : categoryName(id)}
                    </Text>
                    <Text style={[styles.count, selected && { color: colors.onPrimary }]}>{counts.get(id) ?? 0}</Text>
                    {selected ? <View style={styles.checked}><CheckIcon color={tint} size={15} /></View> : null}
                  </M3Pressable>
                );
              })}
            </M3Enter>
          ))}
        </ScrollView>
      </M3Sheet>
    </>
  );
}

const styles = themedStyles(() => ({
  filters: { gap: space.md, marginBottom: space.md },
  selector: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.primaryContainer, padding: space.lg, borderRadius: radius.lg },
  selectorIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.primary },
  category: { color: colors.onPrimaryContainer, fontSize: font.large + 2, ...typeface('title') },
  summary: { color: colors.onPrimaryContainer, opacity: 0.86, fontSize: font.small, ...typeface('body'), marginTop: 3 },
  expand: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: colors.scrimSoft },
  sheetTitle: { fontSize: font.title, color: colors.onSurface, ...typeface('title'), marginBottom: space.xs },
  gridRow: { flexDirection: 'row', gap: space.sm },
  option: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: space.lg, gap: space.xs, backgroundColor: colors.surfaceHigh },
  selected: { backgroundColor: colors.primary },
  optionName: { color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  count: { fontSize: font.small, color: colors.onSurfaceVariant, ...typeface('metric') },
  checked: { position: 'absolute', right: 10, top: 10 },
  iconWell: { width: 42, height: 42, marginRight: space.xs, borderRadius: radius.pill, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  duration: { fontSize: font.body, ...typeface('metric'), color: colors.onSurface, fontVariant: ['tabular-nums'] },
  detailRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm, marginTop: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  title: { color: colors.onSurface, fontSize: font.body, ...typeface('heading'), flexShrink: 1 },
  fitBadge: {
    backgroundColor: colors.tertiaryContainer,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  fitBadgeText: { color: colors.onTertiaryContainer, fontSize: 10, ...typeface('label') },
  meta: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), marginTop: 2, fontVariant: ['tabular-nums'] },
  atHrTitle: { color: colors.onPrimaryContainer, fontSize: font.body, ...typeface('heading'), lineHeight: 21 },
  atHrSub: { color: colors.onPrimaryContainer, opacity: 0.84, fontSize: font.small, ...typeface('body'), lineHeight: 19 },
}));
