import { useEffect } from 'react';
import { Image, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { EXERCISE_IMAGES } from '@/data/exerciseImages';
import { M3_EASING_EMPHASIZED } from '@/ui/motion';
import { colors, radius, themedStyles } from '@/ui/theme';

/** Loops the two bundled frames (start / end position) with a smooth cross-fade. */
export function ExerciseFrames({ image, height = 220 }: { image: string; height?: number }) {
  const frames = EXERCISE_IMAGES[image];
  const reducedMotion = useReducedMotion();
  const secondOpacity = useSharedValue(0);

  useEffect(() => {
    if (!frames) return;
    let showingSecond = false;
    const timer = setInterval(() => {
      showingSecond = !showingSecond;
      secondOpacity.value = reducedMotion
        ? showingSecond
          ? 1
          : 0
        : withTiming(showingSecond ? 1 : 0, { duration: 280, easing: M3_EASING_EMPHASIZED });
    }, 950);
    return () => clearInterval(timer);
  }, [frames, reducedMotion, secondOpacity]);

  const secondStyle = useAnimatedStyle(() => ({
    opacity: secondOpacity.value,
  }));

  if (!frames) return <View style={[styles.box, { height }]} />;

  return (
    <View style={[styles.box, { height }]}>
      {/* Both frames stay mounted so switching never flickers. */}
      <Image source={frames[0]} style={styles.image} resizeMode="contain" />
      <Animated.View style={[styles.image, secondStyle]}>
        <Image source={frames[1]} style={styles.image} resizeMode="contain" />
      </Animated.View>
    </View>
  );
}

const styles = themedStyles(() => ({
  box: { width: '100%', borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#F4F4F4' },
  image: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%', backgroundColor: colors.surface },
}));
