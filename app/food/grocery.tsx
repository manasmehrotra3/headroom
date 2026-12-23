import { eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Share, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { db } from '@/db/client';
import { clearGroceryChecks, ensureMealPlan, groceryFor, setGroceryCheck } from '@/db/repos/nutritionRepo';
import { groceryChecks, mealPlanItems } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import { startOfWeek, todayKey } from '@/domain/dates';
import { formatGroceryQty, formatGroceryShareText, groupGroceryByAisle } from '@/domain/nutrition/grocery';
import { Body, Button, Card, Screen, Title } from '@/ui/components';
import { segmentedCorners, WavyLinearProgress } from '@/ui/expressive';
import { formatShortDate } from '@/ui/format';
import { CheckIcon } from '@/ui/icons';
import { M3_LAYOUT, M3Checkmark, M3Enter, M3PopValue, M3Pressable, hapticSuccess } from '@/ui/motion';
import { colors, font, radius, space, TAP_MIN, themedStyles, typeface } from '@/ui/theme';

/** Everything the week's meal plan needs, grouped by store aisle with persisted checkmarks. */
export default function GroceryScreen() {
  const params = useLocalSearchParams<{ weekStart?: string }>();
  const weekStart = params.weekStart ?? startOfWeek(todayKey());
  useState(() => ensureMealPlan(weekStart));

  const { updatedAt: planAt } = useLiveQuery(
    db.select({ id: mealPlanItems.id }).from(mealPlanItems).where(eq(mealPlanItems.weekStart, weekStart)),
    [weekStart],
  );
  const { data: checkRows } = useLiveQuery(
    db.select().from(groceryChecks).where(eq(groceryChecks.weekStart, weekStart)),
    [weekStart],
  );

  const list = useDbValue(() => groceryFor(weekStart), [weekStart, planAt]);
  const checkedSet = useMemo(() => new Set(checkRows.filter((r) => r.checked).map((r) => r.itemKey)), [checkRows]);
  const groups = useMemo(() => groupGroceryByAisle(list, checkedSet), [list, checkedSet]);

  const totalItems = list.length;
  const checkedItems = useMemo(() => groups.reduce((sum, g) => sum + g.checkedCount, 0), [groups]);
  const progress = totalItems > 0 ? checkedItems / totalItems : 0;
  const weekLabel = formatShortDate(weekStart).replace(/^\w+, /, '');

  const onToggle = (itemKey: string, currentlyChecked: boolean) => {
    setGroceryCheck(weekStart, itemKey, !currentlyChecked);
    if (!currentlyChecked && checkedItems + 1 === totalItems) hapticSuccess();
  };

  const onShare = async () => {
    const message = formatGroceryShareText(`Week of ${weekLabel}`, groups);
    await Share.share({ message });
  };

  const onClear = () => {
    if (checkedItems === 0) return;
    Alert.alert('Clear ticked items?', 'All checkmarks for this week will be reset.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => clearGroceryChecks(weekStart) },
    ]);
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Grocery list' }} />
      <Screen edges={['bottom']}>
        <Title subtitle="Quantities match planned portions. Oil, spices and salt are assumed.">Week of {weekLabel}</Title>

        {totalItems > 0 ? (
          <M3Enter index={0}>
            <Card tone={checkedItems === totalItems ? 'primary' : 'default'}>
              <View style={styles.progressTop}>
                <M3PopValue triggerKey={checkedItems} peakScale={1.06}>
                  <Text style={[styles.progressCount, checkedItems === totalItems && { color: colors.onPrimaryContainer }]}>
                    {checkedItems} / {totalItems} in basket
                  </Text>
                </M3PopValue>
                <M3PopValue triggerKey={Math.round(progress * 100)} peakScale={1.09}>
                  <Text style={[styles.progressPct, checkedItems === totalItems && { color: colors.onPrimaryContainer }]}>
                    {Math.round(progress * 100)}%
                  </Text>
                </M3PopValue>
              </View>
              <WavyLinearProgress
                progress={progress}
                color={checkedItems === totalItems ? colors.onPrimaryContainer : colors.primary}
                trackColor={checkedItems === totalItems ? colors.trackOnContainer : colors.surfaceHighest}
              />
              <View style={styles.actionsRow}>
                <View style={{ flex: 1 }}>
                  <Button variant="secondary" label="Share remaining" onPress={() => void onShare()} />
                </View>
                {checkedItems > 0 ? (
                  <View style={{ flex: 1 }}>
                    <Button variant="tonal" label="Reset ticks" onPress={onClear} />
                  </View>
                ) : null}
              </View>
            </Card>
          </M3Enter>
        ) : null}

        {groups.map((group, gIdx) => (
          <M3Enter key={group.aisle} index={Math.min(gIdx + 1, 6)}>
            <View style={styles.aisleHeader}>
              <Text style={styles.aisleTitle}>{group.label}</Text>
              <M3PopValue triggerKey={group.checkedCount} peakScale={1.12}>
                <View style={styles.aislePill}>
                  <Text style={styles.aislePillText}>
                    {group.checkedCount}/{group.items.length}
                  </Text>
                </View>
              </M3PopValue>
            </View>
            <Animated.View layout={M3_LAYOUT} style={styles.segStack}>
              {group.items.map((item, idx) => (
                <Animated.View key={item.key} layout={M3_LAYOUT}>
                  <M3Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: item.checked }}
                    onPress={() => onToggle(item.key, item.checked)}
                    haptic="select"
                    scaleTo={0.985}
                    style={[
                      styles.row,
                      segmentedCorners(idx === 0, idx === group.items.length - 1),
                      item.checked && styles.rowChecked,
                    ]}
                  >
                    <View style={[styles.checkCircle, item.checked && styles.checkCircleOn]}>
                      <M3Checkmark visible={item.checked}>
                        <CheckIcon color={colors.onPrimary} size={14} />
                      </M3Checkmark>
                    </View>
                    <Text style={[styles.item, item.checked && styles.ticked]} numberOfLines={2}>
                      {item.item}
                    </Text>
                    <View style={[styles.qtyChip, item.checked && styles.qtyChipChecked]}>
                      <Text style={[styles.qty, item.checked && styles.ticked]}>{formatGroceryQty(item.qty, item.unit)}</Text>
                    </View>
                  </M3Pressable>
                </Animated.View>
              ))}
            </Animated.View>
          </M3Enter>
        ))}

        {totalItems === 0 ? (
          <Card tone="low">
            <Body dim>No meal plan for this week yet. Generate one from Food → Weekly meal plan.</Body>
          </Card>
        ) : null}
      </Screen>
    </>
  );
}

const styles = themedStyles(() => ({
  progressTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  progressCount: { color: colors.onSurface, fontSize: font.large, ...typeface('heading'), fontVariant: ['tabular-nums'] },
  progressPct: { color: colors.primary, fontSize: font.body, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  actionsRow: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  aisleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.lg,
    marginBottom: space.sm,
    paddingHorizontal: space.xs,
  },
  aisleTitle: {
    color: colors.primary,
    fontSize: font.caption + 1,
    ...typeface('label'),
    textTransform: 'uppercase',
    letterSpacing: 0.9,
  },
  aislePill: {
    backgroundColor: colors.surfaceHigh,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  aislePillText: {
    color: colors.onSurfaceVariant,
    fontSize: font.caption,
    ...typeface('bodyMedium'),
    fontVariant: ['tabular-nums'],
  },
  segStack: { gap: 3, marginBottom: space.xs },
  row: {
    minHeight: TAP_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm + 2,
    backgroundColor: colors.surface,
  },
  rowChecked: {
    backgroundColor: colors.surfaceLow,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 99,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  item: { flex: 1, color: colors.onSurface, fontSize: font.body, ...typeface('bodyMedium') },
  qtyChip: {
    backgroundColor: colors.surfaceHigh,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  qtyChipChecked: {
    backgroundColor: colors.surface,
  },
  qty: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('bodyMedium'), fontVariant: ['tabular-nums'] },
  ticked: { textDecorationLine: 'line-through', color: colors.onSurfaceVariant, opacity: 0.65 },
}));
