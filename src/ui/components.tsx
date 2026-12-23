/**
 * Shared Material 3 Expressive building blocks (Material You).
 * Includes native spring press states with corner-radius morphing, haptics, focus-animated
 * M3 Outlined inputs, full-pill buttons, tactile steppers with value pop, shape-morphing
 * filter chips, animated error/warning banners, and M3 1.5.0 segmented list rows.
 */
import { useScrollToTop } from 'expo-router';
import { createContext, useRef, Children, cloneElement, isValidElement, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  FadeIn,
  interpolateColor,
  useAnimatedStyle,
  useAnimatedScrollHandler,
  type SharedValue,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { segmentedCorners } from './expressive';
import { GradientBackdrop } from './GradientBackdrop';
import { CheckIcon } from './icons';
import {
  EXPRESSIVE_SPRING,
  M3_EASING_EMPHASIZED,
  M3_LAYOUT,
  M3Checkmark,
  M3Expand,
  M3PopValue,
  M3Pressable,
} from './motion';
import { colors, font, radius, space, TAP_MIN, themedStyles, typeface } from './theme';

/** Room left under the last card on a tab screen so the Floating Toolbar never covers it. */
export const TAB_BAR_CLEARANCE = 124;

/** The padding a Screen puts around its content. Non-scrolling screens apply it to their list. */
export const SCREEN_PADDING = { padding: space.lg, paddingBottom: space.xxl } as const;

export const HeaderOffset = createContext<SharedValue<number> | null>(null);
const tabOffsets = new Map<string, number>();

export function Screen({
  scrollKey,
  children,
  footer,
  edges = ['top'],
  bottomInset = false,
  scroll = true,
  refreshing,
  onRefresh,
}: {
  children: ReactNode;
  scrollKey?: string;
  /** Pinned to the bottom, within thumb reach (e.g. a Next button). */
  footer?: ReactNode;
  edges?: Edge[];
  /** Tab screens: leave room for the floating toolbar. */
  bottomInset?: boolean;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const ref = useRef<ScrollView>(null);
  useScrollToTop(ref);
  const offset = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    offset.value = Math.max(0, e.contentOffset.y);
  });
  const restore = useRef(scrollKey ? tabOffsets.get(scrollKey) ?? 0 : 0);
  const viewport = useRef(0);
  const content = useRef(0);
  const resume = () => {
    if (restore.current <= 0 || !viewport.current || content.current - viewport.current < restore.current - 2) return;
    ref.current?.scrollTo({ y: restore.current, animated: false });
    restore.current = 0;
  };
  const save = (y: number) => {
    if (scrollKey && !restore.current) tabOffsets.set(scrollKey, Math.max(0, Math.round(y)));
  };
  const ios = Platform.OS === 'ios';
  // An Android tab mounted offscreen can initially report a zero top inset.
  const androidTab = Platform.OS === 'android' && !!scrollKey;
  const liftForKeyboard = ios && Boolean(footer);

  return (
    <View style={styles.screen}>
      <GradientBackdrop />
      <SafeAreaView
        style={[{ flex: 1 }, androidTab && { paddingTop: StatusBar.currentHeight ?? 24 }]}
        edges={androidTab ? { top: 'maximum' } : edges}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={liftForKeyboard ? 'padding' : undefined} enabled={liftForKeyboard}>
          {scroll ? (
            <Animated.ScrollView
              ref={ref}
              onScroll={scrollKey ? onScroll : undefined}
              scrollEventThrottle={16}
              onLayout={(e) => { viewport.current = e.nativeEvent.layout.height; resume(); }}
              onContentSizeChange={(_, h) => { content.current = h; resume(); }}
              onScrollBeginDrag={() => { restore.current = 0; }}
              onScrollEndDrag={(e) => save(e.nativeEvent.contentOffset.y)}
              onMomentumScrollEnd={(e) => save(e.nativeEvent.contentOffset.y)}
              contentContainerStyle={[styles.screenContent, bottomInset && { paddingBottom: TAB_BAR_CLEARANCE }]}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets={ios && !liftForKeyboard}
              showsVerticalScrollIndicator={false}
              refreshControl={
                onRefresh ? (
                  <RefreshControl
                    refreshing={Boolean(refreshing)}
                    onRefresh={onRefresh}
                    tintColor={colors.primary}
                    colors={[colors.primary]}
                    progressBackgroundColor={colors.surfaceHigh}
                  />
                ) : undefined
              }
            >
              <HeaderOffset.Provider value={offset}>{children}</HeaderOffset.Provider>
            </Animated.ScrollView>
          ) : (
            <View style={{ flex: 1 }}>{children}</View>
          )}
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

export function Title({ children, subtitle }: { children: ReactNode; subtitle?: string }) {
  return (
    <Animated.View entering={FadeIn.duration(220)} style={{ marginBottom: space.lg }}>
      <Text style={styles.title}>{children}</Text>
      {subtitle ? <Text style={[styles.dim, { marginTop: 4 }]}>{subtitle}</Text> : null}
    </Animated.View>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

export function Body({ children, dim }: { children: ReactNode; dim?: boolean }) {
  return <Text style={dim ? styles.dim : styles.body}>{children}</Text>;
}

export function Card({
  children,
  style,
  tone = 'default',
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'default' | 'low' | 'high' | 'primary' | 'secondary' | 'tertiary';
}) {
  const toneBg =
    tone === 'low'
      ? colors.surfaceLow
      : tone === 'high'
        ? colors.surfaceHigh
        : tone === 'primary'
          ? colors.primaryContainer
          : tone === 'secondary'
            ? colors.secondaryContainer
            : tone === 'tertiary'
              ? colors.tertiaryContainer
              : colors.surface;
  return <View style={[styles.card, { backgroundColor: toneBg }, style]}>{children}</View>;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'tonal' | 'danger';
  disabled?: boolean;
}) {
  const isPrimary = variant === 'primary';
  const isTonal = variant === 'secondary' || variant === 'tonal';
  const isDanger = variant === 'danger';

  return (
    <M3Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      haptic={isPrimary ? 'medium' : 'tap'}
      scaleTo={0.965}
      morphRadius={{ rest: 28, pressed: 14 }}
      style={[
        styles.button,
        isPrimary && styles.buttonPrimary,
        isTonal && styles.buttonTonal,
        isDanger && styles.buttonDanger,
      ]}
    >
      <Text
        style={[
          styles.buttonLabel,
          isPrimary && { color: colors.onPrimary },
          isTonal && { color: colors.onSecondaryContainer },
          isDanger && { color: colors.onErrorContainer },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </M3Pressable>
  );
}

/**
 * M3 Expressive 1.5.0 Segmented List group for RowLink items.
 * Automatically applies 24px outer top/bottom corners and 6px inner corners with 3px gaps,
 * and smoothly reflows when rows are filtered or updated.
 */
export function RowGroup({ children }: { children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  const valid = Children.toArray(children).filter(
    (child): child is ReactElement<{ first?: boolean; last?: boolean; grouped?: boolean }> => isValidElement(child),
  );
  return (
    <Animated.View layout={reducedMotion ? undefined : M3_LAYOUT} style={styles.rowGroup}>
      {valid.map((child, idx) =>
        cloneElement(child, {
          grouped: true,
          first: idx === 0,
          last: idx === valid.length - 1,
        }),
      )}
    </Animated.View>
  );
}

/** A tappable M3 Expressive segmented list row (e.g. Settings entry). */
export function RowLink({
  label,
  value,
  icon,
  onPress,
  first = true,
  last = true,
  grouped = false,
}: {
  label: string;
  value?: string;
  icon?: ReactNode;
  onPress: () => void;
  first?: boolean;
  last?: boolean;
  grouped?: boolean;
}) {
  return (
    <M3Pressable
      accessibilityRole="button"
      onPress={onPress}
      haptic="tap"
      scaleTo={0.98}
      style={[
        styles.row,
        segmentedCorners(first, last),
        !grouped && { marginBottom: 6 },
      ]}
    >
      {icon ? <View style={styles.rowIconWell}>{icon}</View> : null}
      <Text style={[styles.body, styles.rowLabel]} numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.rowRight}>
        {value ? (
          <View style={styles.rowValueChip}>
            <Text style={styles.rowValueText} numberOfLines={1}>
              {value}
            </Text>
          </View>
        ) : null}
        <Text style={styles.rowChevron}>›</Text>
      </View>
    </M3Pressable>
  );
}

function AnimatedChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(selected ? 1 : 0);
  const corner = useSharedValue(selected ? 22 : 12);

  const offBg = colors.surfaceHigh;
  const onBg = colors.primary;

  useEffect(() => {
    progress.value = withTiming(selected ? 1 : 0, { duration: 180, easing: M3_EASING_EMPHASIZED });
    corner.value = reducedMotion ? (selected ? 22 : 12) : withSpring(selected ? 22 : 12, EXPRESSIVE_SPRING);
  }, [selected, reducedMotion, progress, corner]);

  const chipStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [offBg, onBg]),
    borderRadius: corner.value,
  }));

  return (
    <M3Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      haptic="select"
      scaleTo={0.93}
    >
      <Animated.View layout={reducedMotion ? undefined : M3_LAYOUT} style={[styles.chip, chipStyle]}>
        <M3Checkmark visible={selected}>
          <CheckIcon color={colors.onPrimary} size={15} />
        </M3Checkmark>
        <Text style={[styles.chipLabel, selected && { color: colors.onPrimary, ...typeface('bodyBold') }]}>{label}</Text>
      </Animated.View>
    </M3Pressable>
  );
}

/** M3 Expressive toggle filter chips with shape-morphing corners, color interpolation, and animated checkmark. */
export function Chips<T extends string>({
  options,
  selected,
  onToggle,
}: {
  options: readonly { id: T; label: string }[];
  selected: readonly T[];
  onToggle: (id: T) => void;
}) {
  const reducedMotion = useReducedMotion();
  return (
    <Animated.View layout={reducedMotion ? undefined : M3_LAYOUT} style={styles.chips}>
      {options.map((option) => (
        <AnimatedChip
          key={option.id}
          label={option.label}
          selected={selected.includes(option.id)}
          onPress={() => onToggle(option.id)}
        />
      ))}
    </Animated.View>
  );
}

export function Field({
  label,
  hint,
  value,
  onChangeText,
  keyboardType,
  placeholder,
  multiline,
  secret,
}: {
  label: string;
  hint?: string;
  value: string;
  onChangeText: (text: string) => void;
  keyboardType?: KeyboardTypeOptions;
  placeholder?: string;
  multiline?: boolean;
  secret?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const focusProgress = useSharedValue(0);

  const restBorder = colors.outlineVariant;
  const activeBorder = colors.primary;
  const restBg = colors.surfaceLow;
  const activeBg = colors.surface;
  const restLabel = colors.onSurfaceVariant;
  const activeLabel = colors.primary;

  useEffect(() => {
    focusProgress.value = withTiming(focused ? 1 : 0, { duration: 180, easing: M3_EASING_EMPHASIZED });
  }, [focused, focusProgress]);

  const inputBoxStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(focusProgress.value, [0, 1], [restBorder, activeBorder]),
    backgroundColor: interpolateColor(focusProgress.value, [0, 1], [restBg, activeBg]),
  }));

  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(focusProgress.value, [0, 1], [restLabel, activeLabel]),
  }));

  return (
    <View style={{ marginBottom: space.md }}>
      <Animated.Text style={[styles.fieldLabel, labelStyle]}>{label}</Animated.Text>
      <Animated.View style={[styles.inputWrap, inputBoxStyle, multiline && { minHeight: 96 }]}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType}
          placeholder={placeholder}
          placeholderTextColor={colors.outline}
          multiline={multiline}
          secureTextEntry={secret}
          autoCapitalize={secret ? 'none' : undefined}
          autoCorrect={secret ? false : undefined}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[
            styles.input,
            multiline && { minHeight: 92, textAlignVertical: 'top', paddingVertical: space.md },
          ]}
        />
      </Animated.View>
      {hint ? <Text style={[styles.dim, { marginTop: space.xs, fontSize: font.small }]}>{hint}</Text> : null}
    </View>
  );
}

/** Big M3 Expressive pill stepper with tactile circular -/+ controls and spring value pop. */
export function Stepper({
  label,
  value,
  format,
  onChange,
  step,
  min,
  max,
}: {
  label: string;
  value: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
  step: number;
  min: number;
  max: number;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.stepper}>
        <M3Pressable
          accessibilityLabel={`Decrease ${label}`}
          onPress={() => onChange(clamp(value - step))}
          haptic="select"
          scaleTo={0.86}
          morphRadius={{ rest: 27, pressed: 16 }}
          style={styles.stepperButton}
        >
          <Text style={styles.stepperSign}>−</Text>
        </M3Pressable>
        <M3PopValue triggerKey={value} peakScale={1.07} style={{ flex: 1 }}>
          <Text style={styles.stepperValue}>{format(value)}</Text>
        </M3PopValue>
        <M3Pressable
          accessibilityLabel={`Increase ${label}`}
          onPress={() => onChange(clamp(value + step))}
          haptic="select"
          scaleTo={0.86}
          morphRadius={{ rest: 27, pressed: 16 }}
          style={styles.stepperButton}
        >
          <Text style={styles.stepperSign}>+</Text>
        </M3Pressable>
      </View>
    </View>
  );
}

export function ErrorList({ errors }: { errors: string[] }) {
  const reducedMotion = useReducedMotion();
  const shakeX = useSharedValue(0);
  const sig = errors.join('|');

  useEffect(() => {
    if (errors.length === 0 || reducedMotion) return;
    shakeX.value = withSequence(
      withTiming(-6, { duration: 45 }),
      withTiming(6, { duration: 45 }),
      withTiming(-4, { duration: 40 }),
      withTiming(3, { duration: 40 }),
      withTiming(0, { duration: 40 }),
    );
  }, [sig, errors.length, reducedMotion, shakeX]);

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  if (errors.length === 0) return null;
  return (
    <M3Expand>
      <Animated.View style={[styles.errorBox, shakeStyle]}>
        {errors.map((error) => (
          <Text key={error} style={{ color: colors.onErrorContainer, fontSize: font.body, ...typeface('bodyMedium') }}>
            {error}
          </Text>
        ))}
      </Animated.View>
    </M3Expand>
  );
}

export function WarningList({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return null;
  return (
    <M3Expand>
      <View style={styles.warningBox}>
        {warnings.map((warning) => (
          <Text key={warning} style={{ color: colors.onWarningContainer, fontSize: font.body }}>
            ⚠ {warning}
          </Text>
        ))}
      </View>
    </M3Expand>
  );
}

export const styles = themedStyles(() => ({
  screen: { flex: 1, backgroundColor: colors.background },
  screenContent: SCREEN_PADDING,
  footer: {
    padding: space.lg,
    gap: space.sm,
    backgroundColor: colors.surfaceLow,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  title: { color: colors.onSurface, fontSize: font.title + 2, ...typeface('display'), letterSpacing: -0.3 },
  sectionLabel: {
    color: colors.primary,
    fontSize: font.caption + 1,
    ...typeface('label'),
    textTransform: 'uppercase',
    letterSpacing: 0.9,
    marginTop: space.lg,
    marginBottom: space.sm,
    paddingHorizontal: space.xs,
  },
  body: { color: colors.onSurface, fontSize: font.body, ...typeface('body'), lineHeight: 22 },
  dim: { color: colors.onSurfaceVariant, fontSize: font.body, ...typeface('body'), lineHeight: 22 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.lg,
    marginBottom: space.md,
    gap: space.sm,
  },
  button: {
    minHeight: TAP_MIN - 2,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
  },
  buttonPrimary: { backgroundColor: colors.primary },
  buttonTonal: { backgroundColor: colors.secondaryContainer },
  buttonDanger: { backgroundColor: colors.errorContainer },
  buttonLabel: { color: colors.onSurface, fontSize: font.body + 1, ...typeface('bodyBold') },
  rowGroup: { gap: 3, marginBottom: space.sm },
  row: {
    minHeight: TAP_MIN + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
  },
  rowIconWell: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceHighest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: { flex: 1, ...typeface('bodyMedium') },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 },
  rowValueChip: {
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    maxWidth: 160,
  },
  rowValueText: { color: colors.onSecondaryContainer, fontSize: font.small - 1, ...typeface('bodyMedium') },
  rowChevron: { color: colors.onSurfaceVariant, fontSize: 18, ...typeface('bodyMedium') },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: 44,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    justifyContent: 'center',
  },
  chipLabel: { color: colors.onSurface, fontSize: font.body, ...typeface('bodyMedium') },
  fieldLabel: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('bodyMedium'), marginBottom: 6, paddingHorizontal: 2 },
  inputWrap: {
    minHeight: TAP_MIN,
    borderRadius: radius.md,
    borderWidth: 1.5,
    justifyContent: 'center',
  },
  input: {
    minHeight: TAP_MIN - 4,
    color: colors.onSurface,
    fontSize: font.large,
    ...typeface('bodyMedium'),
    paddingHorizontal: space.lg,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceHigh,
    borderRadius: radius.pill,
    padding: 6,
  },
  stepperButton: {
    width: 54,
    height: 54,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceHighest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperSign: { color: colors.onSurface, fontSize: 26, ...typeface('bodyMedium'), lineHeight: 28 },
  stepperValue: {
    textAlign: 'center',
    color: colors.onSurface,
    fontSize: font.title,
    ...typeface('metric'),
    fontVariant: ['tabular-nums'],
  },
  errorBox: {
    backgroundColor: colors.errorContainer,
    borderRadius: radius.lg,
    padding: space.md,
    marginBottom: space.md,
    gap: space.xs,
  },
  warningBox: {
    backgroundColor: colors.warningContainer,
    borderRadius: radius.lg,
    padding: space.md,
    marginBottom: space.md,
    gap: space.xs,
  },
}));
