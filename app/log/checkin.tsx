import { router, Stack } from 'expo-router';

import { CheckinForm } from '@/features/recovery/CheckinForm';

export default function CheckinScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Morning check-in' }} />
      <CheckinForm onSaved={() => router.back()} />
    </>
  );
}
