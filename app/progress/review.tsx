import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { todayKey } from '@/domain/dates';
import { WeeklyReview } from '@/features/progress/WeeklyReview';
import { getSyncValue } from '@/sync/syncService';
import { prepareDueReview, SNAPSHOT } from '@/sync/weeklyReview';
import { Screen, Title } from '@/ui/components';
import { formatShortDate } from '@/ui/format';
import { M3Enter } from '@/ui/motion';

export default function ReviewScreen() {
  const params = useLocalSearchParams<{ scheduled?: string }>();
  const [end] = useState<string>(() => {
    prepareDueReview();
    const saved = getSyncValue(SNAPSHOT);
    return params.scheduled && saved ? JSON.parse(saved).end : todayKey();
  });
  return (
    <>
      <Stack.Screen options={{ title: 'Weekly review' }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <Title subtitle={'Seven days ending ' + formatShortDate(end)}>Your training week</Title>
          <WeeklyReview today={end} />
        </M3Enter>
      </Screen>
    </>
  );
}
