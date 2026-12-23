/**
 * Material 3 Expressive Floating Snackbar with optional Undo action.
 * Mount `<SnackbarHost />` once near the root; call `showSnackbar(...)` from anywhere.
 */
import { useSegments } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { useCelebrationStore } from '@/stores/celebrations';
import { M3Pressable, hapticSuccess, hapticTap } from './motion';
import { colors, elevation, font, radius, space, themedStyles, typeface } from './theme';

export type SnackbarTone = 'default' | 'accent' | 'warning';

export interface SnackbarRequest {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: SnackbarTone;
  durationMs?: number;
}

interface SnackbarEntry extends SnackbarRequest {
  id: number;
}

interface SnackbarState {
  current: SnackbarEntry | null;
  show: (req: SnackbarRequest) => void;
  dismiss: (id?: number) => void;
}

let nextId = 1;

export const useSnackbarStore = create<SnackbarState>((set) => ({
  current: null,
  show: (req) => set({ current: { ...req, id: nextId++ } }),
  dismiss: (id) =>
    set((state) => {
      if (!state.current) return state;
      if (id !== undefined && state.current.id !== id) return state;
      return { current: null };
    }),
}));

export function showSnackbar(req: SnackbarRequest): void {
  useSnackbarStore.getState().show(req);
}

export function dismissSnackbar(): void {
  useSnackbarStore.getState().dismiss();
}

export function SnackbarHost() {
  const current = useSnackbarStore((s) => s.current);
  const dismiss = useSnackbarStore((s) => s.dismiss);
  const celebrationActive = useCelebrationStore((s) => s.micro !== null || s.sheet !== null);
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const reducedMotion = useReducedMotion();

  const onTabs = segments[0] === '(tabs)';
  const tabBarBottom = Math.max(insets.bottom, space.md) + space.xs;
  const bottomOffset = onTabs ? tabBarBottom + 76 : Math.max(insets.bottom, space.md) + space.sm;

  useEffect(() => {
    if (!current) return;
    const ms = current.durationMs ?? (current.actionLabel ? 4800 : 3200);
    const timer = setTimeout(() => dismiss(current.id), ms);
    return () => clearTimeout(timer);
  }, [current, dismiss]);

  if (!current || (celebrationActive && !current.actionLabel)) return null;

  const tone = current.tone ?? 'default';
  const bg =
    tone === 'accent'
      ? colors.primaryContainer
      : tone === 'warning'
        ? colors.warningContainer
        : colors.surfaceHighest;
  const fg =
    tone === 'accent'
      ? colors.onPrimaryContainer
      : tone === 'warning'
        ? colors.onWarningContainer
        : colors.onSurface;
  const actionBg =
    tone === 'warning' ? colors.warning : colors.primary;
  const actionFg =
    tone === 'warning' ? colors.onWarningContainer : colors.onPrimary;

  const entering = reducedMotion
    ? FadeInDown.duration(120)
    : FadeInDown.springify().damping(18).stiffness(280).mass(0.85);
  const exiting = FadeOutDown.duration(150);

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.host, { paddingBottom: bottomOffset }]}>
      <Animated.View
        key={current.id}
        entering={entering}
        exiting={exiting}
        accessibilityLiveRegion="polite"
        style={[styles.bar, { backgroundColor: bg }]}
      >
        <M3Pressable
          onPress={() => {
            hapticTap();
            dismiss(current.id);
          }}
          haptic="none"
          scaleTo={0.99}
          style={styles.messageHit}
        >
          <Text style={[styles.message, { color: fg }]} numberOfLines={2}>
            {current.message}
          </Text>
        </M3Pressable>

        {current.actionLabel && current.onAction ? (
          <M3Pressable
            accessibilityRole="button"
            accessibilityLabel={current.actionLabel}
            onPress={() => {
              const fn = current.onAction;
              dismiss(current.id);
              hapticSuccess();
              fn?.();
            }}
            haptic="none"
            scaleTo={0.93}
            style={[styles.actionPill, { backgroundColor: actionBg }]}
          >
            <Text style={[styles.actionText, { color: actionFg }]}>{current.actionLabel}</Text>
          </M3Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = themedStyles(() => ({
  host: {
    justifyContent: 'flex-end',
    paddingHorizontal: space.lg,
    zIndex: 100,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.lg,
    paddingLeft: space.lg,
    paddingRight: space.sm + 2,
    paddingVertical: space.sm + 2,
    minHeight: 54,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: elevation.shadowOpacity,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  messageHit: {
    flex: 1,
    paddingVertical: 4,
  },
  message: {
    fontSize: font.small + 1,
    ...typeface('bodyMedium'),
    lineHeight: 19,
  },
  actionPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  actionText: {
    fontSize: font.small,
    ...typeface('bodyBold'),
  },
}));
