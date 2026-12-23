import { BadgeHeading } from '@/ui/SharedBadge';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import type { ProgressData } from '@/db/repos/progressRepo';
import { todayKey } from '@/domain/dates';
import { isProgressRange, PROGRESS_RANGES, type ProgressRange } from '@/domain/progress';
import { SegmentedControl } from '@/ui/cards';
import { Card, Screen } from '@/ui/components';
import { M3Enter } from '@/ui/motion';
import { colors, font, space, themedStyles, typeface } from '@/ui/theme';

import { useProgress } from './useProgress';

/** Shell for a metric's own screen. Opens on the range picked on the Progress tab. */
export function DetailScreen({ title, children }: { title: string; children: (data: ProgressData) => ReactNode }) {
  const params = useLocalSearchParams<{ range?: string }>();
  const [range, setRange] = useState<ProgressRange>(isProgressRange(params.range) ? params.range : '12W');
  const data = useProgress(range, todayKey());

  return (
    <>
      <Stack.Screen options={{ title }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0} style={{ marginBottom: space.md }}>
          <BadgeHeading name={title} link={'progress-' + title}>
            <SegmentedControl options={PROGRESS_RANGES} value={range} onChange={setRange} />
          </BadgeHeading>
        </M3Enter>
        <M3Enter index={1}>{children(data)}</M3Enter>
      </Screen>
    </>
  );
}

/** Label and value rows. Rows without a value are left out. */
export function FactCard({ title, facts }: { title: string; facts: readonly (readonly [string, string | null])[] }) {
  const known = facts.filter((f): f is readonly [string, string] => f[1] !== null);
  if (known.length === 0) return null;
  return (
    <Card>
      <Text style={styles.title}>{title}</Text>
      {known.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
    </Card>
  );
}

const styles = themedStyles(() => ({
  title: { color: colors.onSurface, fontSize: font.body + 1, ...typeface('title') },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: 4 },
  label: { color: colors.onSurfaceVariant, fontSize: font.body, ...typeface('body'), flexShrink: 1 },
  value: { color: colors.onSurface, fontSize: font.body, ...typeface('metric'), fontVariant: ['tabular-nums'] },
}));
