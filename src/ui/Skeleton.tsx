/**
 * Material 3 Expressive tonal loading skeletons.
 * Runs a subtle UI-thread opacity pulse on tonal surface containers and respects reduced motion.
 */
import { useEffect } from 'react';
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { segmentedCorners } from './expressive';
import { colors, radius, space, themedStyles } from './theme';

/** Single pulsing tonal rectangle / pill placeholder. */
export function SkeletonBlock({
  width = '100%',
  height = 14,
  borderRadius = radius.sm,
  tone = 'highest',
  style,
}: {
  width?: DimensionValue;
  height?: number;
  borderRadius?: number;
  tone?: 'high' | 'highest';
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(reducedMotion ? 0.72 : 0.45);

  useEffect(() => {
    if (reducedMotion) {
      cancelAnimation(opacity);
      opacity.value = 0.72;
      return;
    }
    opacity.value = withRepeat(
      withSequence(
        withTiming(0.92, { duration: 750, easing: Easing.inOut(Easing.ease) }),
        withTiming(0.42, { duration: 750, easing: Easing.inOut(Easing.ease) }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(opacity);
  }, [reducedMotion, opacity]);

  const animStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const backgroundColor = tone === 'high' ? colors.surfaceHigh : colors.surfaceHighest;

  return <Animated.View style={[{ width, height, borderRadius, backgroundColor }, animStyle, style]} />;
}

/** Tonal M3 card placeholder with header + stacked text lines. */
export function SkeletonCard({
  lines = 3,
  showPill = false,
  tone = 'default',
}: {
  lines?: number;
  showPill?: boolean;
  tone?: 'default' | 'low';
}) {
  const widths: DimensionValue[] = ['88%', '68%', '76%', '54%'];
  return (
    <View style={[styles.card, { backgroundColor: tone === 'low' ? colors.surfaceLow : colors.surface }]}>
      <View style={styles.cardTop}>
        <SkeletonBlock width="46%" height={16} borderRadius={radius.xs} />
        {showPill ? <SkeletonBlock width={68} height={24} borderRadius={radius.pill} /> : null}
      </View>
      {Array.from({ length: lines }, (_, i) => (
        <SkeletonBlock key={i} width={widths[i % widths.length]} height={12} borderRadius={radius.xs} />
      ))}
    </View>
  );
}

/** M3 Expressive segmented list skeleton rows (e.g. online food search or lap splits). */
export function SkeletonRowGroup({ count = 4 }: { count?: number }) {
  const widths: DimensionValue[] = ['58%', '72%', '48%', '64%', '52%'];
  return (
    <View style={styles.rowGroup}>
      {Array.from({ length: count }, (_, idx) => (
        <View key={idx} style={[styles.row, segmentedCorners(idx === 0, idx === count - 1)]}>
          <SkeletonBlock width={34} height={34} borderRadius={radius.pill} />
          <View style={styles.rowBody}>
            <SkeletonBlock width={widths[idx % widths.length]} height={14} borderRadius={radius.xs} />
            <SkeletonBlock width="38%" height={11} borderRadius={radius.xs} />
          </View>
          <SkeletonBlock width={64} height={24} borderRadius={radius.pill} />
        </View>
      ))}
    </View>
  );
}

/** Tonal chart card skeleton for FIT telemetry or trend fetches. */
export function SkeletonChartCard({ bars = 10 }: { bars?: number }) {
  const heights = [36, 58, 74, 52, 86, 68, 92, 60, 78, 48, 70, 64];
  return (
    <View style={styles.card}>
      <SkeletonBlock width="32%" height={12} borderRadius={radius.xs} />
      <SkeletonBlock width="44%" height={28} borderRadius={radius.sm} />
      <SkeletonBlock width="62%" height={12} borderRadius={radius.xs} />
      <View style={styles.chartBars}>
        {Array.from({ length: bars }, (_, idx) => (
          <SkeletonBlock
            key={idx}
            height={heights[idx % heights.length]}
            borderRadius={radius.xs}
            style={{ flex: 1 }}
          />
        ))}
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.lg,
    marginBottom: space.md,
    gap: space.sm,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  rowGroup: {
    gap: 3,
    marginBottom: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 62,
  },
  rowBody: {
    flex: 1,
    gap: 6,
  },
  chartBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    height: 108,
    marginTop: space.xs,
  },
}));
