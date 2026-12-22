import { Text, View } from 'react-native';

import type { ProgressData } from '@/db/repos/progressRepo';
import type { BestTime } from '@/domain/bestTimes';
import { formatDuration, formatPace, METERS_PER_MILE } from '@/domain/units';
import { Body } from '@/ui/components';
import { formatMonthDay } from '@/ui/format';
import { M3Pressable } from '@/ui/motion';
import { colors, font, radius, space, themedStyles } from '@/ui/theme';

import { previousLabel } from './format';

/** Fastest mile to marathon in the chosen range. `onPress` opens the running screen from the Progress tab. */
export function BestTimes({ data, onPress }: { data: ProgressData; onPress?: () => void }) {
  const { bestTimes, runsWithoutTimes, window } = data;
  const compared = bestTimes.some((b) => b.best && b.previousSec !== null);
  const estimated = bestTimes.some((b) => b.best?.estimated);
  const content = (
    <>
      <Text style={styles.title}>Best running times</Text>
      {bestTimes.map((b) => (
        <Row key={b.distance.id} time={b} />
      ))}
      {compared ? <Body dim>Compared with your best in {previousLabel(window)}.</Body> : null}
      {estimated ? <Body dim>~ is estimated from the whole run's average pace.</Body> : null}
      {runsWithoutTimes > 0 ? (
        <Body dim>
          {runsWithoutTimes} {runsWithoutTimes === 1 ? 'run has' : 'runs have'} no split times. If you use Garmin directly, tap "Re-read everything" once in Settings → Garmin & Health Connect.
        </Body>
      ) : null}
    </>
  );
  return onPress ? (
    <M3Pressable accessibilityRole="button" onPress={onPress} scaleTo={0.98} style={styles.card}>
      {content}
    </M3Pressable>
  ) : (
    <View style={styles.card}>{content}</View>
  );
}

function Row({ time: { distance, best, previousSec } }: { time: BestTime }) {
  const change = best && previousSec !== null ? Math.round(best.sec) - Math.round(previousSec) : null;
  const changeLabel = change === null ? null : change === 0 ? 'Same' : `${formatDuration(Math.abs(change))} ${change < 0 ? 'faster' : 'slower'}`;
  const changeColor = change === null || change === 0 ? colors.onSurfaceVariant : change < 0 ? colors.success : colors.warning;
  return (
    <View style={styles.row} accessible>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{distance.label}</Text>
        <Text style={styles.sub}>{best ? `${formatMonthDay(best.date)} · ${formatPace((best.sec / distance.meters) * METERS_PER_MILE)}` : 'Not run in this range'}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[styles.time, !best && { color: colors.onSurfaceVariant }]}>{best ? `${best.estimated ? '~' : ''}${formatDuration(best.sec)}` : '—'}</Text>
        {changeLabel ? <Text style={[styles.change, { color: changeColor }]}>{changeLabel}</Text> : null}
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: space.lg, gap: space.md, marginBottom: space.md },
  title: { color: colors.onSurface, fontSize: font.body + 1, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  label: { color: colors.onSurface, fontSize: font.body, fontWeight: '700' },
  sub: { color: colors.onSurfaceVariant, fontSize: font.small, marginTop: 1, fontVariant: ['tabular-nums'] },
  time: { color: colors.onSurface, fontSize: font.large, fontWeight: '800', fontVariant: ['tabular-nums'] },
  change: { fontSize: font.small, fontWeight: '600', fontVariant: ['tabular-nums'] },
}));
