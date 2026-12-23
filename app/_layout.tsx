import { DMSans_400Regular, DMSans_600SemiBold, DMSans_700Bold } from '@expo-google-fonts/dm-sans';
import { Fraunces_600SemiBold, Fraunces_700Bold } from '@expo-google-fonts/fraunces';
import { IBMPlexSans_400Regular, IBMPlexSans_600SemiBold, IBMPlexSans_700Bold } from '@expo-google-fonts/ibm-plex-sans';
import { Inter_400Regular, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans';
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { prepareDueReview } from '@/sync/weeklyReview';
import { router, Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Appearance, AppState, Pressable, ScrollView, Text, useColorScheme, View } from 'react-native';

import { db } from '@/db/client';
import migrations from '@/db/migrations/migrations';
import { ensureDefaults } from '@/db/repos/setup';
import { settings } from '@/db/schema';
import { refreshSystemPalette } from '@/ui/systemPalette';
import { onAppForeground, onAppStart } from '@/sync/appStart';
import { publishTodayWidget, watchTodayWidget } from '@/sync/widget';
import { CelebrationHost } from '@/ui/CelebrationHost';
import { SnackbarHost } from '@/ui/Snackbar';
import {
  colors,
  font,
  setTheme,
  space,
  themeKey,
  typeface,
  type ColorScheme,
  type FontPair,
  type ThemeMode,
  type ThemePalette,
} from '@/ui/theme';

// Registers the background sync task at import time, as expo-task-manager requires.
import '@/sync/backgroundTask';

/**
 * Paints the very first frame (the migration spinner, before live queries run) in the stored
 * scheme, palette and font pair so there is no flash on cold start.
 */
refreshSystemPalette();
try {
  const stored = db
    .select({
      themeMode: settings.themeMode,
      themePalette: settings.themePalette,
      fontPair: settings.fontPair,
    })
    .from(settings)
    .where(eq(settings.id, 1))
    .get();
  if (stored) {
    setTheme({
      scheme: stored.themeMode === 'system' ? (Appearance.getColorScheme() === 'light' ? 'light' : 'dark') : stored.themeMode,
      palette: stored.themePalette,
      fontPair: stored.fontPair,
    });
  }
} catch {
  // No settings table or columns yet (first launch or pending migration).
}

const queryClient = new QueryClient();

/**
 * Catches any render error in the app instead of showing a blank release screen.
 * The message stays on screen as a local bug report since nothing is sent off-device.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, padding: space.xl, justifyContent: 'center', gap: space.md }}>
      <Text style={{ color: colors.text, fontSize: font.large, ...typeface('heading') }}>Something broke.</Text>
      <Text style={{ color: colors.textDim, fontSize: font.body, ...typeface('body') }}>
        Your data is safe: it lives in the database on this phone, and nothing here has touched it. Try again, and if it keeps happening the message below is what to report.
      </Text>
      <ScrollView style={{ maxHeight: 220 }}>
        <Text style={{ color: colors.danger, fontSize: font.small, ...typeface('body') }} selectable>
          {error.message}
          {error.stack ? `\n\n${error.stack}` : ''}
        </Text>
      </ScrollView>
      <Pressable onPress={retry} style={{ minHeight: 48, borderRadius: 999, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.accentText, fontSize: font.body, ...typeface('bodyBold') }}>Try again</Text>
      </Pressable>
    </View>
  );
}

/**
 * Resolves the stored theme preferences into live module tokens and returns a remount key so
 * every mounted screen repaints when scheme, palette or font pairing changes.
 */
function usePaintedTheme(
  mode: ThemeMode | null,
  palette: ThemePalette | null,
  pair: FontPair | null,
): string {
  const phone = useColorScheme();
  const [, repaint] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && refreshSystemPalette()) repaint((v) => v + 1);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (mode) Appearance.setColorScheme(mode === 'system' ? 'unspecified' : mode);
  }, [mode]);

  if (!mode) return themeKey();

  const scheme: ColorScheme = mode === 'system' ? (phone === 'light' ? 'light' : 'dark') : mode;
  setTheme({ scheme, palette: palette ?? 'ocean', fontPair: pair ?? 'system' });
  return themeKey();
}

export default function RootLayout() {
  const { success, error } = useMigrations(db, migrations);
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
    Fraunces_600SemiBold,
    Fraunces_700Bold,
    DMSans_400Regular,
    DMSans_600SemiBold,
    DMSans_700Bold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    IBMPlexSans_400Regular,
    IBMPlexSans_600SemiBold,
    IBMPlexSans_700Bold,
  });

  const ready = success && (fontsLoaded || Boolean(fontError));

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style="auto" />
      {error ? (
        <Centered>
          <Text style={{ color: colors.danger, fontSize: font.body }}>Database error: {error.message}</Text>
        </Centered>
      ) : ready ? (
        <App />
      ) : (
        <Loading />
      )}
    </QueryClientProvider>
  );
}

function App() {
  useState(() => ensureDefaults());
  const { data, updatedAt } = useLiveQuery(db.select().from(settings).where(eq(settings.id, 1)));
  const onboarded = data[0]?.onboardingComplete ?? false;
  const activeKey = usePaintedTheme(
    data[0]?.themeMode ?? null,
    data[0]?.themePalette ?? null,
    data[0]?.fontPair ?? null,
  );

  useEffect(() => {
    if (!onboarded) return;
    void onAppStart();
    const stopWatching = watchTodayWidget();
    publishTodayWidget();
    const handle = (response: Notifications.NotificationResponse | null) => {
      if (!response?.notification.request.content.data?.review) return;
      Notifications.clearLastNotificationResponse();
      prepareDueReview();
      router.navigate({ pathname: '/progress/review', params: { scheduled: 'yes' } });
    };
    const listener = Notifications.addNotificationResponseReceivedListener(handle);
    handle(Notifications.getLastNotificationResponse());
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void onAppForeground();
      if (state === 'background') publishTodayWidget();
    });
    return () => { sub.remove(); listener.remove(); stopWatching(); };
  }, [onboarded]);

  useEffect(() => {
    if (!onboarded || !data[0]?.weeklyReviewEnabled) return;
    const tick = () => { if (AppState.currentState === 'active') prepareDueReview(); };
    const timer = setInterval(tick, 30000);
    tick();
    return () => clearInterval(timer);
  }, [onboarded, data[0]?.weeklyReviewEnabled]);

  if (!updatedAt) return <Loading />;

  return (
    <View key={activeKey} style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'slide_from_right',
          animationDuration: 260,
        }}
      >
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
          <Stack.Screen name="edit" />
          <Stack.Screen name="exercises" />
          <Stack.Screen name="workout/[id]" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="plan" options={{ animation: 'fade', animationDuration: 180 }} />
          <Stack.Screen name="today-plan" />
          <Stack.Screen name="run" options={{ animation: 'fade', animationDuration: 180 }} />
          <Stack.Screen name="ride" options={{ animation: 'fade', animationDuration: 180 }} />
          <Stack.Screen name="activity" />
          <Stack.Screen name="log" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="insights" />
          <Stack.Screen name="food" />
          <Stack.Screen name="progress" options={{ animation: 'fade', animationDuration: 180 }} />
        </Stack.Protected>
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
      <SnackbarHost />
      <CelebrationHost />
    </View>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: colors.background }}>{children}</View>;
}

function Loading() {
  return (
    <Centered>
      <ActivityIndicator color={colors.accent} size="large" />
    </Centered>
  );
}
