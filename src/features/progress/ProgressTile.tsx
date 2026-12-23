import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import type { ProgressStatus } from '@/domain/progress';
import { M3Pressable } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

import { statusColor } from './format';

/** One metric on the Progress scoreboard: the number, its trend, and how it changed. */
export function ProgressTile({
  label,
  value,
  unit,
  change,
  status,
  onPress,
  children,
}: {
  label: string;
  value: string;
  unit?: string;
  change: string;
  status: ProgressStatus;
  onPress: () => void;
  /** The sparkline. */
  children: ReactNode;
}) {
  return (
    <M3Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value} ${unit ?? ''}, ${change}`} onPress={onPress} style={styles.tile}>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
        {value}
        {unit ? <Text style={styles.unit}> {unit}</Text> : null}
      </Text>
      <View style={styles.spark}>{children}</View>
      <Text style={[styles.change, { color: statusColor(status) }]} numberOfLines={1}>
        {change}
      </Text>
    </M3Pressable>
  );
}

const styles = themedStyles(() => ({
  tile: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.xl, padding: space.lg, gap: 2 },
  label: { color: colors.onSurfaceVariant, fontSize: font.small + 1, ...typeface('bodyMedium') },
  value: { color: colors.onSurface, fontSize: font.title + 2, ...typeface('metric'), letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  unit: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), letterSpacing: 0 },
  spark: { marginVertical: space.sm },
  change: { fontSize: font.small, ...typeface('bodyBold') },
}));
