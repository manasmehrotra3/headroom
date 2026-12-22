import { Stack } from 'expo-router';
import { Text, View } from 'react-native';

import { todayKey } from '@/domain/dates';
import type { NextMark } from '@/domain/milestones';
import { MILESTONE_ICONS, MilestoneRow } from '@/features/progress/MilestoneRow';
import { useMilestones } from '@/features/progress/useProgress';
import { ListGroup } from '@/ui/cards';
import { Body, Card, Screen, SectionLabel } from '@/ui/components';
import { AnimatedLinearBar } from '@/ui/expressive';
import { colors, font, space, themedStyles } from '@/ui/theme';

/** Every record and mark reached, and the ones coming up. */
export default function MilestonesScreen() {
  const today = todayKey();
  const { reached, next } = useMilestones(today);

  return (
    <>
      <Stack.Screen options={{ title: 'Milestones' }} />
      <Screen edges={['bottom']}>
        {next.length > 0 ? (
          <>
            <SectionLabel>Next up</SectionLabel>
            <Card style={{ gap: space.lg }}>
              {next.map((mark) => (
                <NextUp key={mark.id} mark={mark} />
              ))}
            </Card>
          </>
        ) : null}

        <SectionLabel>Reached</SectionLabel>
        {reached.length > 0 ? (
          <ListGroup>
            {reached.map((m) => (
              <MilestoneRow key={m.id} milestone={m} today={today} />
            ))}
          </ListGroup>
        ) : (
          <Card>
            <Body dim>Your records show up here after a few sessions.</Body>
          </Card>
        )}
        <Body dim>Counted from everything recorded in the app. Pace and speed are averages for the whole session.</Body>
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
  title: { flex: 1, color: colors.onSurface, fontSize: font.body, fontWeight: '700' },
  remaining: { color: colors.onSurfaceVariant, fontSize: font.small, fontVariant: ['tabular-nums'] },
}));
