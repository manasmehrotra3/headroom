/**
 * Native UI-thread motion primitives modelled on Compose Material 3 Expressive's
 * `MotionScheme.expressive()`: spatial springs with subtle overshoot, fast tactile press
 * responses with corner-radius morphing, staggered entrances, smooth bottom sheets with
 * drag-to-dismiss and exit choreography, expandable containers, and subtle haptics.
 */
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  LinearTransition,
  ZoomIn,
  ZoomOut,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type WithSpringConfig,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { colors, radius, space, themedStyles } from './theme';

/** Expressive spatial spring: bouncy, organic settle for morphs, badges, and sheets. */
export const EXPRESSIVE_SPRING: WithSpringConfig = {
  damping: 16,
  stiffness: 260,
  mass: 0.85,
};

/** Fast effects spring: snappy tactile press and indicator shifts. */
export const EXPRESSIVE_FAST_SPRING: WithSpringConfig = {
  damping: 18,
  stiffness: 380,
  mass: 0.7,
};

/** Gentle spatial spring: larger containers, hero cards, and sheet lifts. */
export const EXPRESSIVE_GENTLE_SPRING: WithSpringConfig = {
  damping: 20,
  stiffness: 195,
  mass: 0.95,
};

/** Crisp effects spring with minimal overshoot for state layers and subtle reveals. */
export const EXPRESSIVE_EFFECTS_SPRING: WithSpringConfig = {
  damping: 24,
  stiffness: 360,
  mass: 0.75,
};

/** Material 3 emphasized easing curves. */
export const M3_EASING_EMPHASIZED = Easing.bezier(0.2, 0, 0, 1);
export const M3_EASING_DECELERATE = Easing.bezier(0.05, 0.7, 0.1, 1);
export const M3_EASING_ACCELERATE = Easing.bezier(0.3, 0, 0.8, 0.15);

/** Smooth native layout transition when lists expand, filter, or reorder. */
export const M3_LAYOUT = LinearTransition.springify().damping(18).stiffness(240).mass(0.85);

/** Standard Material item entrance and exit presets for dynamic lists. */
export const M3_ITEM_ENTER = FadeInDown.duration(220).springify().damping(18).stiffness(260).mass(0.82);
export const M3_ITEM_EXIT = FadeOut.duration(150);

const supportsHaptics = Platform.OS === 'ios' || Platform.OS === 'android';

export function hapticTap() {
  if (!supportsHaptics) return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function hapticSelect() {
  if (!supportsHaptics) return;
  void Haptics.selectionAsync().catch(() => {});
}

export function hapticSuccess() {
  if (!supportsHaptics) return;
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

export function hapticMedium() {
  if (!supportsHaptics) return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

export type HapticKind = 'none' | 'tap' | 'select' | 'medium' | 'success';

function fireHaptic(kind: HapticKind) {
  if (kind === 'tap') hapticTap();
  else if (kind === 'select') hapticSelect();
  else if (kind === 'medium') hapticMedium();
  else if (kind === 'success') hapticSuccess();
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Tactile M3 Expressive pressable running entirely on the native UI thread.
 * Scales smoothly with spring bounce, applies a subtle state-layer opacity shift,
 * optionally morphs corner radius on press (M3 Expressive shape morph), and triggers haptics.
 */
export function M3Pressable({
  children,
  style,
  scaleTo = 0.965,
  pressOpacity = 0.92,
  morphRadius,
  haptic = 'tap',
  disabled,
  onPress,
  onPressIn,
  onPressOut,
  ...rest
}: Omit<PressableProps, 'style'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  /** Opacity while pressed (M3 state layer feedback). Defaults to 0.92. */
  pressOpacity?: number;
  /** Optional M3 Expressive corner-radius morph while pressed (e.g. pill 28 -> 14). */
  morphRadius?: { rest: number; pressed: number };
  haptic?: HapticKind;
}) {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const hasMorph = Boolean(morphRadius);
  const corner = useSharedValue(morphRadius?.rest ?? -1);

  useEffect(() => {
    if (morphRadius) {
      corner.value = morphRadius.rest;
    }
  }, [morphRadius?.rest, corner]);

  const animatedStyle = useAnimatedStyle(() => {
    const base: ViewStyle = {
      opacity: opacity.value,
      transform: [{ scale: scale.value }],
    };
    if (hasMorph && corner.value >= 0) {
      base.borderRadius = corner.value;
    }
    return base;
  });

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPress={(e) => {
        if (disabled) return;
        if (haptic !== 'none') fireHaptic(haptic);
        onPress?.(e);
      }}
      onPressIn={(e) => {
        if (!disabled) {
          opacity.value = withTiming(pressOpacity, { duration: 90, easing: M3_EASING_DECELERATE });
          if (!reducedMotion) {
            scale.value = withSpring(scaleTo, EXPRESSIVE_FAST_SPRING);
            if (morphRadius) {
              corner.value = withSpring(morphRadius.pressed, EXPRESSIVE_FAST_SPRING);
            }
          }
        }
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        opacity.value = withTiming(1, { duration: 150, easing: M3_EASING_EMPHASIZED });
        if (!reducedMotion) {
          scale.value = withSpring(1, EXPRESSIVE_SPRING);
          if (morphRadius) {
            corner.value = withSpring(morphRadius.rest, EXPRESSIVE_SPRING);
          }
        }
        onPressOut?.(e);
      }}
      style={[style, animatedStyle, disabled && { opacity: 0.45 }]}
    >
      {children}
    </AnimatedPressable>
  );
}

/**
 * Staggered native UI-thread entrance for dashboard cards, list groups, and hero blocks.
 * Uses M3 Expressive spring physics with a subtle directional settle and respects reduced motion.
 */
export function M3Enter({
  children,
  index = 0,
  style,
  layout = false,
  disabled = false,
  direction = 'up',
}: {
  children: ReactNode;
  index?: number;
  style?: StyleProp<ViewStyle>;
  layout?: boolean;
  disabled?: boolean;
  direction?: 'up' | 'left' | 'right' | 'fade';
}) {
  const reducedMotion = useReducedMotion();

  if (disabled) {
    return <Animated.View layout={layout && !reducedMotion ? M3_LAYOUT : undefined} style={style}>{children}</Animated.View>;
  }

  const delay = Math.min(index, 8) * 38;
  const entering = reducedMotion
    ? FadeIn.delay(Math.min(delay, 120)).duration(140)
    : direction === 'fade'
      ? FadeIn.delay(delay).duration(220)
      : direction === 'left'
        ? FadeInLeft.delay(delay).springify().damping(20).stiffness(250).mass(0.85)
        : direction === 'right'
          ? FadeInRight.delay(delay).springify().damping(20).stiffness(250).mass(0.85)
          : FadeInDown.delay(delay).springify().damping(18).stiffness(220).mass(0.85);

  return (
    <Animated.View
      entering={entering}
      layout={layout && !reducedMotion ? M3_LAYOUT : undefined}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Smoothly animated mount/unmount container for collapsible sections, inline notes,
 * error/warning banners, and revealed cards. Reflows surrounding siblings via M3_LAYOUT.
 */
export function M3Expand({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <Animated.View
      entering={
        reducedMotion
          ? FadeIn.duration(120)
          : FadeInDown.duration(220).springify().damping(19).stiffness(260).mass(0.82)
      }
      exiting={FadeOut.duration(140)}
      layout={reducedMotion ? undefined : M3_LAYOUT}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Gives numeric readouts or status badges a crisp Material 3 spring pop whenever
 * `triggerKey` changes after initial mount.
 */
export function M3PopValue({
  triggerKey,
  children,
  style,
  peakScale = 1.09,
}: {
  triggerKey: string | number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  peakScale?: number;
}) {
  const reducedMotion = useReducedMotion();
  const mountedRef = useRef(false);
  const scale = useSharedValue(1);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (reducedMotion) return;
    scale.value = withSequence(
      withSpring(peakScale, EXPRESSIVE_FAST_SPRING),
      withSpring(1, EXPRESSIVE_SPRING),
    );
  }, [triggerKey, peakScale, reducedMotion, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

/**
 * Animated Material 3 selection checkmark or badge pop-in / pop-out.
 */
export function M3Checkmark({
  visible,
  children,
  style,
}: {
  visible: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  if (!visible) return null;

  return (
    <Animated.View
      entering={reducedMotion ? FadeIn.duration(110) : ZoomIn.springify().damping(15).stiffness(340).mass(0.75)}
      exiting={reducedMotion ? FadeOut.duration(100) : ZoomOut.duration(120)}
      style={style}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Continuous UI-thread rotation wrapper (e.g. sync refresh icon while loading).
 */
export function M3Spin({
  spinning,
  children,
  duration = 900,
  style,
}: {
  spinning: boolean;
  children: ReactNode;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  const angle = useSharedValue(0);

  useEffect(() => {
    if (spinning && !reducedMotion) {
      angle.value = 0;
      angle.value = withRepeat(withTiming(360, { duration, easing: Easing.linear }), -1, false);
    } else {
      cancelAnimation(angle);
      angle.value = withTiming(0, { duration: 180, easing: M3_EASING_EMPHASIZED });
    }
  }, [spinning, duration, reducedMotion, angle]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${angle.value}deg` }],
  }));

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
}

/**
 * Material 3 Expressive modal bottom sheet with:
 * - Smooth spring entrance AND emphasized-accelerate exit before unmounting the Modal
 * - Drag-to-dismiss handle with rubber-band upward resistance
 * - Animated layout transitions when sheet content changes height
 */
export function M3Sheet({
  visible,
  onClose,
  children,
  sheetStyle,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  sheetStyle?: StyleProp<ViewStyle>;
}) {
  const { height: windowHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);

  const dismissDistance = Math.max(360, Math.round(windowHeight * 0.65));
  const translateY = useSharedValue(dismissDistance);
  const backdropOpacity = useSharedValue(0);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) {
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
  }, [visible, mounted, dismissDistance, reducedMotion, backdropOpacity, translateY]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => {
        if (g.dy >= 0) {
          translateY.value = g.dy;
          backdropOpacity.value = Math.max(0.15, 1 - g.dy / 360);
        } else {
          // Gentle rubber-band resistance when dragging upward.
          translateY.value = g.dy * 0.16;
        }
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 85 || g.vy > 0.65) {
          hapticTap();
          onCloseRef.current();
        } else {
          backdropOpacity.value = withTiming(1, { duration: 160, easing: M3_EASING_DECELERATE });
          translateY.value = withSpring(0, EXPRESSIVE_SPRING);
        }
      },
      onPanResponderTerminate: () => {
        backdropOpacity.value = withTiming(1, { duration: 160, easing: M3_EASING_DECELERATE });
        translateY.value = withSpring(0, EXPRESSIVE_SPRING);
      },
    }),
  ).current;

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const containerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!mounted) return null;

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={sheetStyles.root}>
        <Animated.View style={[sheetStyles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss sheet" />
        </Animated.View>
        <Animated.View
          layout={reducedMotion ? undefined : M3_LAYOUT}
          style={[sheetStyles.sheet, sheetStyle, containerStyle]}
        >
          <View {...panResponder.panHandlers} style={sheetStyles.handleHit}>
            <View style={sheetStyles.handle} />
          </View>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const sheetStyles = themedStyles(() => ({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6, 10, 14, 0.68)' },
  sheet: {
    backgroundColor: colors.sheet,
    paddingHorizontal: space.lg,
    paddingBottom: space.xxl,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    gap: space.md,
  },
  handleHit: {
    alignItems: 'center',
    paddingTop: space.md,
    paddingBottom: space.xs,
    marginBottom: -space.xs,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    backgroundColor: colors.outlineVariant,
  },
}));
