import { BadgeHeading } from '@/ui/SharedBadge';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { TUNABLES } from '@/config/tunables';
import { currentVdot } from '@/db/repos/planRepo';
import { vo2PointsBetween } from '@/db/repos/recoveryRepo';
import { addDays, daysBetween, startOfYear, todayKey } from '@/domain/dates';
import { dayIndex } from '@/domain/trends';
import { changeLabel, TREND_LABELS, vo2RaceContext, vo2Summary, vo2VsVdotNote } from '@/domain/vo2';
import { PHONE_HEALTH } from '@/sources/phoneHealth';
import { SegmentedControl, Chip } from '@/ui/cards';
import { Body, Button, Card, RowGroup, RowLink, Screen, SectionLabel } from '@/ui/components';
import { ScallopBadge } from '@/ui/expressive';
import { formatMonthDay, formatShortDate } from '@/ui/format';
import { M3Enter } from '@/ui/motion';
import { ScrubChart } from '@/ui/progressCharts';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

/** VO2 max trend and comparison against VDOT in Material 3 Expressive. */
export default function Vo2Insight() {
  const today = todayKey();
  const params = useLocalSearchParams<{ range?: string }>();
  const [range, setRange] = useState<'90' | 'YTD'>(params.range === 'YTD' ? 'YTD' : '90');
  const window = range === 'YTD' ? daysBetween(startOfYear(today), today) : TUNABLES.vo2.trendWindowDays;
  const points = useMemo(() => vo2PointsBetween(addDays(today, -window), today), [today, window]);
  const [vdot] = useState(() => currentVdot());
  const summary = vo2Summary(points, today, window);
  const series = summary.latest ? points : [];

  const badgeBg = summary.trend === 'falling' ? colors.warningContainer : colors.tertiaryContainer;
  const badgeFg = summary.trend === 'falling' ? colors.onWarningContainer : colors.onTertiaryContainer;

  return (
    <>
      <Stack.Screen options={{ title: 'VO2 max' }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <BadgeHeading name={'VO2 max'} link={'progress-' + 'VO2 max'}>
            <SegmentedControl options={[{ id: '90', label: '90 days' }, { id: 'YTD', label: 'YTD' }]} value={range} onChange={setRange} />
          </BadgeHeading>
          <View style={styles.heroCard}>
            <ScallopBadge
              label={summary.latest ? summary.latest.vo2Max.toFixed(1) : '—'}
              size={84}
              backgroundColor={badgeBg}
              textColor={badgeFg}
            />
            <View style={{ flex: 1, gap: 6 }}>
              <Chip
                label={summary.latest ? TREND_LABELS[summary.trend] : 'No readings yet'}
                tone={summary.trend === 'falling' ? 'warning' : summary.latest ? 'tertiary' : 'neutral'}
              />
              <Text style={styles.heroSub}>
                {summary.latest ? `Last reading ${formatShortDate(summary.latest.date)}` : 'Sync from Garmin direct or add a manual reading.'}
              </Text>
            </View>
          </View>
        </M3Enter>

        <M3Enter index={1}>
          <Card>
            {summary.change === null ? (
              <Body dim>Not enough readings yet. A trend needs at least two, and the watch only updates VO2 max every few runs.</Body>
            ) : (
              <Body>
                {changeLabel(summary)}, so {TREND_LABELS[summary.trend]}.
              </Body>
            )}
            {summary.best ? <Body dim>Best in this window: {summary.best.vo2Max.toFixed(1)} on {formatShortDate(summary.best.date)}.</Body> : null}
            {vo2RaceContext(summary.latest?.vo2Max ?? null) ? <Body dim>{vo2RaceContext(summary.latest!.vo2Max)}</Body> : null}
          </Card>
        </M3Enter>

        <M3Enter index={2}>
          <ScrubChart
            title="Trend"
            headline={summary.latest ? summary.latest.vo2Max.toFixed(1) : '—'}
            caption={changeLabel(summary) ?? 'Latest reading'}
            kind="line"
            series={[{ label: 'VO2 max', color: colors.tertiary, values: series.map((p) => p.vo2Max) }]}
            xs={series.map((p) => dayIndex(addDays(today, -window), p.date))}
            labels={series.map((p) => formatMonthDay(p.date))}
            formatAxis={(v) => String(Number(v.toFixed(2)))}
            describe={(i) => ({ headline: series[i].vo2Max.toFixed(1), caption: formatShortDate(series[i].date) })}
          />
        </M3Enter>

        <M3Enter index={3}>
          <SectionLabel>Against your running paces</SectionLabel>
          <Card tone="low">
            <Body dim>{vo2VsVdotNote(summary.latest?.vo2Max ?? null, vdot) ?? 'Nothing to compare yet.'}</Body>
          </Card>
          <Button variant="secondary" label="Add a reading" onPress={() => router.push('/edit/vo2')} />
        </M3Enter>

        <M3Enter index={4}>
          <SectionLabel>Every reading</SectionLabel>
          {points.length > 0 ? (
            <RowGroup>
              {[...points].reverse().map((p) => (
                <RowLink key={p.date} label={formatShortDate(p.date)} value={p.vo2Max.toFixed(1)} onPress={() => undefined} />
              ))}
            </RowGroup>
          ) : (
            <Card tone="low">
              <Body dim>{PHONE_HEALTH.vo2Note}</Body>
            </Card>
          )}
          <View style={{ height: 4 }} />
          <Text style={styles.note}>
            The watch estimates this from heart rate and pace, so treat single readings as noisy. The direction over months is what matters.
          </Text>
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
  note: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), paddingHorizontal: space.xs },
}));
