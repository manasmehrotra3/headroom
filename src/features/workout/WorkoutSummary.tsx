import { useState } from 'react';
import { Text, View } from 'react-native';

import { getExercise } from '@/data/exercises';
import type { SetRow } from '@/db/repos/workoutRepo';
import { totalVolumeKg } from '@/domain/strength/progression';
import { formatDuration } from '@/domain/units';
import { Body, Button, Card, SectionLabel } from '@/ui/components';
import { ConnectedButtonGroup, ScallopBadge, segmentedCorners } from '@/ui/expressive';
import { formatLb } from '@/ui/format';
import { M3Enter, hapticSuccess } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const RPE_OPTIONS = [4, 5, 6, 7, 8, 9, 10].map((n) => ({ id: String(n), label: String(n) }));

/** End-of-session screen in Material 3 Expressive: scalloped hero, segmented lift summary, and RPE selector. */
export function WorkoutSummary({ sets, startedAt, onFinish }: { sets: SetRow[]; startedAt: Date; onFinish: (sessionRpe: number) => void }) {
  const [rpe, setRpe] = useState<number | null>(null);
  const durationSec = (Date.now() - startedAt.getTime()) / 1000;
  const volume = totalVolumeKg(sets);

  const byExercise = new Map<string, SetRow[]>();
  for (const set of sets) byExercise.set(set.exerciseId, [...(byExercise.get(set.exerciseId) ?? []), set]);
  const entries = [...byExercise.entries()];

  return (
    <View>
      <M3Enter index={0}>
        <View style={styles.heroCard}>
          <ScallopBadge
            label={String(sets.length)}
            size={80}
            backgroundColor={colors.primaryContainer}
            textColor={colors.onPrimaryContainer}
          />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.heroTitle}>Session done</Text>
            <Text style={styles.heroSub}>
              {formatDuration(durationSec)} · {sets.length} sets · {formatLb(volume, 0)} volume
            </Text>
          </View>
        </View>
      </M3Enter>

      <M3Enter index={1}>
        <View style={styles.segStack}>
          {entries.map(([exerciseId, exerciseSets], idx) => {
            const exercise = getExercise(exerciseId);
            return (
              <View key={exerciseId} style={[styles.exRow, segmentedCorners(idx === 0, idx === entries.length - 1)]}>
                <Text style={styles.name}>{exercise.name}</Text>
                <Text style={styles.sets}>
                  {exerciseSets
                    .map((s) =>
                      exercise.loadType === 'weight'
                        ? `${formatLb(s.weightKg, 1).replace('.0 lb', ' lb')} × ${s.reps}`
                        : `${s.reps}${exercise.loadType === 'time' ? ' s' : ''}`,
                    )
                    .join('  ·  ')}
                </Text>
              </View>
            );
          })}
        </View>
      </M3Enter>

      <M3Enter index={2}>
        <SectionLabel>How hard was the whole session?</SectionLabel>
        <Card>
          <ConnectedButtonGroup
            options={RPE_OPTIONS}
            value={rpe === null ? null : String(rpe)}
            onChange={(id) => setRpe(Number(id))}
            size="large"
          />
          <Body dim>4 = light, 6 = moderate, 8 = hard, 10 = maximal. This feeds your training load.</Body>
        </Card>
        <View style={{ height: space.sm }} />
        <Button
          label="Save session"
          disabled={rpe === null}
          onPress={() => {
            if (rpe !== null) {
              hapticSuccess();
              onFinish(rpe);
            }
          }}
        />
      </M3Enter>
    </View>
  );
}

const styles = themedStyles(() => ({
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.lg,
    marginBottom: space.md,
  },
  heroTitle: { color: colors.onSurface, fontSize: font.title, ...typeface('display') },
  heroSub: { color: colors.onSurfaceVariant, fontSize: font.small + 1, ...typeface('body'), fontVariant: ['tabular-nums'] },
  segStack: { gap: 3, marginBottom: space.md },
  exRow: { backgroundColor: colors.surface, paddingHorizontal: space.lg, paddingVertical: space.md, gap: 4 },
  name: { color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  sets: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), fontVariant: ['tabular-nums'] },
}));
