import { Stack } from 'expo-router';

import { colors, gradient } from '@/ui/theme';

export default function LogLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: gradient.top },
        headerTintColor: colors.text,
        // iOS otherwise labels the back button with the previous route's name, e.g. "(tabs)".
        headerBackButtonDisplayMode: 'minimal',
        headerShadowVisible: false,
        animation: 'fade_from_bottom',
        animationDuration: 240,
        contentStyle: { backgroundColor: colors.background },
      }}
    />
  );
}
