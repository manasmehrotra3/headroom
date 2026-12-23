import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { raceDashboard } from '@/domain/plan/dashboard';
import type { RaceContext } from '@/domain/plan/race';
import { getSyncValue, setSyncValue } from '@/sync/syncService';
import { Chip } from '@/ui/cards';
import { Body, Button, Card, Chips, SectionLabel } from '@/ui/components';
import { segmentedCorners } from '@/ui/expressive';
import { formatShortDate } from '@/ui/format';
import { M3Enter, M3Expand, hapticSuccess } from '@/ui/motion';
import { colors, font, space, themedStyles, typeface } from '@/ui/theme';

export function RaceDashboard({ context, today, samples, predicted }: {
  context: RaceContext; today: string; samples: Parameters<typeof raceDashboard>[2]; predicted: number | null;
}) {
  const key = 'raceFuel:' + context.race.id;
  const [fuelDate, setFuel] = useState(() => getSyncValue(key) ?? '');
  const [editing, setEditing] = useState(false);
  const { rows, focus, runDates } = raceDashboard(context, today, samples, predicted, fuelDate);
  return (
    <M3Enter index={1} layout>
      <SectionLabel>Race readiness</SectionLabel>
      <Card tone="primary">
        <Text style={styles.focus}>This week’s focus</Text>
        <Text style={styles.focusText}>{focus}</Text>
        <Button variant="secondary" label="Review training plan" onPress={() => router.navigate('/train')} />
      </Card>
      <View style={{ gap: 3, marginBottom: space.md }}>
        {rows.map((row, index) => (
          <View key={row.name} style={[styles.tile, segmentedCorners(index === 0, index === rows.length - 1)]}>
            <View style={styles.heading}>
              <Text style={styles.label}>{row.name}</Text>
              <Chip label={row.state} tone={row.state === 'On track' ? 'accent' : row.state === 'Building' ? 'warning' : row.state === 'Recorded' ? 'tertiary' : 'neutral'} />
            </View>
            <Body dim>{row.detail}</Body>
            {row.name === 'Fueling practice' && runDates.length > 0 ? (
              <>
                <Button variant="secondary" label={editing ? 'Close' : 'Choose practice run'} onPress={() => setEditing(!editing)} />
                {editing ? <M3Expand>
                  <Chips options={runDates.map((id) => ({ id, label: formatShortDate(id) }))} selected={[fuelDate]}
                    onToggle={(date) => {
                      const next = date === fuelDate ? '' : date;
                      setSyncValue(key, next);
                      setFuel(next);
                      setEditing(false);
                      hapticSuccess();
                    }} />
                  <Body dim>Tap the selected date to clear it.</Body>
                </M3Expand> : null}
              </>
            ) : null}
          </View>
        ))}
      </View>
      <Body dim>These indicators describe your recent training. They cannot determine whether it is safe to race.</Body>
    </M3Enter>
  );
}

const styles = themedStyles(() => ({
  focus: { color: colors.onPrimaryContainer, fontSize: font.large, ...typeface('heading') },
  focusText: { color: colors.onPrimaryContainer, fontSize: font.body, lineHeight: 22, ...typeface('body') },
  tile: { backgroundColor: colors.surface, padding: space.md, gap: space.sm },
  heading: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  label: { flex: 1, fontSize: font.body, color: colors.onSurface, ...typeface('heading') },
}));
