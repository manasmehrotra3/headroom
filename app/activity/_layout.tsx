import { Stack } from 'expo-router';

import { colors, gradient } from '@/ui/theme';

export default function ActivityLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: gradient.top },
        headerTintColor: colors.text,
        headerBackButtonDisplayMode: 'minimal',
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    />
  );
}
