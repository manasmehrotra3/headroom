import { desc, eq, gte } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { db } from '@/db/client';
import {
  copyYesterday,
  createMealCombo,
  dayTargets,
  dayTypeFor,
  deleteFoodLog,
  logPlannedMeal,
  plannedMealsOn,
  restoreFoodLog,
  type FoodLogRow,
} from '@/db/repos/nutritionRepo';
import { foodLogs, mealCombos, mealPlanItems, nutritionTargets, plannedSessions } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import { addDays, fromDateKey, todayKey, WEEKDAY_LABELS, weekdayOf, type DateKey } from '@/domain/dates';
import { stripQuantityPrefix, suggestComboName } from '@/domain/nutrition/combo';
import { addMacros, isPlannedSlot, LOG_SLOTS, LOG_SLOT_LABELS, ZERO_MACROS, type LogSlot } from '@/domain/nutrition/types';
import { TabHeader } from '@/features/navigation/TabHeader';
import { Body, Button, Card, Field, RowGroup, RowLink, Screen, SectionLabel } from '@/ui/components';
import { formatShortDate } from '@/ui/format';
import { M3_ITEM_ENTER, M3_ITEM_EXIT, M3_LAYOUT, M3Enter, M3Expand, M3Pressable, M3Sheet, hapticSuccess } from '@/ui/motion';
import { Ring } from '@/ui/Ring';
import { showSnackbar } from '@/ui/Snackbar';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const STRIP_DAYS = 7;

export default function FoodTab() {
  const today = todayKey();
  const [selectedDate, setSelectedDate] = useState<DateKey>(today);
  const stripStart = addDays(today, -(STRIP_DAYS - 1));
  const stripDates = useMemo(
    () => Array.from({ length: STRIP_DAYS }, (_, i) => addDays(stripStart, i)),
    [stripStart],
  );

  const { data: logs } = useLiveQuery(db.select().from(foodLogs).where(eq(foodLogs.date, selectedDate)), [selectedDate]);
  const { data: weekLogDates } = useLiveQuery(
    db.select({ date: foodLogs.date }).from(foodLogs).where(gte(foodLogs.date, stripStart)),
    [stripStart],
  );
  const { updatedAt: targetsAt } = useLiveQuery(db.select({ id: nutritionTargets.id }).from(nutritionTargets).orderBy(desc(nutritionTargets.id)).limit(1));
  const { updatedAt: sessionsAt } = useLiveQuery(
    db.select({ id: plannedSessions.id }).from(plannedSessions).where(eq(plannedSessions.date, selectedDate)),
    [selectedDate],
  );
  const { updatedAt: mealPlanAt } = useLiveQuery(db.select({ id: mealPlanItems.id }).from(mealPlanItems));
  const { data: comboRows } = useLiveQuery(db.select({ id: mealCombos.id }).from(mealCombos));

  const [saveSlot, setSaveSlot] = useState<{ slot: LogSlot; entries: FoodLogRow[] } | null>(null);
  const [cachedSaveSlot, setCachedSaveSlot] = useState<{ slot: LogSlot; entries: FoodLogRow[] } | null>(null);
  const [comboName, setComboName] = useState('');

  const loggedDateSet = useMemo(() => new Set(weekLogDates.map((r) => r.date)), [weekLogDates]);
  const isToday = selectedDate === today;
  const targets = useDbValue(() => dayTargets(selectedDate), [selectedDate, targetsAt, sessionsAt]);
  const dayType = useDbValue(() => dayTypeFor(selectedDate), [selectedDate, sessionsAt]);
  const totals = logs.reduce((sum, l) => addMacros(sum, { kcal: l.kcal, proteinG: l.proteinG, carbsG: l.carbsG, fatG: l.fatG, fiberG: l.fiberG }), ZERO_MACROS);
  const planned = useDbValue(() => plannedMealsOn(selectedDate), [selectedDate, mealPlanAt]);

  const openSaveCombo = (slot: LogSlot, entries: FoodLogRow[]) => {
    const payload = { slot, entries };
    setCachedSaveSlot(payload);
    setSaveSlot(payload);
    setComboName(suggestComboName(entries.map((e) => e.foodName)));
  };

  const commitSaveCombo = () => {
    const target = saveSlot ?? cachedSaveSlot;
    if (!target || target.entries.length === 0) return;
    const savedName = comboName.trim() || suggestComboName(target.entries.map((e) => e.foodName));
    createMealCombo({
      name: savedName,
      defaultSlot: target.slot,
      items: target.entries.map((e) => ({
        foodId: e.foodId,
        foodName: e.foodName,
        servingLabel: stripQuantityPrefix(e.servingLabel),
        quantity: e.quantity,
        grams: e.grams,
      })),
    });
    hapticSuccess();
    setSaveSlot(null);
    showSnackbar({ message: `Saved "${savedName}" combo.`, tone: 'accent' });
  };

  const removeEntry = (entry: FoodLogRow) => {
    const { id, ...snapshot } = entry;
    deleteFoodLog(id);
    showSnackbar({
      message: `Removed ${entry.foodName}`,
      actionLabel: 'Undo',
      onAction: () => restoreFoodLog(snapshot),
    });
  };

  const handleCopyPreviousDay = () => {
    const count = copyYesterday(selectedDate);
    if (count > 0) {
      hapticSuccess();
      showSnackbar({
        message: `Copied ${count} entr${count === 1 ? 'y' : 'ies'} from ${isToday ? 'yesterday' : formatShortDate(addDays(selectedDate, -1))}.`,
        tone: 'accent',
      });
    } else {
      showSnackbar({
        message: `Nothing logged on ${isToday ? 'yesterday' : formatShortDate(addDays(selectedDate, -1))}.`,
      });
    }
  };

  const dayHeaderPrefix = isToday
    ? `${dayType} day`
    : selectedDate === addDays(today, -1)
      ? `Yesterday · ${dayType} day`
      : `${formatShortDate(selectedDate)} · ${dayType} day`;

  return (
    <Screen scrollKey="food" bottomInset>
      <TabHeader
        title="Food"
        calendar={{ label: 'Past days', onPress: () => router.push('/food/history') }}
        subtitle={targets ? `${dayHeaderPrefix} · ${Math.round(targets.carbsG)} g carbs · ${Math.round(targets.fatG)} g fat` : undefined}
      />

      <M3Enter index={0}>
        <View style={styles.dateStrip}>
          {stripDates.map((d) => {
            const active = d === selectedDate;
            const hasLogs = loggedDateSet.has(d);
            const dayLabel = WEEKDAY_LABELS[weekdayOf(d)].slice(0, 1);
            const dayNum = fromDateKey(d).getDate();
            return (
              <M3Pressable
                key={d}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={d === today ? `Today, ${formatShortDate(d)}` : formatShortDate(d)}
                onPress={() => setSelectedDate(d)}
                haptic="select"
                scaleTo={0.9}
                style={[styles.datePill, active && styles.datePillActive, d === today && !active && styles.datePillToday]}
              >
                <Text style={[styles.dateDay, active && styles.dateTextActive]}>{dayLabel}</Text>
                <Text style={[styles.dateNum, active && styles.dateTextActive]}>{dayNum}</Text>
                <View
                  style={[
                    styles.dateDot,
                    hasLogs
                      ? { backgroundColor: active ? colors.onPrimary : colors.primary }
                      : { backgroundColor: 'transparent' },
                  ]}
                />
              </M3Pressable>
            );
          })}
        </View>
      </M3Enter>

      <M3Enter index={0}>
        <Card>
          <View style={styles.ringsRow}>
            <Ring value={totals.kcal} target={targets?.kcal ?? 0} label="Calories" unit="kcal" color={colors.primary} />
            <Ring value={totals.proteinG} target={targets?.proteinG ?? 0} label="Protein" unit="g" color={colors.tertiary} />
          </View>
          <View style={styles.macroChipsRow}>
            <View style={styles.macroChip}>
              <Text style={styles.macroChipText}>
                Carbs {Math.round(totals.carbsG)}/{Math.round(targets?.carbsG ?? 0)}g
              </Text>
            </View>
            <View style={styles.macroChip}>
              <Text style={styles.macroChipText}>
                Fat {Math.round(totals.fatG)}/{Math.round(targets?.fatG ?? 0)}g
              </Text>
            </View>
            <View style={styles.macroChip}>
              <Text style={styles.macroChipText}>Fibre {Math.round(totals.fiberG)}g</Text>
            </View>
          </View>
        </Card>
      </M3Enter>

      {LOG_SLOTS.map((slot, idx) => {
        const entries = logs.filter((l) => l.slot === slot);
        const plan = isPlannedSlot(slot) ? planned.find((m) => m.slot === slot) : undefined;
        return (
          <M3Enter key={`${selectedDate}-${slot}`} index={idx + 1} layout>
            <View style={styles.slotHeader}>
              <SectionLabel>{LOG_SLOT_LABELS[slot]}</SectionLabel>
              {entries.length > 0 ? (
                <M3Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Save ${LOG_SLOT_LABELS[slot]} as combo`}
                  onPress={() => openSaveCombo(slot, entries)}
                  haptic="tap"
                  scaleTo={0.94}
                  style={styles.savePlatePill}
                >
                  <Text style={styles.savePlateText}>Save plate</Text>
                </M3Pressable>
              ) : null}
            </View>
            <Card>
              {slot === 'extra' && entries.length === 0 ? <Body dim>Fruit through the day, a yoghurt, anything outside the planned meals.</Body> : null}
              {entries.map((l) => (
                <Animated.View key={l.id} entering={M3_ITEM_ENTER} exiting={M3_ITEM_EXIT} layout={M3_LAYOUT}>
                  <M3Pressable onPress={() => removeEntry(l)} haptic="tap" scaleTo={0.98} style={styles.entry}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.entryName} numberOfLines={1}>
                        {l.foodName}
                      </Text>
                      <Text style={styles.entryMeta}>
                        {l.servingLabel} · {Math.round(l.kcal)} kcal · {Math.round(l.proteinG)} g P
                      </Text>
                    </View>
                    <Text style={styles.entryRemove}>✕</Text>
                  </M3Pressable>
                </Animated.View>
              ))}
              {entries.length === 0 && plan ? (
                <M3Expand>
                  <M3Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`View recipe for ${plan.name}`}
                    onPress={() =>
                      router.push({
                        pathname: '/food/dish/[id]',
                        params: { id: plan.foodId, grams: String(Math.round(plan.grams)), slot, date: selectedDate },
                      })
                    }
                    haptic="tap"
                    scaleTo={0.98}
                    style={styles.plannedBox}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.planned}>
                        Planned: {plan.name}
                      </Text>
                      <Text style={styles.plannedMeta}>
                        {Math.round(plan.macros.kcal)} kcal · {Math.round(plan.macros.proteinG)} g P
                      </Text>
                    </View>
                    <View style={styles.recipePill}>
                      <Text style={styles.recipePillText}>Recipe ›</Text>
                    </View>
                  </M3Pressable>
                </M3Expand>
              ) : null}
              <View style={{ flexDirection: 'row', gap: space.sm, marginTop: 2 }}>
                <View style={{ flex: 1 }}>
                  <Button label="+ Add" onPress={() => router.push({ pathname: '/food/search', params: { slot, date: selectedDate } })} />
                </View>
                {entries.length === 0 && plan ? (
                  <View style={{ flex: 1 }}>
                    <Button
                      variant="secondary"
                      label="Ate planned"
                      onPress={() => {
                        hapticSuccess();
                        logPlannedMeal(plan);
                        showSnackbar({ message: `Logged ${plan.name}.`, tone: 'accent' });
                      }}
                    />
                  </View>
                ) : comboRows.length > 0 ? (
                  <View style={{ flex: 1 }}>
                    <Button
                      variant="secondary"
                      label="Combos"
                      onPress={() => router.push({ pathname: '/food/search', params: { slot, date: selectedDate, tab: 'combos' } })}
                    />
                  </View>
                ) : null}
              </View>
            </Card>
          </M3Enter>
        );
      })}

      <SectionLabel>More</SectionLabel>
      <RowGroup>
        <RowLink
          label="Saved meal combos"
          value={comboRows.length > 0 ? `${comboRows.length} saved` : 'New'}
          onPress={() => router.push('/food/combos')}
        />
        <RowLink label="Weekly meal plan" onPress={() => router.push('/food/plan')} />
        <RowLink label="Grocery list" onPress={() => router.push('/food/grocery')} />
        <RowLink label="How targets are calculated" value={targets ? `${Math.round(targets.kcal)} kcal` : undefined} onPress={() => router.push('/food/targets')} />
        <RowLink
          label={isToday ? 'Copy all of yesterday' : 'Copy previous day'}
          onPress={handleCopyPreviousDay}
        />
      </RowGroup>
      <View style={{ height: space.sm }} />
      <Text style={styles.footnote}>Tap an entry to remove it (with instant undo).</Text>

      <M3Sheet visible={saveSlot !== null} onClose={() => setSaveSlot(null)}>
        {(() => {
          const active = saveSlot ?? cachedSaveSlot;
          if (!active) return null;
          const plateKcal = active.entries.reduce((sum, e) => sum + e.kcal, 0);
          const plateProtein = active.entries.reduce((sum, e) => sum + e.proteinG, 0);
          return (
            <>
              <Text style={styles.sheetTitle}>Save {LOG_SLOT_LABELS[active.slot].toLowerCase()} as combo</Text>
              <Body dim>
                {active.entries.length} item{active.entries.length === 1 ? '' : 's'} · {Math.round(plateKcal)} kcal · {Math.round(plateProtein)}g P. Re-log this plate in one tap next time.
              </Body>
              <Field
                label="Combo name"
                value={comboName}
                onChangeText={setComboName}
                placeholder="e.g. Weekday lunch thali"
              />
              <Button label="Save combo" onPress={commitSaveCombo} />
              <Button variant="secondary" label="Cancel" onPress={() => setSaveSlot(null)} />
            </>
          );
        })()}
      </M3Sheet>
    </Screen>
  );
}

const styles = themedStyles(() => ({
  dateStrip: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: space.md,
  },
  datePill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: 9,
    gap: 2,
  },
  datePillToday: {
    borderWidth: 1.5,
    borderColor: colors.primaryContainer,
  },
  datePillActive: {
    backgroundColor: colors.primary,
  },
  dateDay: {
    color: colors.onSurfaceVariant,
    fontSize: 10,
    ...typeface('label'),
  },
  dateNum: {
    color: colors.onSurface,
    fontSize: font.body,
    ...typeface('metric'),
    fontVariant: ['tabular-nums'],
  },
  dateTextActive: {
    color: colors.onPrimary,
  },
  dateDot: {
    width: 5,
    height: 5,
    borderRadius: 99,
    marginTop: 2,
  },
  ringsRow: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: space.xs },
  macroChipsRow: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  macroChip: {
    flex: 1,
    backgroundColor: colors.surfaceHigh,
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  macroChipText: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('label'), fontVariant: ['tabular-nums'] },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceLow,
  },
  entryName: { color: colors.onSurface, fontSize: font.body, ...typeface('bodyMedium') },
  entryMeta: { color: colors.onSurfaceVariant, fontSize: font.small - 1, ...typeface('body'), marginTop: 2 },
  entryRemove: { color: colors.onSurfaceVariant, fontSize: font.small, opacity: 0.7 },
  plannedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.tertiaryContainer,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
  },
  planned: { color: colors.onTertiaryContainer, fontSize: font.small + 1, ...typeface('heading'), lineHeight: 19 },
  plannedMeta: { color: colors.onTertiaryContainer, opacity: 0.82, fontSize: font.small - 1, ...typeface('body'), marginTop: 2 },
  recipePill: {
    backgroundColor: colors.scrimSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  recipePillText: { color: colors.onTertiaryContainer, fontSize: font.caption + 1, ...typeface('label') },
  slotHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.sm },
  savePlatePill: {
    backgroundColor: colors.surfaceHigh,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.pill,
    marginBottom: space.xs + 2,
  },
  savePlateText: { color: colors.primary, fontSize: font.caption + 1, ...typeface('bodyBold') },
  sheetTitle: { color: colors.onSurface, fontSize: font.large + 1, ...typeface('title') },
  footnote: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body') },
}));
