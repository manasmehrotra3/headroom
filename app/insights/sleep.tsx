import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { dailyMetricsBetween, getDailyMetrics, sleepBetween } from '@/db/repos/recoveryRepo';
import { addDays, daysBetween, startOfYear, todayKey } from '@/domain/dates';
import { pickMainSleep, SLEEP_STAGE, stageMinutes, type SleepScore } from '@/domain/sleepScore';
import { PHONE_HEALTH } from '@/sources/phoneHealth';
import { SegmentedControl, Chip } from '@/ui/cards';
import { Body, Card, Screen, SectionLabel } from '@/ui/components';
import { AnimatedLinearBar, ScallopBadge, segmentedCorners } from '@/ui/expressive';
import { formatHoursMinutes, formatMonthDay, formatShortDate } from '@/ui/format';
import { M3Enter } from '@/ui/motion';
import { ScrubChart } from '@/ui/progressCharts';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const LABELS = { duration: 'Duration', efficiency: 'Efficiency', stages: 'Deep + REM', consistency: 'Consistency' } as const;

/** Why the sleep score is what it is, plus the last two weeks in Material 3 Expressive. */
export default function SleepInsight() {
  const today = todayKey();
  const [range, setRange] = useState<'recent' | 'YTD'>('recent');
  const from = range === 'YTD' ? startOfYear(today) : addDays(today, -13);
  const [metrics] = useState(() => getDailyMetrics(today) ?? getDailyMetrics(addDays(today, -1)));
  const history = useMemo(() => dailyMetricsBetween(from, today), [from, today]);
  const [stages] = useState(() => {
    const date = metrics?.date;
    if (!date) return null;
    const nights = sleepBetween(date, date).map((s) => ({ startMs: s.startedAt.getTime(), endMs: s.endedAt.getTime(), stages: s.stages }));
    const main = pickMainSleep(nights);
    if (!main || main.stages.length === 0) return null;
    const m = stageMinutes(main);
    return {
      deep: m.get(SLEEP_STAGE.DEEP) ?? 0,
      rem: m.get(SLEEP_STAGE.REM) ?? 0,
      light: m.get(SLEEP_STAGE.LIGHT) ?? 0,
      awake: (m.get(SLEEP_STAGE.AWAKE) ?? 0) + (m.get(SLEEP_STAGE.OUT_OF_BED) ?? 0),
    };
  });
  const breakdown = metrics?.sleepBreakdown as unknown as SleepScore | null | undefined;
  const keys = Object.keys(LABELS) as (keyof typeof LABELS)[];

  const score = breakdown?.score ?? null;
  const badgeBg = score === null ? colors.secondaryContainer : score >= 80 ? colors.tertiaryContainer : score >= 60 ? colors.primaryContainer : colors.warningContainer;
  const badgeFg = score === null ? colors.onSecondaryContainer : score >= 80 ? colors.onTertiaryContainer : score >= 60 ? colors.onPrimaryContainer : colors.onWarningContainer;

  const totalStages = stages ? stages.deep + stages.rem + stages.light + stages.awake : 0;
  const stageSegments =
    stages && totalStages > 0
      ? [
          { label: 'Deep', min: stages.deep, color: colors.primary },
          { label: 'REM', min: stages.rem, color: colors.tertiary },
          { label: 'Light', min: stages.light, color: colors.secondary },
          { label: 'Awake', min: stages.awake, color: colors.warning },
        ].filter((s) => s.min > 0)
      : [];

  return (
    <>
      <Stack.Screen options={{ title: 'Sleep score' }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <View style={styles.heroCard}>
            <ScallopBadge
              label={score !== null ? String(score) : '—'}
              size={84}
              backgroundColor={badgeBg}
              textColor={badgeFg}
              ambientSpin={score !== null}
            />
            <View style={{ flex: 1, gap: 6 }}>
              <Chip
                label={breakdown ? `${formatHoursMinutes(Math.round(breakdown.asleepMin))} asleep` : 'No sleep data'}
                tone={breakdown ? 'tertiary' : 'neutral'}
              />
              <Text style={styles.heroSub}>
                {metrics ? formatShortDate(metrics.date) : `Connect ${PHONE_HEALTH.name} or demo data to score sleep.`}
                {breakdown?.scoreSource === 'garmin' ? ` · Garmin score (Headroom: ${breakdown.computedScore})` : ''}
              </Text>
            </View>
          </View>
        </M3Enter>

        {stageSegments.length > 0 ? (
          <M3Enter index={1}>
            <Card>
              <Text style={styles.stageTitle}>Sleep stages</Text>
              <View style={styles.stageBar}>
                {stageSegments.map((s) => (
                  <View key={s.label} style={{ flex: s.min, height: 12, backgroundColor: s.color, borderRadius: 4 }} />
                ))}
              </View>
              <View style={styles.stageLegend}>
                {stageSegments.map((s) => (
                  <View key={s.label} style={styles.stagePill}>
                    <View style={[styles.stageDot, { backgroundColor: s.color }]} />
                    <Text style={styles.stageText}>
                      {s.label} {Math.round(s.min)}m
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          </M3Enter>
        ) : null}

        {breakdown ? (
          <M3Enter index={2}>
            <SectionLabel>{breakdown.scoreSource === 'garmin' ? "Headroom's breakdown" : 'Breakdown'}</SectionLabel>
            <View style={styles.segStack}>
              {keys.map((key, idx) => {
                const c = breakdown.components[key];
                const ratio = c && c.weight > 0 ? Math.min(1, c.points / c.weight) : 0;
                return (
                  <View key={key} style={[styles.factorTile, segmentedCorners(idx === 0, idx === keys.length - 1)]}>
                    <View style={styles.factorTop}>
                      <Text style={styles.factorName}>{LABELS[key]}</Text>
                      <Text style={[styles.factorPts, { color: c ? colors.tertiary : colors.onSurfaceVariant }]}>
                        {c ? `${c.points} / ${c.weight}` : 'no data'}
                      </Text>
                    </View>
                    <AnimatedLinearBar progress={ratio} color={c ? colors.tertiary : colors.surfaceHighest} height={6} />
                    <Text style={styles.factorDetail}>
                      {c ? c.detail : key === 'consistency' ? 'Needs a few nights to compare against.' : 'Garmin did not share sleep stages for this night.'}
                    </Text>
                  </View>
                );
              })}
            </View>
            <Card tone="low">
              <Body dim>
                Missing parts are left out and the rest re-weighted, so the score is always out of 100.
                {breakdown.scoreSource === 'garmin' ? ' Garmin also weighs sleep structure and overnight stress, so its number and this one rarely match exactly.' : ''}
              </Body>
            </Card>
          </M3Enter>
        ) : (
          <Card tone="low">
            <Body dim>Connect {PHONE_HEALTH.name} (Settings → Garmin & {PHONE_HEALTH.name}) or turn on demo data to see a score.</Body>
          </Card>
        )}

        <M3Enter index={3}>
          <SegmentedControl options={[{ id: 'recent', label: '14 nights' }, { id: 'YTD', label: 'YTD' }]} value={range} onChange={setRange} />
          <ScrubChart key={range}
            title={range === 'YTD' ? 'Sleep this year' : 'Last 14 nights'}
            headline={score !== null ? `${score} / 100` : '—'}
            caption="Drag across nights to inspect"
            kind={range === 'YTD' && daysBetween(from, today) > 60 ? 'line' : 'bars'}
            series={[{ label: 'Sleep', color: colors.tertiary, values: history.map((m) => m.sleepScore) }]}
            labels={history.map((m) => formatMonthDay(m.date))}
            formatAxis={(v) => String(Math.round(v))}
            describe={(i) => ({
              headline: history[i].sleepScore !== null ? `${history[i].sleepScore} / 100` : 'No data',
              caption: formatShortDate(history[i].date),
            })}
          />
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
  heroSub: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), lineHeight: 19 },
  stageTitle: { color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  stageBar: { flexDirection: 'row', gap: 3, marginVertical: space.xs },
  stageLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceHigh,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  stageDot: { width: 8, height: 8, borderRadius: 99 },
  stageText: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('bodyMedium'), fontVariant: ['tabular-nums'] },
  segStack: { gap: 3, marginBottom: space.md },
  factorTile: { backgroundColor: colors.surface, padding: space.lg, gap: space.sm },
  factorTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  factorName: { color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  factorPts: { fontSize: font.small + 1, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  factorDetail: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), lineHeight: 19 },
}));
