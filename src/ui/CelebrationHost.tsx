/**
 * Global celebration host mounted once in RootLayout.
 * - Tier 1 (micro): non-blocking floating M3 Expressive pill above the tab bar + localized confetti burst.
 * - Tier 2 (milestone): dismissible M3 Expressive bottom sheet with spinning ScallopBadge, delta card,
 *   full-screen confetti shower, and "Let's go!" primary action.
 */
import { router, useSegments } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  FadeInDown,
  FadeOutDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import type { CelebrationEvent, CelebrationTone } from '@/domain/celebrations';
import { useCelebrationStore } from '@/stores/celebrations';
import { ConfettiOverlay } from './ConfettiOverlay';
import { AnimatedLinearBar, ScallopBadge, segmentedCorners } from './expressive';
import {
  EXPRESSIVE_GENTLE_SPRING,
  M3_EASING_ACCELERATE,
  M3_EASING_DECELERATE,
  M3Pressable,
  hapticMedium,
  hapticSuccess,
  hapticTap,
} from './motion';
import { colors, elevation, font, radius, space, themedStyles, typeface } from './theme';

function toneColors(tone: CelebrationTone) {
  if (tone === 'success') {
    return {
      container: colors.successContainer,
      onContainer: colors.onSuccessContainer,
      badgeBg: colors.success,
      badgeFg: colors.onPrimary,
    };
  }
  if (tone === 'tertiary') {
    return {
      container: colors.tertiaryContainer,
      onContainer: colors.onTertiaryContainer,
      badgeBg: colors.tertiary,
      badgeFg: colors.onTertiary,
    };
  }
  return {
    container: colors.primaryContainer,
    onContainer: colors.onPrimaryContainer,
    badgeBg: colors.primary,
    badgeFg: colors.onPrimary,
  };
}

export function CelebrationHost() {
  const micro = useCelebrationStore((s) => s.micro);
  const sheet = useCelebrationStore((s) => s.sheet);
  const burst = useCelebrationStore((s) => s.burst);
  const dismissMicro = useCelebrationStore((s) => s.dismissMicro);
  const dismissSheet = useCelebrationStore((s) => s.dismissSheet);
  const clearBurst = useCelebrationStore((s) => s.clearBurst);

  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const reducedMotion = useReducedMotion();

  const onTabs = segments[0] === '(tabs)';
  const tabBarBottom = Math.max(insets.bottom, space.md) + space.xs;
  const bottomOffset = onTabs ? tabBarBottom + 76 : Math.max(insets.bottom, space.md) + space.sm;

  // Auto-dismiss Tier 1 micro celebration pill and fire tactile haptic.
  useEffect(() => {
    if (!micro) return;
    hapticSuccess();
    const timer = setTimeout(() => dismissMicro(micro.id), 4000);
    return () => clearTimeout(timer);
  }, [micro?.id, dismissMicro]);

  // Double-beat haptic for Tier 2 milestone celebration sheet.
  useEffect(() => {
    if (!sheet) return;
    hapticSuccess();
    const t = setTimeout(() => hapticMedium(), 140);
    return () => clearTimeout(t);
  }, [sheet?.id]);

  const onBurstDone = useCallback(
    (id: number) => {
      clearBurst(id);
    },
    [clearBurst],
  );

  // When a Tier 2 modal is open, confetti renders inside the Modal so it rains above the sheet.
  const rootBurst = sheet ? null : burst;

  return (
    <>
      <ConfettiOverlay burst={rootBurst} onDone={onBurstDone} />

      {micro && !sheet ? (
        <View
          pointerEvents="box-none"
          style={[StyleSheet.absoluteFill, styles.microHost, { paddingBottom: bottomOffset }]}
        >
          <MicroPill
            key={micro.id}
            event={micro.event}
            reducedMotion={reducedMotion}
            onDismiss={() => dismissMicro(micro.id)}
          />
        </View>
      ) : null}

      <MilestoneModal
        sheet={sheet}
        burst={sheet ? burst : null}
        onBurstDone={onBurstDone}
        onClose={dismissSheet}
      />
    </>
  );
}

function MicroPill({
  event,
  reducedMotion,
  onDismiss,
}: {
  event: CelebrationEvent;
  reducedMotion: boolean;
  onDismiss: () => void;
}) {
  const palette = toneColors(event.tone);
  const entering = reducedMotion
    ? FadeInDown.duration(140)
    : FadeInDown.springify().damping(16).stiffness(260).mass(0.85);
  const exiting = FadeOutDown.duration(160);

  return (
    <Animated.View
      entering={entering}
      exiting={exiting}
      accessibilityLiveRegion="polite"
      style={[styles.microCard, { backgroundColor: palette.container }]}
    >
      <M3Pressable
        onPress={() => {
          hapticTap();
          onDismiss();
        }}
        haptic="none"
        scaleTo={0.985}
        style={styles.microInner}
      >
        <ScallopBadge
          label={event.badgeLabel}
          size={40}
          backgroundColor={palette.badgeBg}
          textColor={palette.badgeFg}
        />
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={[styles.microTitle, { color: palette.onContainer }]} numberOfLines={1}>
            {event.title}
          </Text>
          <Text style={[styles.microSub, { color: palette.onContainer }]} numberOfLines={2}>
            {event.subtitle}
          </Text>
        </View>
      </M3Pressable>
    </Animated.View>
  );
}

function MilestoneModal({
  sheet,
  burst,
  onBurstDone,
  onClose,
}: {
  sheet: { id: number; events: CelebrationEvent[] } | null;
  burst: { id: number; intensity: 'micro' | 'milestone' } | null;
  onBurstDone: (id: number) => void;
  onClose: () => void;
}) {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(sheet !== null);
  const [cached, setCached] = useState(sheet);

  const dismissDistance = Math.max(420, Math.round(windowHeight * 0.72));
  const translateY = useSharedValue(dismissDistance);
  const backdropOpacity = useSharedValue(0);

  useEffect(() => {
    if (sheet) {
      setCached(sheet);
      setMounted(true);
      backdropOpacity.value = withTiming(1, { duration: 200, easing: M3_EASING_DECELERATE });
      translateY.value = reducedMotion
        ? withTiming(0, { duration: 160, easing: M3_EASING_DECELERATE })
        : withSpring(0, EXPRESSIVE_GENTLE_SPRING);
    } else if (mounted) {
      backdropOpacity.value = withTiming(0, { duration: 180, easing: M3_EASING_ACCELERATE });
      translateY.value = withTiming(
        dismissDistance,
        { duration: reducedMotion ? 130 : 210, easing: M3_EASING_ACCELERATE },
        (finished) => {
          if (finished) {
            scheduleOnRN(setMounted, false);
          }
        },
      );
    }
  }, [sheet, mounted, dismissDistance, reducedMotion, backdropOpacity, translateY]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const active = sheet ?? cached;
  if (!mounted || !active || active.events.length === 0) return null;

  const events = active.events;
  const isMulti = events.length > 1;
  const first = events[0];
  const primaryRoute = events.find((e) => e.route)?.route;

  const openRoute = () => {
    onClose();
    if (primaryRoute) {
      router.push(primaryRoute as never);
    }
  };

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss celebration" />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, space.lg) + space.sm },
            sheetStyle,
          ]}
        >
          <View style={styles.handle} />

          {isMulti ? (
            <MultiMilestoneBody events={events} />
          ) : (
            <SingleMilestoneBody event={first} />
          )}

          <View style={styles.ctaRow}>
            <M3Pressable
              accessibilityRole="button"
              onPress={onClose}
              haptic="medium"
              morphRadius={{ rest: 26, pressed: 14 }}
              style={styles.primaryCta}
            >
              <Text style={styles.primaryCtaText}>Let&apos;s go!</Text>
            </M3Pressable>
            {primaryRoute ? (
              <M3Pressable
                accessibilityRole="button"
                onPress={openRoute}
                haptic="tap"
                style={styles.secondaryCta}
              >
                <Text style={styles.secondaryCtaText}>Milestones</Text>
              </M3Pressable>
            ) : null}
          </View>
        </Animated.View>

        <ConfettiOverlay burst={burst} onDone={onBurstDone} />
      </View>
    </Modal>
  );
}

function SingleMilestoneBody({ event }: { event: CelebrationEvent }) {
  const palette = toneColors(event.tone);

  return (
    <View style={styles.singleWrap}>
      <ScallopBadge
        label={event.badgeLabel}
        size={92}
        backgroundColor={palette.container}
        textColor={palette.onContainer}
        ambientSpin
      />

      <View style={[styles.kickerPill, { backgroundColor: colors.successContainer }]}>
        <Text style={[styles.kickerText, { color: colors.onSuccessContainer }]}>{event.kicker}</Text>
      </View>

      {event.headlineValue ? (
        <Text style={styles.heroValue}>{event.headlineValue}</Text>
      ) : null}
      <Text style={styles.heroTitle}>{event.title}</Text>
      <Text style={styles.heroSub}>{event.subtitle}</Text>

      {event.comparison ? (
        <View style={styles.comparisonCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.compLabel}>{event.comparison.previousLabel}</Text>
            <Text style={styles.compValue}>{event.comparison.previousValue}</Text>
          </View>
          <Text style={styles.compArrow}>→</Text>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Text style={styles.compLabel}>{event.comparison.currentLabel}</Text>
            <Text style={[styles.compValue, { color: colors.success }]}>{event.comparison.currentValue}</Text>
          </View>
        </View>
      ) : null}

      {event.goalProgress ? (
        <View style={styles.progressWrap}>
          <View style={styles.progressLabels}>
            <Text style={styles.progressMeta}>{event.goalProgress.leftLabel}</Text>
            <Text style={[styles.progressMeta, { color: colors.success }]}>{event.goalProgress.centerLabel}</Text>
            <Text style={styles.progressMeta}>{event.goalProgress.rightLabel}</Text>
          </View>
          <AnimatedLinearBar progress={event.goalProgress.fraction} color={colors.success} height={8} />
        </View>
      ) : null}
    </View>
  );
}

function MultiMilestoneBody({ events }: { events: CelebrationEvent[] }) {
  return (
    <View style={styles.multiWrap}>
      <View style={styles.multiHeader}>
        <ScallopBadge
          label={String(events.length)}
          size={62}
          backgroundColor={colors.primaryContainer}
          textColor={colors.onPrimaryContainer}
          ambientSpin
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.multiKicker}>Big win synced</Text>
          <Text style={styles.multiTitle}>{events.length} new records set</Text>
          <Text style={styles.multiSub}>Stacked in one summary so nothing gets missed.</Text>
        </View>
      </View>

      <ScrollView style={styles.multiList} showsVerticalScrollIndicator={false}>
        <View style={{ gap: 3 }}>
          {events.map((ev, idx) => (
            <View
              key={ev.dedupeKey}
              style={[styles.multiRow, segmentedCorners(idx === 0, idx === events.length - 1)]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.multiRowTitle} numberOfLines={1}>
                  {ev.title}
                </Text>
                <Text style={styles.multiRowSub} numberOfLines={1}>
                  {ev.previousSummary ?? ev.kicker}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                {ev.headlineValue ? (
                  <Text style={styles.multiRowValue}>{ev.headlineValue}</Text>
                ) : null}
                {ev.deltaLabel ? (
                  <Text style={styles.multiRowDelta}>{ev.deltaLabel}</Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => ({
  microHost: {
    justifyContent: 'flex-end',
    paddingHorizontal: space.lg,
    zIndex: 120,
  },
  microCard: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: elevation.shadowOpacity,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  microInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md + 2,
    paddingVertical: space.md,
  },
  microTitle: {
    fontSize: font.body,
    ...typeface('heading'),
  },
  microSub: {
    fontSize: font.small - 1,
    opacity: 0.86,
    ...typeface('body'),
    lineHeight: 18,
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(6, 10, 14, 0.68)',
  },
  sheet: {
    backgroundColor: colors.sheet,
    borderTopLeftRadius: radius.xl + 2,
    borderTopRightRadius: radius.xl + 2,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    gap: space.lg,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    backgroundColor: colors.outlineVariant,
    alignSelf: 'center',
  },
  singleWrap: {
    alignItems: 'center',
    gap: space.sm,
  },
  kickerPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
    marginTop: space.xs,
  },
  kickerText: {
    fontSize: font.caption + 1,
    ...typeface('label'),
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  heroValue: {
    color: colors.onSurface,
    fontSize: font.hero,
    ...typeface('display'),
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.8,
  },
  heroTitle: {
    color: colors.onSurface,
    fontSize: font.large + 2,
    ...typeface('title'),
    textAlign: 'center',
  },
  heroSub: {
    color: colors.onSurfaceVariant,
    fontSize: font.small + 1,
    ...typeface('body'),
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: space.xs,
  },
  comparisonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    marginTop: space.xs,
  },
  compLabel: {
    color: colors.onSurfaceVariant,
    fontSize: font.caption + 1,
    ...typeface('body'),
  },
  compValue: {
    color: colors.onSurface,
    fontSize: font.body,
    ...typeface('metric'),
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  compArrow: {
    color: colors.primary,
    fontSize: font.large,
    ...typeface('heading'),
  },
  progressWrap: {
    width: '100%',
    gap: space.sm,
    marginTop: space.xs,
  },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  progressMeta: {
    color: colors.onSurfaceVariant,
    fontSize: font.caption + 1,
    ...typeface('bodyMedium'),
    fontVariant: ['tabular-nums'],
  },
  multiWrap: {
    gap: space.md,
  },
  multiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  multiKicker: {
    color: colors.success,
    fontSize: font.caption + 1,
    ...typeface('label'),
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  multiTitle: {
    color: colors.onSurface,
    fontSize: font.title - 2,
    ...typeface('title'),
  },
  multiSub: {
    color: colors.onSurfaceVariant,
    fontSize: font.small,
    ...typeface('body'),
  },
  multiList: {
    maxHeight: 240,
  },
  multiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  multiRowTitle: {
    color: colors.onSurface,
    fontSize: font.body,
    ...typeface('heading'),
  },
  multiRowSub: {
    color: colors.onSurfaceVariant,
    fontSize: font.small - 1,
    ...typeface('body'),
  },
  multiRowValue: {
    color: colors.onSurface,
    fontSize: font.body + 1,
    ...typeface('metric'),
    fontVariant: ['tabular-nums'],
  },
  multiRowDelta: {
    color: colors.success,
    fontSize: font.small - 1,
    ...typeface('bodyBold'),
    fontVariant: ['tabular-nums'],
  },
  ctaRow: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
  },
  primaryCta: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  primaryCtaText: {
    color: colors.onPrimary,
    fontSize: font.body + 1,
    ...typeface('bodyBold'),
  },
  secondaryCta: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  secondaryCtaText: {
    color: colors.onSurface,
    fontSize: font.small + 1,
    ...typeface('bodyBold'),
  },
}));
