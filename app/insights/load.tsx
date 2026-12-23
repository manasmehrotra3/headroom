import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { activitiesBetween } from '@/db/repos/activityRepo';
import { getDailyMetrics } from '@/db/repos/recoveryRepo';
import { addDays, daysBetween, startOfYear, todayKey } from '@/domain/dates';
import { ACWR_LABELS, dailyLoads, type AcwrLabel } from '@/domain/load';
import { formatDuration } from '@/domain/units';
import { SegmentedControl, Chip, type Tone } from '@/ui/cards';
import { Body, Card, RowGroup, RowLink, Screen, SectionLabel } from '@/ui/components';
import { ScallopBadge } from '@/ui/expressive';
import { formatMonthDay, formatShortDate } from '@/ui/format';
import { M3Enter } from '@/ui/motion';
import { ScrubChart } from '@/ui/progressCharts';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const ACWR_TONES: Record<AcwrLabel, Tone> = {
  low: 'tertiary',
  sweet_spot: 'accent',
  caution: 'warning',
  high: 'danger',
  insufficient: 'neutral',
};

export default function LoadInsight() {
  const today = todayKey();
  const [range, setRange] = useState<'recent' | 'YTD'>('recent');
  const from = range === 'YTD' ? startOfYear(today) : addDays(today, -27);
  const [metrics] = useState(() => getDailyMetrics(today));
  const recent = useMemo(() => activitiesBetween(from, today).filter((a) => a.duplicateOf === null), [from, today]);
  const loads = dailyLoads(recent);
  const byDay = new Map(loads.map((l) => [l.date, l.load]));
  const acwr = metrics?.acwr ?? null;
  const label: AcwrLabel = acwr === null ? 'insufficient' : acwr < 0.8 ? 'low' : acwr <= 1.3 ? 'sweet_spot' : acwr <= 1.5 ? 'caution' : 'high';
  const dates = Array.from({ length: daysBetween(from, today) + 1 }, (_, i) => addDays(from, i));
  const dailySeries = dates.map((d) => Math.round(byDay.get(d) ?? 0));

  const badgeBg =
    label === 'sweet_spot'
      ? colors.primaryContainer
      : label === 'caution'
        ? colors.warningContainer
        : label === 'high'
          ? colors.errorContainer
          : colors.secondaryContainer;
  const badgeFg =
    label === 'sweet_spot'
      ? colors.onPrimaryContainer
      : label === 'caution'
        ? colors.onWarningContainer
        : label === 'high'
          ? colors.onErrorContainer
          : colors.onSecondaryContainer;

  return (
    <>
      <Stack.Screen options={{ title: 'Training load' }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <View style={styles.heroCard}>
            <ScallopBadge
              label={acwr === null ? '—' : acwr.toFixed(2)}
              size={84}
              backgroundColor={badgeBg}
              textColor={badgeFg}
            />
            <View style={{ flex: 1, gap: 6 }}>
              <Chip label={ACWR_LABELS[label]} tone={ACWR_TONES[label]} />
              <Text style={styles.heroSub}>
                Acute (7d) {Math.round(metrics?.acuteLoad ?? 0)} · Chronic (28d avg) {Math.round(metrics?.chronicLoad ?? 0)}
              </Text>
            </View>
          </View>
        </M3Enter>

        <M3Enter index={1}>
          <SegmentedControl options={[{ id: 'recent', label: '28 days' }, { id: 'YTD', label: 'YTD' }]} value={range} onChange={setRange} />
          <ScrubChart key={range}
            title={range === 'YTD' ? 'Daily load this year' : 'Daily load, last 28 days'}
            headline={String(range === 'YTD' ? Math.round(loads.reduce((n, d) => n + d.load, 0)) : Math.round(metrics?.acuteLoad ?? 0))}
            caption={range === 'YTD' ? 'Year-to-date total · drag to inspect each day' : '7-day total load · drag across to inspect any day'}
            kind={range === 'YTD' && daysBetween(from, today) > 60 ? 'line' : 'bars'}
            series={[{ label: 'Load', color: colors.primary, values: dailySeries }]}
            labels={dates.map((d) => formatMonthDay(d))}
            formatAxis={(v) => String(Math.round(v))}
            describe={(i) => ({ headline: `${dailySeries[i]} load`, caption: formatShortDate(dates[i]) })}
          />
        </M3Enter>

        <M3Enter index={2}>
          <Card tone="low">
            <Body dim>
              Load = session RPE × minutes. Ratio = acute ÷ chronic. Under 0.8 is low, 0.8–1.3 is the sweet spot, 1.3–1.5 is caution, above 1.5 is high. Shown after 21 days of history.
            </Body>
          </Card>
        </M3Enter>

        <M3Enter index={3}>
          <SectionLabel>Recent sessions</SectionLabel>
          <RowGroup>
            {[...recent].reverse().slice(0, 14).map((a) => (
              <RowLink
                key={a.id}
                label={`${formatShortDate(a.date)} · ${a.title}`}
                value={`${formatDuration(a.durationSec)} · RPE ${a.rpe ?? '?'}${a.rpeEstimated ? '*' : ''}`}
                onPress={() => router.push(`/activity/${a.id}`)}
              />
            ))}
          </RowGroup>
          <View style={{ height: 4 }} />
          <Text style={styles.note}>* RPE estimated from heart rate. Tap any session to inspect FIT splits or update its RPE.</Text>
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
