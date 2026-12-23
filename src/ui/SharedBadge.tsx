import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { ScallopBadge } from './expressive';
import { BikeIcon, FoodIcon, HeartIcon, ProgressIcon, RunIcon, ScaleIcon, SESSION_KIND_ICONS, SwimIcon, TrainIcon } from './icons';
import { M3_EASING_EMPHASIZED } from './motion';
import { colors, space } from './theme';

type Origin = { key: string; x: number; y: number; size: number; time: number };
let pending: Origin | null = null;

// Match in window coordinates across nested Expo Router stacks. No native feature flags.
export function useBadgeLink(key: string, open: () => void) {
  const ref = useRef<View>(null);
  const reduced = useReducedMotion();
  const navigate = () => {
    const node = ref.current;
    if (!node || reduced) return open();
    node.measureInWindow((x, y, size) => {
      if (size > 0) pending = { key, x, y, size, time: Date.now() };
      open();
    });
  };
  return { ref, navigate };
}

export function Badge({ name, size }: { name: string; size: number }) {
  const icons: Record<string, typeof RunIcon> = {
    ...SESSION_KIND_ICONS, Running: RunIcon, Cycling: BikeIcon, Swimming: SwimIcon,
    Strength: TrainIcon, Weight: ScaleIcon, 'VO2 max': HeartIcon, 'Calories and protein': FoodIcon,
  };
  const Icon = icons[name] ?? ProgressIcon;
  return <ScallopBadge size={size} backgroundColor={colors.primary} icon={<Icon color={colors.onPrimary} size={Math.round(size * 0.54)} />} />;
}

export function BadgeHeading({ name, link, children }: { name: string; link: string; children: ReactNode }) {
  const ref = useRef<View>(null);
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }] }));
  useLayoutEffect(() => {
    const origin = pending;
    if (!origin || origin.key !== link) return;
    pending = null;
    if (reduced || Date.now() - origin.time > 1400) return;
    ref.current?.measureInWindow((left, top, width) => {
      if (!width) return;
      const offset = (origin.size - width) / 2;
      x.value = origin.x - left + offset;
      y.value = origin.y - top + offset;
      scale.value = origin.size / width;
      const timing = { duration: 360, easing: M3_EASING_EMPHASIZED };
      x.value = withTiming(0, timing);
      y.value = withTiming(0, timing);
      scale.value = withTiming(1, timing);
    });
  }, [link, reduced, x, y, scale]);
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', zIndex: 2 }}>
      <View ref={ref} collapsable={false}><Animated.View style={style}><Badge name={name} size={46} /></Animated.View></View>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}
