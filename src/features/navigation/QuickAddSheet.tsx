/**
 * Material 3 Expressive FAB Menu:
 * Staggered floating pill items (`primaryContainer`) springing upward from the trailing FAB,
 * over a fading dark scrim, with a circular close button anchored to the exact FAB position.
 */
import { router, type Href } from 'expo-router';
import type { ComponentType } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';

import { todayKey } from '@/domain/dates';
import type { LogSlot } from '@/domain/nutrition/types';
import { CameraIcon, FoodIcon, HeartIcon, PlusIcon, RunIcon, ScaleIcon } from '@/ui/icons';
import { M3Pressable } from '@/ui/motion';
import { colors, elevation, font, radius, space, themedStyles, typeface } from '@/ui/theme';

function defaultMealSlot(hour: number): LogSlot {
  if (hour < 11) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 18) return 'snack';
  return 'dinner';
}

interface QuickAction {
  label: string;
  hint: string;
  Icon: ComponentType<{ color: string; size?: number }>;
  tone?: 'primary' | 'tertiary';
  go: () => void;
}

function buildActions(): QuickAction[] {
  const push = (href: Href) => () => router.push(href);
  return [
    {
      label: 'Snap a meal',
      hint: 'Photo estimate with Claude',
      Icon: CameraIcon,
      tone: 'tertiary',
      go: () =>
        router.push({
          pathname: '/food/photo',
          params: { slot: defaultMealSlot(new Date().getHours()), date: todayKey() },
        }),
    },
    { label: 'Morning check-in', hint: 'Energy, soreness, pain', Icon: HeartIcon, go: push('/log/checkin') },
    { label: 'Log food', hint: 'Search, favourites, recents', Icon: FoodIcon, go: push('/food/search') },
    { label: 'Log weight', hint: 'Weigh-in & waist', Icon: ScaleIcon, go: push('/progress/weight') },
    { label: 'Log an activity', hint: 'Tennis, FIT import or manual', Icon: RunIcon, go: push('/log/activity') },
  ];
}

export function QuickAddSheet({
  visible,
  bottomOffset = 20,
  onClose,
}: {
  visible: boolean;
  bottomOffset?: number;
  onClose: () => void;
}) {
  const actions = buildActions();

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Animated.View entering={FadeIn.duration(180)} style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close quick add menu" />
        </Animated.View>

        <View pointerEvents="box-none" style={[styles.anchor, { bottom: bottomOffset }]}>
          <View style={styles.menuStack}>
            {actions.map(({ label, hint, Icon, tone, go }, idx) => {
              const reverseIdx = actions.length - 1 - idx;
              const isTertiary = tone === 'tertiary';
              return (
                <Animated.View
                  key={label}
                  entering={FadeInDown.delay(reverseIdx * 38).springify().damping(16).stiffness(280).mass(0.8)}
                >
                  <M3Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      onClose();
                      go();
                    }}
                    haptic="tap"
                    scaleTo={0.95}
                    style={[styles.menuPill, isTertiary && styles.menuPillTertiary]}
                  >
                    <View style={[styles.iconCircle, isTertiary && styles.iconCircleTertiary]}>
                      <Icon color={isTertiary ? colors.onTertiary : colors.onPrimary} size={19} />
                    </View>
                    <View style={{ flexShrink: 1 }}>
                      <Text style={[styles.label, isTertiary && { color: colors.onTertiaryContainer }]}>{label}</Text>
                      <Text style={[styles.hint, isTertiary && { color: colors.onTertiaryContainer }]}>{hint}</Text>
                    </View>
                  </M3Pressable>
                </Animated.View>
              );
            })}
          </View>

          <Animated.View entering={ZoomIn.springify().damping(16).stiffness(300)} style={styles.closeRow}>
            <M3Pressable
              accessibilityRole="button"
              accessibilityLabel="Close quick add"
              onPress={onClose}
              haptic="medium"
              scaleTo={0.9}
              style={styles.closeFab}
            >
              <View style={{ transform: [{ rotate: '45deg' }] }}>
                <PlusIcon color={colors.onPrimary} size={26} />
              </View>
            </M3Pressable>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  overlay: { flex: 1 },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(6, 10, 14, 0.68)',
  },
  anchor: {
    position: 'absolute',
    right: space.lg,
    left: space.lg,
    alignItems: 'flex-end',
  },
  menuStack: {
    alignItems: 'flex-end',
    gap: 10,
    marginBottom: 14,
  },
  menuPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.primaryContainer,
    paddingLeft: 10,
    paddingRight: 20,
    paddingVertical: 10,
    borderRadius: radius.pill,
    shadowColor: '#000',
    shadowOpacity: elevation.shadowOpacity,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  menuPillTertiary: {
    backgroundColor: colors.tertiaryContainer,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleTertiary: {
    backgroundColor: colors.tertiary,
  },
  label: { color: colors.onPrimaryContainer, fontSize: font.body, ...typeface('bodyBold') },
  hint: { color: colors.onPrimaryContainer, opacity: 0.78, fontSize: font.caption + 1, ...typeface('body'), marginTop: 1 },
  closeRow: { alignItems: 'flex-end' },
  closeFab: {
    width: 62,
    height: 62,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: elevation.shadowOpacity,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
  },
}));
