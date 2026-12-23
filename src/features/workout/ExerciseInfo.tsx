import { useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import youtube from '@/data/youtube.json';
import type { Exercise } from '@/domain/strength/types';
import { EXPRESSIVE_SPRING, M3_LAYOUT, M3Expand, M3Pressable } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

import { ExerciseFrames } from './ExerciseFrames';

const YOUTUBE: Record<string, string> = youtube;

/** Frames, station, setup, cues and mistakes. `compact` collapses the text behind a tonal toggle. */
export function ExerciseInfo({ exercise, compact = false }: { exercise: Exercise; compact?: boolean }) {
  const [open, setOpen] = useState(!compact);
  const videoId = YOUTUBE[exercise.id];
  const chevronRot = useSharedValue(open ? 180 : 0);

  useEffect(() => {
    chevronRot.value = withSpring(open ? 180 : 0, EXPRESSIVE_SPRING);
  }, [open, chevronRot]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${chevronRot.value}deg` }],
  }));

  return (
    <Animated.View layout={M3_LAYOUT}>
      <ExerciseFrames image={exercise.image} height={compact ? 200 : 260} />
      <Text style={styles.station}>{exercise.station}</Text>

      {compact ? (
        <M3Pressable onPress={() => setOpen((o) => !o)} haptic="tap" scaleTo={0.97} style={styles.toggle}>
          <Text style={styles.toggleText}>{open ? 'Hide setup & cues' : 'Setup & cues'}</Text>
          <Animated.Text style={[styles.toggleText, chevronStyle]}>▾</Animated.Text>
        </M3Pressable>
      ) : null}

      {open ? (
        <M3Expand style={styles.details}>
          <Text style={styles.label}>SETUP</Text>
          <Text style={styles.body}>{exercise.setup}</Text>
          <Text style={styles.label}>CUES</Text>
          {exercise.cues.map((cue) => (
            <Text key={cue} style={styles.body}>
              • {cue}
            </Text>
          ))}
          <Text style={styles.label}>COMMON MISTAKES</Text>
          {exercise.mistakes.map((m) => (
            <Text key={m} style={[styles.body, { color: colors.warning }]}>
              ✕ {m}
            </Text>
          ))}
          <Text style={styles.label}>MUSCLES</Text>
          <Text style={styles.body}>{exercise.muscles.join(', ')}</Text>
        </M3Expand>
      ) : null}

      {videoId ? (
        <M3Pressable
          onPress={() => void Linking.openURL(`https://www.youtube.com/watch?v=${videoId}`)}
          haptic="tap"
          scaleTo={0.96}
          style={styles.video}
        >
          <Text style={styles.videoText}>▶ Watch on YouTube</Text>
        </M3Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = themedStyles(() => ({
  station: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('bodyMedium'), marginTop: space.sm },
  toggle: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceHigh,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    marginTop: space.sm,
  },
  toggleText: { color: colors.primary, fontSize: font.small + 1, ...typeface('bodyBold') },
  details: {
    marginTop: space.sm,
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.lg,
    padding: space.md,
  },
  label: { color: colors.primary, fontSize: font.caption + 1, ...typeface('label'), letterSpacing: 0.9, marginTop: space.sm, marginBottom: 4 },
  body: { color: colors.onSurface, fontSize: font.body, ...typeface('body'), lineHeight: 22 },
  video: {
    marginTop: space.md,
    alignSelf: 'flex-start',
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.tertiaryContainer,
  },
  videoText: { color: colors.onTertiaryContainer, fontSize: font.small + 1, ...typeface('bodyBold') },
}));
