import { useState } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';

import { RACE_DISTANCES } from '@/domain/bestTimes';
import { todayKey } from '@/domain/dates';
import { isFastestRun, type NextMark } from '@/domain/milestones';
import { MILESTONE_ICONS, MilestoneRow } from '@/features/progress/MilestoneRow';
import { useMilestones } from '@/features/progress/useProgress';
import { ListGroup, SegmentedControl } from '@/ui/cards';
import { Body, Card, Screen, SectionLabel } from '@/ui/components';
import { AnimatedLinearBar } from '@/ui/expressive';
import { M3Enter } from '@/ui/motion';
import { colors, font, space, themedStyles, typeface } from '@/ui/theme';

/** Every record and mark reached, and the ones coming up. */
export default function MilestonesScreen() {
  const today = todayKey();
  const params = useLocalSearchParams<{ range?: string }>();
  const [range, setRange] = useState<'all' | 'YTD'>(params.range === 'YTD' ? 'YTD' : 'all');
  const { reached, next } = useMilestones(today, range === 'YTD');
  const others = reached.filter((m) => !isFastestRun(m));
  const fastest = RACE_DISTANCES.flatMap((d) => reached.filter((m) => m.id === `best-${d.id}`));

  return (
    <>
      <Stack.Screen options={{ title: 'Milestones' }} />
      <Screen edges={['bottom']}>
        <SegmentedControl options={[{ id: 'all', label: 'All time' }, { id: 'YTD', label: 'YTD' }]} value={range} onChange={setRange} />
        {next.length > 0 ? (
          <M3Enter index={0}>
            <SectionLabel>Next up</SectionLabel>
            <Card style={{ gap: space.lg }}>
              {next.map((mark) => (
                <NextUp key={mark.id} mark={mark} />
              ))}
            </Card>
          </M3Enter>
        ) : null}

        {fastest.length > 0 ? (
          <M3Enter index={1}>
            <SectionLabel>Fastest runs</SectionLabel>
            <ListGroup>
              {fastest.map((m) => (
                <MilestoneRow key={m.id} milestone={m} today={today} />
              ))}
            </ListGroup>
          </M3Enter>
        ) : null}

        <M3Enter index={2}>
          <SectionLabel>Reached</SectionLabel>
          {others.length > 0 ? (
            <ListGroup>
              {others.map((m) => (
                <MilestoneRow key={m.id} milestone={m} today={today} />
              ))}
            </ListGroup>
          ) : (
            <Card>
              <Body dim>Your records show up here after a few sessions.</Body>
            </Card>
          )}
          <Body dim>{range === 'YTD' ? 'Counted from January 1.' : 'Counted from everything recorded in the app.'} Fastest runs are the quickest stretch inside any run. ~ means the watch sent no time for it, so it comes from that run's average pace.</Body>
        </M3Enter>
      </Screen>
    </>
  );
}

function NextUp({ mark }: { mark: NextMark }) {
  const Icon = MILESTONE_ICONS[mark.kind];
  return (
    <View accessible accessibilityLabel={`${mark.title}, ${mark.remaining}`} style={{ gap: space.sm }}>
      <View style={styles.header}>
        <Icon color={colors.onSurfaceVariant} size={18} />
        <Text style={styles.title} numberOfLines={1}>
          {mark.title}
        </Text>
        <Text style={styles.remaining}>{mark.remaining}</Text>
      </View>
      <AnimatedLinearBar progress={mark.progress} height={8} />
    </View>
  );
}

const styles = themedStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { flex: 1, color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  remaining: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), fontVariant: ['tabular-nums'] },
}));
