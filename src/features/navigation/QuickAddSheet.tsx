/**
 * Material 3 Expressive FAB Menu:
 * Staggered floating pill items (`primaryContainer`) springing upward from the trailing FAB,
 * over a fading dark scrim, with full enter AND exit choreography before unmounting the modal.
 */
import { router, type Href } from 'expo-router';
import { useEffect, useState, type ComponentType } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { todayKey } from '@/domain/dates';
import type { LogSlot } from '@/domain/nutrition/types';
import { CameraIcon, FoodIcon, HeartIcon, PlusIcon, RunIcon, ScaleIcon } from '@/ui/icons';
import {
  EXPRESSIVE_SPRING,
  M3_EASING_ACCELERATE,
  M3_EASING_DECELERATE,
  M3Pressable,
} from '@/ui/motion';
import { colors, elevation, font, radius, space, themedStyles, typeface } from '@/ui/theme';

function defaultMealSlot(hour: number): LogSlot {
  if (hour < 11) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 18) return 'snack';
  return 'dinner';
}

interface QuickAction {
  label: string;
  hint: string;
  Icon: ComponentType<{ color: string; size?: number }>;
  tone?: 'primary' | 'tertiary';
  go: () => void;
}

function buildActions(): QuickAction[] {
  const push = (href: Href) => () => router.push(href);
  return [
    {
      label: 'Snap a meal',
      hint: 'Photo estimate with Claude',
      Icon: CameraIcon,
      tone: 'tertiary',
      go: () =>
        router.push({
          pathname: '/food/photo',
          params: { slot: defaultMealSlot(new Date().getHours()), date: todayKey() },
        }),
    },
    { label: 'Morning check-in', hint: 'Energy, soreness, pain', Icon: HeartIcon, go: push('/log/checkin') },
    { label: 'Log food', hint: 'Search, favourites, recents', Icon: FoodIcon, go: push('/food/search') },
    { label: 'Log weight', hint: 'Weigh-in & waist', Icon: ScaleIcon, go: push('/progress/weight') },
    { label: 'Log an activity', hint: 'Tennis, FIT import or manual', Icon: RunIcon, go: push('/log/activity') },
  ];
}

function QuickActionPill({
  action,
  reverseIdx,
  open,
  onSelect,
}: {
  action: QuickAction;
  reverseIdx: number;
  open: boolean;
  onSelect: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const isTertiary = action.tone === 'tertiary';
  const Icon = action.Icon;

  useEffect(() => {
    if (open) {
      const delay = reducedMotion ? 0 : reverseIdx * 34;
      progress.value = withDelay(
        delay,
        reducedMotion
          ? withTiming(1, { duration: 140, easing: M3_EASING_DECELERATE })
          : withSpring(1, { damping: 16, stiffness: 280, mass: 0.8 }),
      );
    } else {
      const delay = reducedMotion ? 0 : Math.min(reverseIdx, 4) * 16;
      progress.value = withDelay(
        delay,
        withTiming(0, { duration: reducedMotion ? 110 : 150, easing: M3_EASING_ACCELERATE }),
      );
    }
  }, [open, reverseIdx, reducedMotion, progress]);

  const itemStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, progress.value)),
    transform: [
      { translateY: (1 - progress.value) * 18 },
      { scale: 0.92 + 0.08 * progress.value },
    ],
  }));

  return (
    <Animated.View style={itemStyle}>
      <M3Pressable
        accessibilityRole="button"
        onPress={onSelect}
        haptic="tap"
        scaleTo={0.95}
        morphRadius={{ rest: 32, pressed: 18 }}
        style={[styles.menuPill, isTertiary && styles.menuPillTertiary]}
      >
        <View style={[styles.iconCircle, isTertiary && styles.iconCircleTertiary]}>
          <Icon color={isTertiary ? colors.onTertiary : colors.onPrimary} size={19} />
        </View>
        <View style={{ flexShrink: 1 }}>
          <Text style={[styles.label, isTertiary && { color: colors.onTertiaryContainer }]}>{action.label}</Text>
          <Text style={[styles.hint, isTertiary && { color: colors.onTertiaryContainer }]}>{action.hint}</Text>
        </View>
      </M3Pressable>
    </Animated.View>
  );
}

export function QuickAddSheet({
  visible,
  bottomOffset = 20,
  onClose,
}: {
  visible: boolean;
  bottomOffset?: number;
  onClose: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const actions = buildActions();

  const scrimOpacity = useSharedValue(0);
  const fabProgress = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      scrimOpacity.value = withTiming(1, { duration: 190, easing: M3_EASING_DECELERATE });
      fabProgress.value = reducedMotion
        ? withTiming(1, { duration: 140, easing: M3_EASING_DECELERATE })
        : withSpring(1, EXPRESSIVE_SPRING);
    } else if (mounted) {
      fabProgress.value = withTiming(0, { duration: 170, easing: M3_EASING_ACCELERATE });
      scrimOpacity.value = withTiming(
        0,
        { duration: reducedMotion ? 120 : 200, easing: M3_EASING_ACCELERATE },
        (finished) => {
          if (finished) {
            scheduleOnRN(setMounted, false);
          }
        },
      );
    }
  }, [visible, mounted, reducedMotion, scrimOpacity, fabProgress]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: scrimOpacity.value,
  }));

  const closeFabStyle = useAnimatedStyle(() => ({
    borderRadius: 20 + fabProgress.value * 11,
    transform: [{ scale: 0.94 + fabProgress.value * 0.06 }],
  }));

  const closeIconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${fabProgress.value * 45}deg` }],
  }));

  if (!mounted) return null;

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close quick add menu" />
        </Animated.View>

        <View pointerEvents="box-none" style={[styles.anchor, { bottom: bottomOffset }]}>
          <View style={styles.menuStack}>
            {actions.map((action, idx) => (
              <QuickActionPill
                key={action.label}
                action={action}
                reverseIdx={actions.length - 1 - idx}
                open={visible}
                onSelect={() => {
                  onClose();
                  action.go();
                }}
              />
            ))}
          </View>

          <View style={styles.closeRow}>
            <M3Pressable
              accessibilityRole="button"
              accessibilityLabel="Close quick add"
              onPress={onClose}
              haptic="medium"
              scaleTo={0.9}
            >
              <Animated.View style={[styles.closeFab, closeFabStyle]}>
                <Animated.View style={closeIconStyle}>
                  <PlusIcon color={colors.onPrimary} size={26} />
                </Animated.View>
              </Animated.View>
            </M3Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  overlay: { flex: 1 },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(6, 10, 14, 0.68)',
  },
  anchor: {
    position: 'absolute',
    right: space.lg,
    left: space.lg,
    alignItems: 'flex-end',
  },
  menuStack: {
    alignItems: 'flex-end',
    gap: 10,
    marginBottom: 14,
  },
  menuPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.primaryContainer,
    paddingLeft: 10,
    paddingRight: 20,
    paddingVertical: 10,
    borderRadius: radius.pill,
    shadowColor: '#000',
    shadowOpacity: elevation.shadowOpacity,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  menuPillTertiary: {
    backgroundColor: colors.tertiaryContainer,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleTertiary: {
    backgroundColor: colors.tertiary,
  },
  label: { color: colors.onPrimaryContainer, fontSize: font.body, ...typeface('bodyBold') },
  hint: { color: colors.onPrimaryContainer, opacity: 0.78, fontSize: font.caption + 1, ...typeface('body'), marginTop: 1 },
  closeRow: { alignItems: 'flex-end' },
  closeFab: {
    width: 62,
    height: 62,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: elevation.shadowOpacity,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
}));
