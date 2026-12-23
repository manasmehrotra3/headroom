/**
 * Yearly distance progress tracker shown on the Today landing page whenever at least one
 * running, cycling, or swimming yearly goal is configured.
 *
 * Uses horizontal sport-colored bars with a vertical YTD pace tick showing expected progress
 * on today's date, plus ahead/behind status chips.
 */
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import {
  formatGoalMiles,
  formatPaceDelta,
  formatRemainingLine,
  YEARLY_SPORT_META,
  type YearlyGoalProgress,
  type YearlyGoalSport,
  type YearlyGoalsSummary,
} from '@/domain/yearlyGoals';
import { BikeIcon, RunIcon, SwimIcon } from '@/ui/icons';
import { EXPRESSIVE_FAST_SPRING, M3_EASING_DECELERATE, M3Pressable } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

function SportGlyph({ sport, color }: { sport: YearlyGoalSport; color: string }) {
  if (sport === 'run') return <RunIcon color={color} size={15} />;
  if (sport === 'cycling') return <BikeIcon color={color} size={15} />;
  return <SwimIcon color={color} size={15} />;
}

function sportColor(item: YearlyGoalProgress): string {
  if (item.hit) return colors.success;
  if (item.sport === 'run') return colors.sportRun;
  if (item.sport === 'cycling') return colors.sportCycling;
  return colors.sportSwim;
}

function PaceProgressBar({
  progress,
  elapsedFraction,
  color,
  height = 8,
}: {
  progress: number;
  elapsedFraction: number;
  color: string;
  height?: number;
}) {
  const reducedMotion = useReducedMotion();
  const trackWidth = useSharedValue(0);
  const clamped = Math.max(0, Math.min(1, progress));
  const anim = useSharedValue(clamped);

  useEffect(() => {
    anim.value = reducedMotion
      ? withTiming(clamped, { duration: 150, easing: M3_EASING_DECELERATE })
      : withSpring(clamped, EXPRESSIVE_FAST_SPRING);
  }, [clamped, reducedMotion, anim]);

  const fillStyle = useAnimatedStyle(() => ({
    width: trackWidth.value * anim.value,
  }));

  const tickLeft = `${Math.max(2, Math.min(98, elapsedFraction * 100))}%` as const;

  return (
    <View style={[styles.barWrap, { height: height + 6 }]}>
      <View
        onLayout={(e) => {
          trackWidth.value = e.nativeEvent.layout.width;
        }}
        style={[styles.barTrack, { height }]}
      >
        <Animated.View style={[{ height, borderRadius: radius.pill, backgroundColor: color }, fillStyle]} />
      </View>
      <View
        pointerEvents="none"
        style={[styles.paceTick, { left: tickLeft, height: height + 4 }]}
      />
    </View>
  );
}

export function YearlyGoalsCard({ summary }: { summary: YearlyGoalsSummary }) {
  if (summary.items.length === 0) return null;

  const yearPct = Math.round(summary.elapsedFraction * 100);
  const single = summary.items.length === 1;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>{summary.year} DISTANCE GOALS</Text>
          <Text style={styles.sub}>
            Day {summary.dayOfYear} of {summary.daysInYear} · {yearPct}% of year
          </Text>
        </View>
        <M3Pressable
          accessibilityRole="button"
          accessibilityLabel="Edit yearly distance goals"
          onPress={() => router.push('/edit/yearly-goals')}
          haptic="tap"
          scaleTo={0.95}
          style={styles.editPill}
        >
          <Text style={styles.editText}>Edit ›</Text>
        </M3Pressable>
      </View>

      <View style={styles.rows}>
        {summary.items.map((item) => {
          const meta = YEARLY_SPORT_META[item.sport];
          const color = sportColor(item);
          const paceGood = item.hit || item.paceDeltaMi >= -0.05;
          const deltaLabel = formatPaceDelta(item);

          return (
            <M3Pressable
              key={item.sport}
              accessibilityRole="button"
              accessibilityLabel={`${meta.title}: ${formatGoalMiles(item.doneMi)} of ${formatGoalMiles(item.goalMi)} miles, ${item.percent}%`}
              onPress={() => router.push({ pathname: '/progress/[sport]', params: { sport: item.sport, range: 'YTD' } })}
              haptic="tap"
              scaleTo={0.985}
              style={styles.row}
            >
              <View style={styles.rowTop}>
                <View style={styles.rowLeft}>
                  <View style={[styles.iconWell, { backgroundColor: `${color}22` }]}>
                    <SportGlyph sport={item.sport} color={color} />
                  </View>
                  <View style={{ flexShrink: 1 }}>
                    <Text style={styles.sportName} numberOfLines={1}>
                      {meta.title}
                    </Text>
                    <Text style={styles.distanceText} numberOfLines={1}>
                      {formatGoalMiles(item.doneMi)} / {formatGoalMiles(item.goalMi)} mi
                    </Text>
                  </View>
                </View>

                <View style={styles.rowRight}>
                  <View style={[styles.deltaPill, paceGood ? styles.deltaGood : styles.deltaWarn]}>
                    <Text style={[styles.deltaText, paceGood ? styles.deltaGoodText : styles.deltaWarnText]}>
                      {deltaLabel}
                    </Text>
                  </View>
                  <Text style={styles.pctText}>{item.percent}%</Text>
                </View>
              </View>

              <PaceProgressBar
                progress={item.progress}
                elapsedFraction={summary.elapsedFraction}
                color={color}
                height={single ? 10 : 8}
              />

              {single ? <Text style={styles.remainingText}>{formatRemainingLine(item)}</Text> : null}
            </M3Pressable>
          );
        })}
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
    gap: space.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  kicker: {
    color: colors.onSurfaceVariant,
    fontSize: font.caption + 1,
    ...typeface('label'),
    letterSpacing: 0.9,
  },
  sub: {
    color: colors.onSurfaceVariant,
    fontSize: font.small - 1,
    ...typeface('body'),
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  editPill: {
    backgroundColor: colors.surfaceHighest,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  editText: {
    color: colors.onSurface,
    fontSize: font.small - 1,
    ...typeface('bodyMedium'),
  },
  rows: {
    gap: space.md,
  },
  row: {
    gap: 6,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm + 2,
    flex: 1,
    minWidth: 0,
  },
  iconWell: {
    width: 32,
    height: 32,
    borderRadius: radius.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sportName: {
    color: colors.onSurface,
    fontSize: font.body,
    ...typeface('heading'),
    lineHeight: 19,
  },
  distanceText: {
    color: colors.onSurfaceVariant,
    fontSize: font.small - 1,
    ...typeface('bodyMedium'),
    fontVariant: ['tabular-nums'],
    lineHeight: 17,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    flexShrink: 0,
  },
  deltaPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  deltaGood: {
    backgroundColor: colors.successContainer,
  },
  deltaWarn: {
    backgroundColor: colors.warningContainer,
  },
  deltaText: {
    fontSize: font.caption,
    ...typeface('bodyBold'),
    fontVariant: ['tabular-nums'],
  },
  deltaGoodText: {
    color: colors.onSuccessContainer,
  },
  deltaWarnText: {
    color: colors.onWarningContainer,
  },
  pctText: {
    color: colors.onSurface,
    fontSize: font.body,
    ...typeface('metric'),
    fontVariant: ['tabular-nums'],
    minWidth: 38,
    textAlign: 'right',
  },
  barWrap: {
    justifyContent: 'center',
    position: 'relative',
    width: '100%',
  },
  barTrack: {
    width: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceHighest,
    overflow: 'hidden',
  },
  paceTick: {
    position: 'absolute',
    width: 2,
    borderRadius: 2,
    marginLeft: -1,
    backgroundColor: colors.onSurface,
    opacity: 0.78,
  },
  remainingText: {
    color: colors.onSurfaceVariant,
    fontSize: font.small - 1,
    ...typeface('body'),
    fontVariant: ['tabular-nums'],
  },
}));
