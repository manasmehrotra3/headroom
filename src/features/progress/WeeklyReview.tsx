import { asc } from 'drizzle-orm';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { TUNABLES } from '@/config/tunables';
import { getExercise } from '@/data/exercises';
import { db } from '@/db/client';
import { activitiesBetween } from '@/db/repos/activityRepo';
import { loggingSummary } from '@/db/repos/nutritionRepo';
import { changesForWeek, ensureNextWeek, weekSessions } from '@/db/repos/planRepo';
import { vo2PointsBetween } from '@/db/repos/recoveryRepo';
import { allDoneSets } from '@/db/repos/workoutRepo';
import { bodyMeasurements } from '@/db/schema';
import { addDays, startOfWeek, todayKey, WEEKDAY_LABELS, weekdayOf } from '@/domain/dates';
import { adherence, paceAtSimilarHr, strengthPrs, typicalRunHr } from '@/domain/review';
import { SESSION_TYPES } from '@/domain/schedule';
import { formatPace, paceSecPerMile } from '@/domain/units';
import { vo2Summary } from '@/domain/vo2';
import { weightTrend } from '@/domain/weightTrend';
import { Chip } from '@/ui/cards';
import { Body, Button, Card } from '@/ui/components';
import { ScallopBadge } from '@/ui/expressive';
import { formatLb, formatMonthDay, formatShortDate } from '@/ui/format';
import { ScrubChart } from '@/ui/progressCharts';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

/** Sunday evening: weight, PRs, pace trend, adherence, and next week's plan with reasons. */
export function WeeklyReview() {
  const today = todayKey();
  const weekStart = startOfWeek(today);
  const weekEnd = addDays(weekStart, 6);
  const [data] = useState(() => {
    const weights = weightTrend(
      db
        .select()
        .from(bodyMeasurements)
        .orderBy(asc(bodyMeasurements.measuredAt))
        .all()
        .flatMap((r) => (r.weightKg === null ? [] : [{ date: r.date, weightKg: r.weightKg }])),
    );
    const thisWeek = weights.filter((p) => p.date >= weekStart).at(-1) ?? null;
    const lastWeek = weights.filter((p) => p.date < weekStart).at(-1) ?? null;
    const prs = strengthPrs(
      allDoneSets().map(({ set, date }) => ({ exerciseId: set.exerciseId, date, weightKg: set.weightKg, reps: set.reps })),
      weekStart,
      weekEnd,
    );
    const runs = activitiesBetween(addDays(today, -84), today).filter((a) => a.type === 'run' && a.duplicateOf === null && a.distanceM && a.avgHr);
    const refHr = typicalRunHr(runs);
    const pace = refHr === null ? null : paceAtSimilarHr(runs.map((r) => ({ date: r.date, paceSecPerMile: paceSecPerMile(r.distanceM!, r.durationSec), avgHr: r.avgHr! })), refHr);
    const vo2 = vo2Summary(vo2PointsBetween(addDays(today, -TUNABLES.vo2.trendWindowDays), today), today);
    const sessions = weekSessions(weekStart);
    const food = loggingSummary(weekStart, today < weekEnd ? today : weekEnd);
    const next = ensureNextWeek(today);
    const nextChanges = changesForWeek(addDays(weekStart, 7));
    return { thisWeek, lastWeek, prs, refHr, pace, vo2, adherence: adherence(sessions.filter((s) => s.date <= today)), sessions, food, next, nextChanges };
  });

  return (
    <View>
      <Card tone="secondary">
        <View style={styles.heroHeader}>
          <Text style={styles.reviewHeading}>Weight & Adherence</Text>
          <Chip label={`${Math.round(data.adherence.rate * 100)}% adherence`} tone="accent" />
        </View>
        <Text style={styles.reviewBody}>
          {data.thisWeek ? formatLb(data.thisWeek.averageKg) : '—'}
          {data.thisWeek && data.lastWeek ? ` (${data.thisWeek.averageKg - data.lastWeek.averageKg <= 0 ? '' : '+'}${formatLb(data.thisWeek.averageKg - data.lastWeek.averageKg)} vs last week)` : ''}
        </Text>
        <Text style={styles.reviewSub}>
          Workouts: {data.adherence.done} of {data.adherence.planned} done{data.adherence.skipped ? `, ${data.adherence.skipped} skipped` : ''}
        </Text>
        <Text style={styles.reviewSub}>
          Meals logged on {data.food.daysLogged} of {data.food.days} days
          {data.food.avgKcal ? ` · avg ${Math.round(data.food.avgKcal)} kcal, ${Math.round(data.food.avgProtein ?? 0)} g protein` : ''}
        </Text>
      </Card>

      <Card>
        <Text style={styles.h}>Strength PRs this week</Text>
        {data.prs.length === 0 ? <Body dim>None yet. PRs are new bests by estimated 1RM.</Body> : null}
        {data.prs.map((pr) => (
          <View key={pr.exerciseId} style={styles.prRow}>
            <ScallopBadge label="PR" size={42} backgroundColor={colors.primaryContainer} textColor={colors.onPrimaryContainer} />
            <View style={{ flex: 1 }}>
              <Text style={styles.h}>
                {getExercise(pr.exerciseId).name}: {formatLb(pr.weightKg, 0)} × {pr.reps}
              </Text>
              <Body dim>
                {pr.previousE1rmKg ? `e1RM ${formatLb(pr.e1rmKg, 0)}, was ${formatLb(pr.previousE1rmKg, 0)}` : 'First time logged'}
              </Body>
            </View>
          </View>
        ))}
      </Card>

      <Card>
        <Text style={styles.h}>Running: pace at similar heart rate</Text>
        {data.pace && data.pace.points.length >= 2 ? (
          <ScrubChart
            title="Pace at similar heart rate"
            headline={formatPace(data.pace.points.at(-1)!.paceSecPerMile)}
            caption={
              data.pace.changeSecPerMile !== null
                ? `Near ${data.refHr} bpm · ${Math.abs(Math.round(data.pace.changeSecPerMile))} s/mi ${data.pace.changeSecPerMile <= 0 ? 'faster' : 'slower'} than 12 weeks ago`
                : `Runs near ${data.refHr} bpm`
            }
            kind="line"
            invert
            series={[{ label: 'Pace', color: colors.sportRun, values: data.pace.points.map((p) => Math.round(p.paceSecPerMile)) }]}
            labels={data.pace.points.map((p) => formatMonthDay(p.date))}
            formatAxis={(v) => formatPace(v).replace(' /mi', '')}
            describe={(i) => ({
              headline: formatPace(data.pace!.points[i].paceSecPerMile),
              caption: formatShortDate(data.pace!.points[i].date),
            })}
          />
        ) : (
          <Body dim>Needs a few runs with heart rate at a similar effort.</Body>
        )}
        {data.vo2.latest ? (
          <Body dim>
            VO2 max {data.vo2.latest.vo2Max.toFixed(1)}
            {data.vo2.change === null ? '' : `, ${data.vo2.change > 0 ? '+' : ''}${data.vo2.change.toFixed(1)} over ${TUNABLES.vo2.trendWindowDays} days`}
          </Body>
        ) : null}
      </Card>

      <Card>
        <Text style={styles.h}>Next week</Text>
        {data.next.map((s) => (
          <Body key={s.date} dim>
            {WEEKDAY_LABELS[weekdayOf(s.date)].slice(0, 3)}: {s.detail.kind === 'run' ? s.detail.title : SESSION_TYPES[s.sessionType].label}
            {s.sessionType === 'rest' ? '' : ` · ${s.targetMin} min`}
            {s.variant !== 'normal' ? ` · ${s.variant}` : ''}
          </Body>
        ))}
        {data.nextChanges.length > 0 ? <Text style={[styles.h, { marginTop: space.xs }]}>Changes</Text> : null}
        {data.nextChanges.map((c) => (
          <Body key={c.id} dim>
            • {c.reason}
          </Body>
        ))}
        <Button variant="secondary" label="Open next week on the Train tab" onPress={() => router.push('/train')} />
      </Card>
    </View>
  );
}

const styles = themedStyles(() => ({
  heroHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  h: { color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  reviewHeading: { color: colors.onSecondaryContainer, fontSize: font.body + 1, ...typeface('title') },
  reviewBody: { color: colors.onSecondaryContainer, fontSize: font.large, ...typeface('metric') },
  reviewSub: { color: colors.onSecondaryContainer, opacity: 0.85, fontSize: font.small, ...typeface('body'), lineHeight: 19 },
  prRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    padding: space.md,
  },
}));
