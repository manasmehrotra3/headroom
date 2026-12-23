/**
 * Material 3 fade-through transition each tab plays when it comes into focus.
 *
 * This used to be the tab navigator's own `sceneStyleInterpolator`, which drives opacity from a
 * native-driver `Animated.Value`. Tabs are mounted ahead of time (`lazy: false`), and on a cold
 * start the hidden ones are still mounting while the first sync runs. Tapping one in that window
 * could start its fade before its view existed natively, and the view then kept the start value,
 * opacity 0: an empty page until the next tab switch replayed the fade. Reanimated applies the
 * shared value's current value whenever the view mounts, so a late mount still lands fully visible.
 */
import { useIsFocused } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { M3_EASING_DECELERATE } from '@/ui/motion';

const ENTER = { duration: 250, easing: M3_EASING_DECELERATE };
const REDUCED_ENTER = { duration: 140, easing: M3_EASING_DECELERATE };

export function TabScene({ children }: { children: ReactNode }) {
  const focused = useIsFocused();
  const reducedMotion = useReducedMotion();
  // The tab that is open at launch starts visible: no fade on the first frame.
  const progress = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    progress.value = focused ? withTiming(1, reducedMotion ? REDUCED_ENTER : ENTER) : 0;
  }, [focused, reducedMotion, progress]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: reducedMotion
      ? []
      : [
          { translateY: (1 - progress.value) * 6 },
          { scale: 0.972 + 0.028 * progress.value },
        ],
  }));

  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}
