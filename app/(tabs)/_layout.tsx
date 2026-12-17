import { Tabs } from 'expo-router';

import { FloatingTabBar } from '@/features/navigation/FloatingTabBar';
import { TabScene } from '@/features/navigation/TabScene';
import { colors } from '@/ui/theme';

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      // The switch animation lives in TabScene (Reanimated), not the navigator's native-driver
      // interpolator: see TabScene for the blank-tab bug that one caused on a cold start.
      screenLayout={({ children }) => <TabScene>{children}</TabScene>}
      screenOptions={{
        headerShown: false,
        lazy: false,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="train" options={{ title: 'Train' }} />
      <Tabs.Screen name="food" options={{ title: 'Food' }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress' }} />
      {/* Not a visible tab: opened from the gear in each screen's header. */}
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
