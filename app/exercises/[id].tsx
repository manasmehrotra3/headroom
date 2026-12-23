import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { getExercise } from '@/data/exercises';
import { exerciseHistory } from '@/db/repos/workoutRepo';
import { ExerciseInfo } from '@/features/workout/ExerciseInfo';
import { Body, RowGroup, RowLink, Screen, SectionLabel } from '@/ui/components';
import { formatLb, formatShortDate } from '@/ui/format';
import { M3Enter } from '@/ui/motion';
import { colors, font, space } from '@/ui/theme';

export default function ExerciseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const exercise = getExercise(id);
  const [history] = useState(() => exerciseHistory(id, null, 6));

  return (
    <>
      <Stack.Screen options={{ title: exercise.name }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <ExerciseInfo exercise={exercise} />
        </M3Enter>

        <M3Enter index={1}>
          <SectionLabel>Defaults</SectionLabel>
          <Body dim>
            {exercise.reps[0]}–{exercise.reps[1]} {exercise.loadType === 'time' ? 'seconds' : 'reps'} · rest {exercise.restSec} s ·{' '}
            {exercise.incrementLb > 0 ? `+${exercise.incrementLb} lb steps` : 'bodyweight'} · {exercise.tier}
          </Body>
        </M3Enter>

        {exercise.alternatives.length > 0 ? (
          <M3Enter index={2}>
            <SectionLabel>Alternatives</SectionLabel>
            <RowGroup>
              {exercise.alternatives.map((altId) => (
                <RowLink key={altId} label={getExercise(altId).name} onPress={() => router.push(`/exercises/${altId}`)} />
              ))}
            </RowGroup>
          </M3Enter>
        ) : null}

        <M3Enter index={3}>
          <SectionLabel>Your history</SectionLabel>
          {history.length === 0 ? <Body dim>No sets logged yet.</Body> : null}
          {history.map((h) => (
            <View key={h.workoutId} style={{ marginBottom: space.sm }}>
              <Text style={{ color: colors.text, fontSize: font.body }}>{formatShortDate(h.date)}</Text>
              <Text style={{ color: colors.textDim, fontSize: font.small }}>
                {h.sets.map((s) => (exercise.loadType === 'weight' ? `${formatLb(s.weightKg, 1).replace('.0 lb', ' lb')} × ${s.reps} @${s.rpe}` : `${s.reps} @${s.rpe}`)).join('  ·  ')}
              </Text>
            </View>
          ))}
        </M3Enter>
      </Screen>
    </>
  );
}
