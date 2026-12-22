import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { activitiesBetween } from '@/db/repos/activityRepo';
import { getDailyMetrics } from '@/db/repos/recoveryRepo';
import { addDays, todayKey } from '@/domain/dates';
import { ACWR_LABELS, dailyLoads, type AcwrLabel } from '@/domain/load';
import { formatDuration } from '@/domain/units';
import { Chip, type Tone } from '@/ui/cards';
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
  const [metrics] = useState(() => getDailyMetrics(today));
  const [recent] = useState(() => activitiesBetween(addDays(today, -27), today).filter((a) => a.duplicateOf === null));
  const loads = dailyLoads(recent);
  const byDay = new Map(loads.map((l) => [l.date, l.load]));
  const acwr = metrics?.acwr ?? null;
  const label: AcwrLabel = acwr === null ? 'insufficient' : acwr < 0.8 ? 'low' : acwr <= 1.3 ? 'sweet_spot' : acwr <= 1.5 ? 'caution' : 'high';
  const days28 = Array.from({ length: 28 }, (_, i) => addDays(today, i - 27));
  const dailySeries = days28.map((d) => Math.round(byDay.get(d) ?? 0));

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
          <ScrubChart
            title="Daily load, last 28 days"
            headline={`${Math.round(metrics?.acuteLoad ?? 0)}`}
            caption="7-day total load · drag across to inspect any day"
            kind="bars"
            series={[{ label: 'Load', color: colors.primary, values: dailySeries }]}
            labels={days28.map((d) => formatMonthDay(d))}
            formatAxis={(v) => String(Math.round(v))}
            describe={(i) => ({ headline: `${dailySeries[i]} load`, caption: formatShortDate(days28[i]) })}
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
