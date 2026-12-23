import { and, desc, gte, isNull, lte } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { db } from '@/db/client';
import { activities, plannedSessions, type ActivityType } from '@/db/schema';
import { daysBetween, startOfWeek, startOfYear, fromDateKey, todayKey, type DateKey } from '@/domain/dates';
import {
  buildHeatmapGrid,
  buildMonthGrid,
  computeStreaks,
  formatMonthTitle,
  monthConsistency,
  monthGridBounds,
  shiftMonth,
  type CalendarDayCell,
  type HeatmapDayCell,
  type HeatmapLevel,
} from '@/domain/trainingCalendar';
import { formatDuration, metersToMiles } from '@/domain/units';
import { Chip } from '@/ui/cards';
import { Body, Button, Card, RowGroup, RowLink, Screen, SectionLabel } from '@/ui/components';
import { AnimatedLinearBar, ConnectedButtonGroup, ScallopBadge, segmentedCorners } from '@/ui/expressive';
import { formatHoursMinutes, formatLongDate } from '@/ui/format';
import { M3Enter, M3Expand, M3PopValue, M3Pressable } from '@/ui/motion';
import { colorScheme, colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const DAY_HEADERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

const SPORT_META: Record<ActivityType, { label: string; color: () => string }> = {
  run: { label: 'Run', color: () => colors.sportRun },
  cycling: { label: 'Ride', color: () => colors.sportCycling },
  swim: { label: 'Swim', color: () => colors.sportSwim },
  strength: { label: 'Strength', color: () => colors.success },
  tennis: { label: 'Tennis', color: () => colors.warning },
  walk: { label: 'Walk', color: () => colors.tertiary },
  yoga: { label: 'Yoga', color: () => colors.secondary },
  other: { label: 'Other', color: () => colors.outline },
};

const FILTER_OPTIONS: readonly { id: ActivityType | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'run', label: 'Run' },
  { id: 'cycling', label: 'Ride' },
  { id: 'swim', label: 'Swim' },
  { id: 'strength', label: 'Strength' },
  { id: 'tennis', label: 'Tennis' },
];

const VIEW_MODE_OPTIONS = [
  { id: 'month', label: 'Month' },
  { id: 'heatmap', label: '6M Heatmap' },
  { id: 'YTD', label: 'YTD' },
] as const;

type CalendarViewMode = (typeof VIEW_MODE_OPTIONS)[number]['id'];


const HEATMAP_OPACITY: Record<HeatmapLevel, number> = { 0: 0, 1: 0.32, 2: 0.56, 3: 0.78, 4: 1 };

/**
 * Month training calendar colored by sport, highlighting consistency, streaks, planned rest,
 * and missed gaps. Tap any day to inspect sessions or open full FIT details.
 */
export default function TrainingCalendarScreen() {
  const today = todayKey();
  const todayDate = fromDateKey(today);
  const params = useLocalSearchParams<{ range?: string }>();
  const [viewMode, setViewMode] = useState<CalendarViewMode>(params.range === 'YTD' ? 'YTD' : 'month');
  const yearStart = startOfYear(today);
  const ytd = viewMode === 'YTD';
  const weekCount = ytd ? 1 + daysBetween(startOfWeek(yearStart), startOfWeek(today)) / 7 : 26;
  const [cursor, setCursor] = useState(() => ({ year: todayDate.getFullYear(), month: todayDate.getMonth() }));
  const [monthDir, setMonthDir] = useState<'up' | 'left' | 'right' | 'fade'>('fade');
  const [selectedDate, setSelectedDate] = useState<DateKey>(today);
  const [sportFilter, setSportFilter] = useState<ActivityType | 'all'>('all');
  const heatmapScrollRef = useRef<ScrollView>(null);

  const bounds = useMemo(() => monthGridBounds(cursor.year, cursor.month), [cursor.year, cursor.month]);

  // All non-duplicate activity dates across history for accurate streak calculations.
  const { data: allActivityRows } = useLiveQuery(
    db
      .select({
        id: activities.id,
        date: activities.date,
        type: activities.type,
        title: activities.title,
        durationSec: activities.durationSec,
        distanceM: activities.distanceM,
        avgHr: activities.avgHr,
        rpe: activities.rpe,
        fitDetail: activities.fitDetail,
      })
      .from(activities)
      .where(isNull(activities.duplicateOf))
      .orderBy(desc(activities.startedAt)),
    [],
  );

  // Planned sessions for the visible month grid + recent history for rest/sick/travel streaks.
  const { data: allPlannedRows } = useLiveQuery(
    db
      .select({
        id: plannedSessions.id,
        date: plannedSessions.date,
        sessionType: plannedSessions.sessionType,
        status: plannedSessions.status,
      })
      .from(plannedSessions)
      .where(and(gte(plannedSessions.date, bounds.from < '2025-01-01' ? bounds.from : '2025-01-01'), lte(plannedSessions.date, bounds.to))),
    [bounds.from, bounds.to],
  );

  const allCalendarActivities = useMemo(
    () =>
      allActivityRows.map((a) => ({
        id: a.id,
        date: a.date,
        type: a.type,
        title: a.title,
        durationSec: a.durationSec,
        distanceM: a.distanceM,
        avgHr: a.avgHr,
        rpe: a.rpe,
        hasFit: Boolean(a.fitDetail),
      })),
    [allActivityRows],
  );

  const monthActivities = useMemo(
    () => allCalendarActivities.filter((a) => a.date >= bounds.from && a.date <= bounds.to),
    [allCalendarActivities, bounds.from, bounds.to],
  );

  const cells = useMemo(
    () =>
      buildMonthGrid({
        year: cursor.year,
        month: cursor.month,
        today,
        activities: monthActivities,
        planned: allPlannedRows,
        sportFilter,
      }),
    [cursor.year, cursor.month, today, monthActivities, allPlannedRows, sportFilter],
  );

  const heatmap = useMemo(
    () =>
      buildHeatmapGrid({
        today,
        weekCount,
        activities: ytd ? allCalendarActivities.filter((a) => a.date >= yearStart && a.date <= today) : allCalendarActivities,
        planned: allPlannedRows,
        sportFilter,
      }),
    [today, allCalendarActivities, allPlannedRows, sportFilter, yearStart, ytd, weekCount],
  );

  const summary = useMemo(() => monthConsistency(cells, today), [cells, today]);

  const streaks = useMemo(() => {
    const filteredDates = allActivityRows.filter((a) => !ytd || a.date >= yearStart)
      .filter((a) => sportFilter === 'all' || a.type === sportFilter)
      .map((a) => a.date);
    const excusedDates = allPlannedRows.filter((a) => !ytd || a.date >= yearStart)
      .filter((p) => p.sessionType === 'rest' || p.status === 'sick' || p.status === 'travel')
      .map((p) => p.date);
    return computeStreaks({
      activeDates: filteredDates,
      restOrExcusedDates: excusedDates,
      today,
      weeklyGoalDays: sportFilter === 'all' ? 4 : 2,
    });
  }, [allActivityRows, allPlannedRows, sportFilter, today, ytd, yearStart]);

  const heatmapDayLookup = useMemo(() => {
    const map = new Map<DateKey, HeatmapDayCell>();
    for (const w of heatmap.weeks) {
      for (const d of w.days) if (!ytd || (d.date >= yearStart && d.date <= today)) map.set(d.date, d);
    }
    return map;
  }, [heatmap, ytd, yearStart, today]);

  const selectedCell: Pick<CalendarDayCell, 'date' | 'isToday' | 'isFuture' | 'activities' | 'totalMin' | 'planned' | 'status'> | null =
    viewMode !== 'month'
      ? (heatmapDayLookup.get(selectedDate) ?? heatmapDayLookup.get(today) ?? null)
      : (cells.find((c) => c.date === selectedDate) ?? cells.find((c) => c.isToday) ?? cells.find((c) => c.inMonth) ?? null);

  const isCurrentMonth = cursor.year === todayDate.getFullYear() && cursor.month === todayDate.getMonth();
  const navValue: 'prev' | 'current' | 'next' =
    cursor.year < todayDate.getFullYear() || (cursor.year === todayDate.getFullYear() && cursor.month < todayDate.getMonth())
      ? 'prev'
      : isCurrentMonth
        ? 'current'
        : 'next';

  const onMonthNav = (id: 'prev' | 'current' | 'next') => {
    if (id === 'prev') {
      const next = shiftMonth(cursor.year, cursor.month, -1);
      setMonthDir('left');
      setCursor(next);
      setSelectedDate(`${next.year}-${String(next.month + 1).padStart(2, '0')}-01`);
    } else if (id === 'next') {
      const next = shiftMonth(cursor.year, cursor.month, 1);
      setMonthDir('right');
      setCursor(next);
      setSelectedDate(`${next.year}-${String(next.month + 1).padStart(2, '0')}-01`);
    } else {
      setMonthDir('fade');
      setCursor({ year: todayDate.getFullYear(), month: todayDate.getMonth() });
      setSelectedDate(today);
    }
  };

  const rows: CalendarDayCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));

  const consistencyPct = Math.round(summary.consistencyRate * 100);
  const dark = colorScheme() === 'dark';
  const heatmapBaseColor = sportFilter === 'all' ? colors.primary : SPORT_META[sportFilter].color();
  const heatmapActivePct = Math.round((heatmap.activeWeeks / weekCount) * 100);

  return (
    <>
      <Stack.Screen options={{ title: 'Training calendar' }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <View style={styles.heroCard}>
            <ScallopBadge
              label={viewMode !== 'month' ? `${heatmap.activeDays}d` : `${consistencyPct}%`}
              size={82}
              backgroundColor={
                viewMode !== 'month'
                  ? colors.primaryContainer
                  : consistencyPct >= 75
                    ? colors.primaryContainer
                    : consistencyPct >= 50
                      ? colors.warningContainer
                      : colors.secondaryContainer
              }
              textColor={
                viewMode !== 'month'
                  ? colors.onPrimaryContainer
                  : consistencyPct >= 75
                    ? colors.onPrimaryContainer
                    : consistencyPct >= 50
                      ? colors.onWarningContainer
                      : colors.onSecondaryContainer
              }
            />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.heroTitle}>
                {ytd ? 'Year to date' : viewMode !== 'month' ? `Last ${weekCount} weeks` : formatMonthTitle(cursor.year, cursor.month)}
              </Text>
              <Text style={styles.heroSub}>
                {viewMode !== 'month'
                  ? `${heatmap.activeDays} active day${heatmap.activeDays === 1 ? '' : 's'}${heatmap.totalMinutes > 0 ? ` · ${formatHoursMinutes(heatmap.totalMinutes)}` : ''} · ${heatmap.totalSessions} session${heatmap.totalSessions === 1 ? '' : 's'}`
                  : `${summary.activeDays} active day${summary.activeDays === 1 ? '' : 's'}${summary.totalMinutes > 0 ? ` · ${formatHoursMinutes(summary.totalMinutes)}` : ''}${summary.gapDays > 0 ? ` · ${summary.gapDays} gap${summary.gapDays === 1 ? '' : 's'}` : ' · 0 gaps'}`}
              </Text>
              <View style={styles.heroChips}>
                <Chip
                  label={`${streaks.currentWeekStreak}w streak (${streaks.weeklyGoalDays}+/wk)`}
                  tone={streaks.currentWeekStreak > 0 ? 'accent' : 'neutral'}
                />
                {viewMode !== 'month' ? (
                  <Chip label={`${heatmap.activeWeeks}/${weekCount} wks active (${heatmapActivePct}%)`} tone="tertiary" />
                ) : (
                  <Chip
                    label={summary.longestGapDays === 0 ? 'No gaps' : `Max gap ${summary.longestGapDays}d`}
                    tone={summary.longestGapDays >= 3 ? 'warning' : 'tertiary'}
                  />
                )}
              </View>
            </View>
          </View>
        </M3Enter>

        <M3Enter index={1}>
          <View style={{ marginBottom: space.sm }}>
            <ConnectedButtonGroup options={VIEW_MODE_OPTIONS} value={viewMode} onChange={setViewMode} size="compact" fullWidth />
          </View>

          {viewMode === 'month' ? (
            <View style={{ marginBottom: space.md }}>
              <ConnectedButtonGroup
                options={[
                  { id: 'prev', label: '‹ Prev' },
                  { id: 'current', label: isCurrentMonth ? 'This month' : 'Today' },
                  { id: 'next', label: 'Next ›' },
                ]}
                value={navValue}
                onChange={onMonthNav}
                size="large"
              />
            </View>
          ) : null}

          <View style={styles.filterRow}>
            {FILTER_OPTIONS.map((opt) => {
              const on = sportFilter === opt.id;
              const dotColor = opt.id === 'all' ? colors.primary : SPORT_META[opt.id].color();
              return (
                <M3Pressable
                  key={opt.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => setSportFilter(opt.id)}
                  haptic="select"
                  scaleTo={0.94}
                  style={[styles.filterPill, on && styles.filterPillOn]}
                >
                  <View style={[styles.legendDot, { backgroundColor: on ? colors.onPrimary : dotColor }]} />
                  <Text style={[styles.filterText, on && { color: colors.onPrimary }]}>{opt.label}</Text>
                </M3Pressable>
              );
            })}
          </View>
        </M3Enter>

        <M3Enter index={2}>
          {viewMode === 'month' ? (
            <Card style={styles.calCard}>
              <View style={styles.weekHeader}>
                {DAY_HEADERS.map((d, i) => (
                  <Text key={i} style={styles.weekHeaderText}>
                    {d}
                  </Text>
                ))}
              </View>

              <M3Enter key={`${cursor.year}-${cursor.month}-${sportFilter}`} index={0} direction={monthDir} style={styles.grid}>
                {rows.map((week, wIdx) => (
                  <View key={wIdx} style={styles.weekRow}>
                    {week.map((cell) => {
                      if (ytd && (cell.date < yearStart || cell.date > today)) return <View key={cell.date} style={styles.heatCell} />;
                          const isSelected = selectedCell?.date === cell.date;
                      const sportColor = cell.primarySport ? SPORT_META[cell.primarySport].color() : null;
                      const isGap = cell.inMonth && cell.status === 'gap';
                      const isRest = cell.inMonth && cell.status === 'rest_planned';
                      const isSickTravel = cell.inMonth && cell.status === 'sick_travel';

                      const tileBg = !cell.inMonth
                        ? 'transparent'
                        : sportColor
                          ? sportColor
                          : isGap
                            ? colors.surfaceLow
                            : isSickTravel
                              ? colors.tertiaryContainer
                              : colors.surfaceHigh;

                      const numColor = !cell.inMonth
                        ? colors.outlineVariant
                        : sportColor
                          ? dark
                            ? '#0B0E12'
                            : '#FFFFFF'
                          : isSickTravel
                            ? colors.onTertiaryContainer
                            : isGap
                              ? colors.warning
                              : colors.onSurfaceVariant;

                      return (
                        <M3Pressable
                          key={cell.date}
                          accessibilityRole="button"
                          accessibilityLabel={`${cell.date}, ${cell.status}`}
                          onPress={() => setSelectedDate(cell.date)}
                          haptic="select"
                          scaleTo={0.88}
                          morphRadius={{ rest: 16, pressed: 10 }}
                          style={[
                            styles.dayCell,
                            { backgroundColor: tileBg },
                            isGap && styles.dayGap,
                            isRest && styles.dayRest,
                            cell.isToday && !isSelected && styles.dayToday,
                            isSelected && styles.daySelected,
                          ]}
                        >
                          <Text style={[styles.dayNum, { color: numColor }]}>{cell.dayNumber}</Text>
                          <View style={styles.dotsRow}>
                            {cell.inMonth && cell.sports.length > 1
                              ? cell.sports.slice(1, 3).map((sp) => (
                                  <View
                                    key={sp}
                                    style={[
                                      styles.multiDot,
                                      { backgroundColor: dark ? '#0B0E12' : '#FFFFFF', borderColor: SPORT_META[sp].color() },
                                    ]}
                                  />
                                ))
                              : isGap
                                ? <View style={[styles.stateDot, { backgroundColor: colors.warning }]} />
                                : isRest
                                  ? <View style={[styles.stateDot, { backgroundColor: colors.outline }]} />
                                  : isSickTravel
                                    ? <View style={[styles.stateDot, { backgroundColor: colors.tertiary }]} />
                                    : null}
                          </View>
                        </M3Pressable>
                      );
                    })}
                  </View>
                ))}
              </M3Enter>

              <View style={styles.legendRow}>
                <LegendItem color={colors.sportRun} label="Run" />
                <LegendItem color={colors.sportCycling} label="Ride" />
                <LegendItem color={colors.sportSwim} label="Swim" />
                <LegendItem color={colors.success} label="Strength" />
                <LegendItem color={colors.warning} label="Tennis" />
                <LegendItem color={colors.warning} label="Gap" hollow />
                <LegendItem color={colors.outline} label="Rest" hollow />
              </View>
            </Card>
          ) : (
            <Card style={styles.calCard}>
              <View style={styles.heatmapBody}>
                <View style={styles.heatmapDayCol}>
                  <View style={styles.heatmapMonthSpacer} />
                  {DAY_HEADERS.map((d, i) => (
                    <Text key={i} style={styles.heatmapDayLabel}>
                      {i === 0 || i === 2 || i === 4 || i === 6 ? d : ''}
                    </Text>
                  ))}
                </View>

                <ScrollView
                  ref={heatmapScrollRef}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  onContentSizeChange={() => heatmapScrollRef.current?.scrollToEnd({ animated: false })}
                >
                  <View style={styles.heatmapColumns}>
                    {heatmap.weeks.map((week) => (
                      <View key={week.weekStart} style={styles.heatmapCol}>
                        <Text style={styles.heatmapMonthLabel} numberOfLines={1}>
                          {ytd && week.weekStart <= yearStart ? 'Jan' : week.monthLabel ?? ''}
                        </Text>
                        {week.days.map((cell) => {
                          if (ytd && (cell.date < yearStart || cell.date > today)) return <View key={cell.date} style={styles.heatCell} />;
                          const isSelected = selectedCell?.date === cell.date;
                          const cellColor =
                            cell.level > 0
                              ? sportFilter === 'all' && cell.primarySport
                                ? SPORT_META[cell.primarySport].color()
                                : heatmapBaseColor
                              : null;
                          return (
                            <M3Pressable
                              key={cell.date}
                              accessibilityRole="button"
                              accessibilityLabel={`${cell.date}, ${cell.totalMin} minutes`}
                              onPress={() => setSelectedDate(cell.date)}
                              haptic="select"
                              scaleTo={0.84}
                              style={[
                                styles.heatCell,
                                cell.isFuture && { opacity: 0.35 },
                                cell.isToday && !isSelected && styles.heatToday,
                                isSelected && styles.heatSelected,
                              ]}
                            >
                              {cellColor ? (
                                <View
                                  style={[
                                    styles.heatFill,
                                    { backgroundColor: cellColor, opacity: HEATMAP_OPACITY[cell.level] },
                                  ]}
                                />
                              ) : null}
                            </M3Pressable>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                </ScrollView>
              </View>

              <View style={styles.heatmapFooter}>
                <Text style={styles.legendLabel}>Tap any square to inspect</Text>
                <View style={styles.intensityScale}>
                  <Text style={styles.legendLabel}>Less</Text>
                  {([0, 1, 2, 3, 4] as HeatmapLevel[]).map((lvl) => (
                    <View key={lvl} style={styles.scaleBox}>
                      {lvl > 0 ? (
                        <View
                          style={[
                            styles.heatFill,
                            { backgroundColor: heatmapBaseColor, opacity: HEATMAP_OPACITY[lvl] },
                          ]}
                        />
                      ) : null}
                    </View>
                  ))}
                  <Text style={styles.legendLabel}>More</Text>
                </View>
              </View>
            </Card>
          )}
        </M3Enter>

        {selectedCell ? (
          <M3Expand key={selectedCell.date}>
            <SectionLabel>{formatLongDate(selectedCell.date)}</SectionLabel>
            <Card>
              <View style={styles.selectedHeader}>
                <Chip
                  label={
                    selectedCell.status === 'active'
                      ? `${selectedCell.activities.length} session${selectedCell.activities.length === 1 ? '' : 's'} · ${selectedCell.totalMin} min`
                      : selectedCell.status === 'rest_planned'
                        ? 'Planned rest day'
                        : selectedCell.status === 'sick_travel'
                          ? selectedCell.planned?.status === 'sick'
                            ? 'Sick day'
                            : 'Travel day'
                          : selectedCell.status === 'gap'
                            ? 'Gap (no training logged)'
                            : selectedCell.isToday
                              ? 'Today'
                              : 'Upcoming'
                  }
                  tone={
                    selectedCell.status === 'active'
                      ? 'accent'
                      : selectedCell.status === 'gap'
                        ? 'warning'
                        : selectedCell.status === 'sick_travel'
                          ? 'tertiary'
                          : 'neutral'
                  }
                />
              </View>

              {selectedCell.activities.length > 0 ? (
                <RowGroup>
                  {selectedCell.activities.map((a) => {
                    const dist =
                      a.distanceM && a.type === 'swim'
                        ? `${Math.round(a.distanceM)} m`
                        : a.distanceM
                          ? `${metersToMiles(a.distanceM).toFixed(2)} mi`
                          : null;
                    const meta = [dist, formatDuration(a.durationSec), a.avgHr ? `${a.avgHr} bpm` : null].filter(Boolean).join(' · ');
                    return (
                      <RowLink
                        key={a.id}
                        icon={<View style={[styles.sportSwatch, { backgroundColor: SPORT_META[a.type].color() }]} />}
                        label={a.title}
                        value={meta}
                        onPress={() => router.push(`/activity/${a.id}`)}
                      />
                    );
                  })}
                </RowGroup>
              ) : (
                <Body dim>
                  {selectedCell.status === 'rest_planned'
                    ? 'Scheduled rest day. Rest keeps streaks sustainable and does not count as a gap.'
                    : selectedCell.status === 'sick_travel'
                      ? 'Marked sick or travel, so it is excluded from missed-day gaps.'
                      : selectedCell.status === 'gap'
                        ? 'Nothing recorded on this day. Log a missed activity if you trained without your watch.'
                        : 'No workout recorded yet for this day.'}
                </Body>
              )}

              {selectedCell.activities.length === 0 && !selectedCell.isFuture ? (
                <Button variant="secondary" label="Log an activity" onPress={() => router.push('/log/activity')} />
              ) : null}
            </Card>
          </M3Expand>
        ) : null}

        <M3Enter index={4}>
          <SectionLabel>Consistency & streaks</SectionLabel>
          <View style={styles.streakGrid}>
            <StreakStat label="Current week streak" value={`${streaks.currentWeekStreak}w`} sub={`Best ${streaks.longestWeekStreak}w (${streaks.weeklyGoalDays}+ days/wk)`} />
            <StreakStat label="No-gap streak" value={`${streaks.currentNoGapStreak}d`} sub="Rest & sick days keep it alive" />
            <StreakStat label="Active-day streak" value={`${streaks.currentActiveStreak}d`} sub={`Best ${streaks.longestActiveStreak}d in a row`} />
            {!ytd && <StreakStat label="Month gaps" value={`${summary.gapDays}d`} sub={summary.longestGapDays > 0 ? `Longest gap ${summary.longestGapDays}d` : 'Clean month so far'} />}
          </View>
        </M3Enter>

        {!ytd && summary.bySport.length > 0 ? (
          <M3Enter index={5}>
            <SectionLabel>Sport mix this month</SectionLabel>
            <View style={styles.segStack}>
              {summary.bySport.map((sp, idx) => {
                const ratio = summary.totalMinutes > 0 ? sp.minutes / summary.totalMinutes : 0;
                const color = SPORT_META[sp.type].color();
                return (
                  <View key={sp.type} style={[styles.mixRow, segmentedCorners(idx === 0, idx === summary.bySport.length - 1)]}>
                    <View style={styles.mixTop}>
                      <View style={styles.mixLeft}>
                        <View style={[styles.legendDot, { backgroundColor: color }]} />
                        <Text style={styles.mixLabel}>{SPORT_META[sp.type].label}</Text>
                      </View>
                      <Text style={styles.mixMeta}>
                        {sp.days}d · {sp.sessions}x · {formatHoursMinutes(sp.minutes)}
                      </Text>
                    </View>
                    <AnimatedLinearBar progress={ratio} color={color} height={6} />
                  </View>
                );
              })}
            </View>
          </M3Enter>
        ) : null}
      </Screen>
    </>
  );
}

function LegendItem({ color, label, hollow = false }: { color: string; label: string; hollow?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View
        style={[
          styles.legendDot,
          hollow ? { borderWidth: 1.5, borderColor: color, backgroundColor: 'transparent' } : { backgroundColor: color },
        ]}
      />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

function StreakStat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <View style={styles.streakCard}>
      <Text style={styles.streakLabel}>{label}</Text>
      <M3PopValue triggerKey={value} peakScale={1.08} style={{ alignSelf: 'flex-start' }}>
        <Text style={styles.streakVal}>{value}</Text>
      </M3PopValue>
      <Text style={styles.streakSub}>{sub}</Text>
    </View>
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
  heroChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginBottom: space.md },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceHigh,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  filterPillOn: { backgroundColor: colors.primary },
  filterText: { color: colors.onSurface, fontSize: font.small, ...typeface('bodyMedium') },
  calCard: { paddingHorizontal: space.md, paddingVertical: space.md },
  weekHeader: { flexDirection: 'row', marginBottom: space.xs },
  weekHeaderText: {
    flex: 1,
    textAlign: 'center',
    color: colors.onSurfaceVariant,
    fontSize: font.caption + 1,
    ...typeface('label'),
  },
  grid: { gap: 6 },
  weekRow: { flexDirection: 'row', gap: 6 },
  dayCell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  dayGap: {
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: colors.warning,
  },
  dayRest: {
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  dayToday: {
    borderWidth: 2,
    borderColor: colors.primary,
  },
  daySelected: {
    borderWidth: 2.5,
    borderColor: colors.onSurface,
  },
  dayNum: {
    fontSize: font.small + 1,
    ...typeface('metric'),
    fontVariant: ['tabular-nums'],
  },
  dotsRow: { flexDirection: 'row', gap: 3, height: 7, alignItems: 'center', marginTop: 2 },
  multiDot: { width: 6, height: 6, borderRadius: 99, borderWidth: 1.5 },
  stateDot: { width: 5, height: 5, borderRadius: 99 },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    marginTop: space.sm,
    paddingTop: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 99 },
  legendLabel: { color: colors.onSurfaceVariant, fontSize: font.caption, ...typeface('bodyMedium') },
  selectedHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sportSwatch: { width: 14, height: 14, borderRadius: 99 },
  streakGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md },
  streakCard: {
    width: '48.4%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 3,
  },
  streakLabel: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('bodyMedium') },
  streakVal: { color: colors.onSurface, fontSize: font.title, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  streakSub: { color: colors.onSurfaceVariant, fontSize: font.caption, ...typeface('body'), lineHeight: 16 },
  segStack: { gap: 3, marginBottom: space.md },
  mixRow: { backgroundColor: colors.surface, paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.xs },
  mixTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  mixLeft: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  mixLabel: { color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  mixMeta: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('bodyMedium'), fontVariant: ['tabular-nums'] },
  heatmapBody: { flexDirection: 'row', gap: 8 },
  heatmapDayCol: { gap: 4, alignItems: 'center', width: 14 },
  heatmapMonthSpacer: { height: 16 },
  heatmapDayLabel: {
    height: 18,
    lineHeight: 18,
    color: colors.onSurfaceVariant,
    fontSize: 10,
    ...typeface('label'),
  },
  heatmapColumns: { flexDirection: 'row', gap: 4, paddingRight: space.xs },
  heatmapCol: { gap: 4, alignItems: 'center' },
  heatmapMonthLabel: {
    height: 16,
    lineHeight: 16,
    color: colors.onSurfaceVariant,
    fontSize: 10,
    ...typeface('label'),
    minWidth: 18,
    textAlign: 'center',
  },
  heatCell: {
    width: 18,
    height: 18,
    borderRadius: 5,
    backgroundColor: colors.surfaceHigh,
    overflow: 'hidden',
  },
  heatFill: {
    width: '100%',
    height: '100%',
    borderRadius: 4,
  },
  heatToday: {
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  heatSelected: {
    borderWidth: 2,
    borderColor: colors.onSurface,
  },
  heatmapFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    marginTop: space.sm,
    paddingTop: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  intensityScale: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  scaleBox: {
    width: 12,
    height: 12,
    borderRadius: 3,
    backgroundColor: colors.surfaceHigh,
    overflow: 'hidden',
  },
}));
