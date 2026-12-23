import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';

import { db } from '@/db/client';
import {
  createMealCombo,
  deleteMealCombo,
  listMealCombos,
  logMealCombo,
  per100,
  searchFoods,
  servingsFor,
  updateMealCombo,
  type FoodRow,
  type MealComboWithItems,
} from '@/db/repos/nutritionRepo';
import { mealComboItems, mealCombos } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import { todayKey } from '@/domain/dates';
import { comboItemMacros, comboTotals, setItemQuantity, type ComboItemDraft } from '@/domain/nutrition/combo';
import { LOG_SLOT_LABELS, LOG_SLOTS, type LogSlot } from '@/domain/nutrition/types';
import { ComboLogSheet } from '@/features/food/ComboLogSheet';
import { Chip } from '@/ui/cards';
import { Body, Button, Card, Chips, ErrorList, Field, RowGroup, RowLink, Screen, SectionLabel, Stepper, Title } from '@/ui/components';
import { SplitButton } from '@/ui/expressive';
import { M3Enter, M3Expand, M3PopValue, M3Pressable, hapticSuccess } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const FILTER_OPTIONS: readonly { id: LogSlot | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  ...LOG_SLOTS.map((id) => ({ id, label: LOG_SLOT_LABELS[id] })),
];

const DEFAULT_SLOT_OPTIONS: readonly { id: LogSlot | 'any'; label: string }[] = [
  { id: 'any', label: 'Any meal' },
  ...LOG_SLOTS.map((id) => ({ id, label: LOG_SLOT_LABELS[id] })),
];

function defaultSlotForHour(hour: number): LogSlot {
  if (hour < 11) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 18) return 'snack';
  return 'dinner';
}

/**
 * Saved meal combos and quick-repeat plates.
 * Lets you build multi-item plates once (or save them from a Claude photo / logged meal)
 * and re-log them in one tap without burning API tokens.
 */
export default function MealCombosScreen() {
  const params = useLocalSearchParams<{ slot?: LogSlot; date?: string; create?: string }>();
  const date = params.date ?? todayKey();
  const initialSlot: LogSlot = params.slot ?? defaultSlotForHour(new Date().getHours());

  const { updatedAt: combosAt } = useLiveQuery(db.select({ id: mealCombos.id }).from(mealCombos));
  const { updatedAt: itemsAt } = useLiveQuery(db.select({ id: mealComboItems.id }).from(mealComboItems));
  const combos = useDbValue(() => listMealCombos(params.slot), [params.slot, combosAt, itemsAt]);

  const [filter, setFilter] = useState<LogSlot | 'all'>(params.slot ?? 'all');
  const [activeSheet, setActiveSheet] = useState<MealComboWithItems | null>(null);
  const [editing, setEditing] = useState<{
    id: number | null;
    name: string;
    defaultSlot: LogSlot | 'any';
    items: ComboItemDraft[];
  } | null>(() => (params.create === '1' ? { id: null, name: '', defaultSlot: params.slot ?? 'any', items: [] } : null));
  const [foodQuery, setFoodQuery] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  const filtered = useMemo(() => {
    if (filter === 'all') return combos;
    return combos.filter((c) => c.defaultSlot === filter || c.defaultSlot === null);
  }, [combos, filter]);

  const searchResults = useMemo(() => (foodQuery.trim() ? searchFoods(foodQuery, 10) : []), [foodQuery]);

  const startCreate = () => {
    setErrors([]);
    setFoodQuery('');
    setEditing({ id: null, name: '', defaultSlot: filter === 'all' ? 'any' : filter, items: [] });
  };

  const startEdit = (combo: MealComboWithItems) => {
    setErrors([]);
    setFoodQuery('');
    setEditing({
      id: combo.id,
      name: combo.name,
      defaultSlot: combo.defaultSlot ?? 'any',
      items: combo.items.map((item) => ({ ...item, include: true })),
    });
  };

  const confirmDelete = (combo: MealComboWithItems) => {
    Alert.alert(`Delete "${combo.name}"?`, 'Past logged meals are kept; only the saved shortcut is removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteMealCombo(combo.id) },
    ]);
  };

  const quickLog = (combo: MealComboWithItems) => {
    const targetSlot = params.slot ?? combo.defaultSlot ?? initialSlot;
    hapticSuccess();
    logMealCombo({ comboId: combo.id, date, slot: targetSlot });
    if (params.slot) {
      router.back();
    } else {
      Alert.alert('Logged', `${combo.name} added to ${LOG_SLOT_LABELS[targetSlot].toLowerCase()}.`);
    }
  };

  const addFoodToDraft = (food: FoodRow) => {
    if (!editing) return;
    const serving = servingsFor(food.id)[0] ?? { label: '100 g', grams: 100 };
    const nextItem: ComboItemDraft = {
      foodId: food.id,
      foodName: food.name,
      servingLabel: serving.label,
      quantity: 1,
      grams: serving.grams,
      per100: per100(food),
      include: true,
    };
    setEditing({ ...editing, items: [...editing.items, nextItem] });
    setFoodQuery('');
  };

  const saveDraft = () => {
    if (!editing) return;
    const problems: string[] = [];
    if (!editing.name.trim()) problems.push('Give this plate a name.');
    if (editing.items.length === 0) problems.push('Add at least one food to the plate.');
    setErrors(problems);
    if (problems.length > 0) return;

    const payload = {
      name: editing.name.trim(),
      defaultSlot: editing.defaultSlot === 'any' ? null : editing.defaultSlot,
      items: editing.items.map((i) => ({
        foodId: i.foodId,
        foodName: i.foodName,
        servingLabel: i.servingLabel,
        quantity: i.quantity,
        grams: i.grams,
      })),
    };

    if (editing.id === null) createMealCombo(payload);
    else updateMealCombo(editing.id, payload);

    hapticSuccess();
    setEditing(null);
  };

  if (editing) {
    const draftTotals = comboTotals(editing.items);
    return (
      <>
        <Stack.Screen options={{ title: editing.id === null ? 'New meal combo' : 'Edit meal combo' }} />
        <Screen
          edges={['bottom']}
          footer={
            <View style={{ gap: space.sm }}>
              <ErrorList errors={errors} />
              <Button label={editing.id === null ? 'Save combo' : 'Update combo'} onPress={saveDraft} />
              <Button variant="secondary" label="Cancel" onPress={() => setEditing(null)} />
            </View>
          }
        >
          <Title subtitle="Group items you eat together into a one-tap repeat plate.">
            {editing.id === null ? 'Build a plate' : editing.name}
          </Title>

          <M3Enter index={0}>
            <Field
              label="Combo name"
              placeholder="e.g. Lunch thali, Post-run shake"
              value={editing.name}
              onChangeText={(name) => setEditing({ ...editing, name })}
            />
            <SectionLabel>Usual meal slot</SectionLabel>
            <Chips
              options={DEFAULT_SLOT_OPTIONS}
              selected={[editing.defaultSlot]}
              onToggle={(defaultSlot) => setEditing({ ...editing, defaultSlot })}
            />
          </M3Enter>

          <M3Enter index={1}>
            <SectionLabel>Items on this plate ({editing.items.length})</SectionLabel>
            {editing.items.map((item, idx) => {
              const m = comboItemMacros(item);
              const servings = servingsFor(item.foodId);
              return (
                <M3Expand key={`${item.foodId}-${idx}`}>
                  <Card>
                    <View style={styles.draftItemHeader}>
                      <Text style={styles.draftItemName} numberOfLines={1}>
                        {item.foodName}
                      </Text>
                      <M3Pressable
                        onPress={() => setEditing({ ...editing, items: editing.items.filter((_, j) => j !== idx) })}
                        haptic="tap"
                        style={styles.removePill}
                      >
                        <Text style={styles.removeText}>Remove</Text>
                      </M3Pressable>
                    </View>
                    {servings.length > 1 ? (
                      <Chips
                        options={servings.map((s) => ({ id: s.label, label: s.label }))}
                        selected={[item.servingLabel]}
                        onToggle={(label) => {
                          const found = servings.find((s) => s.label === label);
                          if (!found) return;
                          setEditing({
                            ...editing,
                            items: editing.items.map((it, j) =>
                              j === idx ? { ...it, servingLabel: found.label, grams: Math.round(found.grams * it.quantity) } : it,
                            ),
                          });
                        }}
                      />
                    ) : null}
                    <Stepper
                      label={`${item.servingLabel} · ${Math.round(m.kcal)} kcal · ${Math.round(m.proteinG)}g P`}
                      value={item.quantity}
                      step={0.5}
                      min={0.5}
                      max={10}
                      format={(v) => `${v} × ${item.servingLabel} (${Math.round(item.grams)} g)`}
                      onChange={(q) =>
                        setEditing({
                          ...editing,
                          items: editing.items.map((it, j) => (j === idx ? setItemQuantity(it, q) : it)),
                        })
                      }
                    />
                  </Card>
                </M3Expand>
              );
            })}

            <TextInput
              value={foodQuery}
              onChangeText={setFoodQuery}
              placeholder="Search food to add: roti, dal, paneer, whey…"
              placeholderTextColor={colors.outline}
              style={styles.search}
            />
            {searchResults.length > 0 ? (
              <RowGroup>
                {searchResults.map((f) => (
                  <RowLink
                    key={f.id}
                    label={f.name}
                    value={`${Math.round(f.kcal100)} kcal · ${Math.round(f.protein100)}g P`}
                    onPress={() => addFoodToDraft(f)}
                  />
                ))}
              </RowGroup>
            ) : null}
          </M3Enter>

          <M3Enter index={2}>
            <SectionLabel>Plate total</SectionLabel>
            <Card tone="primary">
              <View style={styles.macroRow}>
                <View style={styles.macroCol}>
                  <M3PopValue triggerKey={Math.round(draftTotals.kcal)} peakScale={1.08}>
                    <Text style={styles.macroVal}>{Math.round(draftTotals.kcal)}</Text>
                  </M3PopValue>
                  <Text style={styles.macroUnit}>kcal</Text>
                </View>
                <View style={styles.macroCol}>
                  <M3PopValue triggerKey={Math.round(draftTotals.proteinG)} peakScale={1.08}>
                    <Text style={styles.macroVal}>{Math.round(draftTotals.proteinG)}g</Text>
                  </M3PopValue>
                  <Text style={styles.macroUnit}>protein</Text>
                </View>
                <View style={styles.macroCol}>
                  <Text style={styles.macroVal}>{Math.round(draftTotals.carbsG)}g</Text>
                  <Text style={styles.macroUnit}>carbs</Text>
                </View>
                <View style={styles.macroCol}>
                  <Text style={styles.macroVal}>{Math.round(draftTotals.fatG)}g</Text>
                  <Text style={styles.macroUnit}>fat</Text>
                </View>
              </View>
            </Card>
          </M3Enter>
        </Screen>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Saved meal combos' }} />
      <Screen edges={['bottom']} footer={<Button label="+ New meal combo" onPress={startCreate} />}>
        <Title subtitle="One-tap repeat plates. Save them from Claude meal photos, logged meals, or build your own.">
          Saved plates
        </Title>

        {combos.length > 0 ? (
          <M3Enter index={0} style={{ marginBottom: space.md }}>
            <Chips options={FILTER_OPTIONS} selected={[filter]} onToggle={setFilter} />
          </M3Enter>
        ) : null}

        {filtered.length === 0 ? (
          <M3Enter index={1}>
            <Card tone="low">
              <Text style={styles.emptyTitle}>
                {combos.length === 0 ? 'No saved plates yet' : 'No combos for this meal slot'}
              </Text>
              <Body dim>
                {combos.length === 0
                  ? 'Save a plate right after a Claude meal photo estimate, tap "Save plate" on any logged meal in Food, or tap "+ New meal combo" below to reuse it in one tap.'
                  : 'Switch the filter to All or create a combo for this meal.'}
              </Body>
            </Card>
          </M3Enter>
        ) : (
          filtered.map((combo, idx) => (
            <M3Enter key={combo.id} index={Math.min(idx + 1, 6)} layout>
              <Card>
                <View style={styles.comboHeader}>
                  <Text style={styles.comboTitle} numberOfLines={2}>
                    {combo.name}
                  </Text>
                  <View style={styles.comboChips}>
                    {combo.defaultSlot ? <Chip label={LOG_SLOT_LABELS[combo.defaultSlot]} tone="accent" /> : null}
                    {combo.useCount > 0 ? <Chip label={`${combo.useCount}×`} tone="neutral" /> : null}
                  </View>
                </View>

                <Text style={styles.comboMacros}>
                  {Math.round(combo.totals.kcal)} kcal · {Math.round(combo.totals.proteinG)}g P · {Math.round(combo.totals.carbsG)}g C · {Math.round(combo.totals.fatG)}g F
                </Text>

                <Text style={styles.comboItems} numberOfLines={3}>
                  {combo.items.map((i) => `${i.quantity} × ${i.foodName}`).join(' · ')}
                </Text>

                <SplitButton
                  label={`Log to ${LOG_SLOT_LABELS[params.slot ?? combo.defaultSlot ?? initialSlot].toLowerCase()}`}
                  onPrimary={() => quickLog(combo)}
                  onMenu={() => setActiveSheet(combo)}
                  tone="primary"
                  menuAccessibilityLabel={`Adjust portions or edit ${combo.name}`}
                />
              </Card>
            </M3Enter>
          ))
        )}
      </Screen>

      <ComboLogSheet
        combo={activeSheet}
        defaultSlot={params.slot ?? initialSlot}
        allowSlotPick={!params.slot}
        onLog={({ comboId, slot, items }) => {
          logMealCombo({ comboId, date, slot, items });
          setActiveSheet(null);
          if (params.slot) router.back();
        }}
        onEdit={startEdit}
        onDelete={confirmDelete}
        onClose={() => setActiveSheet(null)}
      />
    </>
  );
}

const styles = themedStyles(() => ({
  emptyTitle: { color: colors.onSurface, fontSize: font.large, ...typeface('heading') },
  comboHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.sm },
  comboTitle: { flex: 1, color: colors.onSurface, fontSize: font.large, ...typeface('title') },
  comboChips: { flexDirection: 'row', gap: 5, flexShrink: 0 },
  comboMacros: { color: colors.primary, fontSize: font.small + 1, ...typeface('bodyBold'), fontVariant: ['tabular-nums'] },
  comboItems: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), lineHeight: 19, marginBottom: space.xs },
  draftItemHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  draftItemName: { flex: 1, color: colors.onSurface, fontSize: font.body + 1, ...typeface('heading') },
  removePill: {
    backgroundColor: colors.errorContainer,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  removeText: { color: colors.onErrorContainer, fontSize: font.caption + 1, ...typeface('bodyBold') },
  search: {
    minHeight: 54,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceLow,
    color: colors.onSurface,
    paddingHorizontal: space.lg,
    fontSize: font.body,
    ...typeface('bodyMedium'),
    marginBottom: space.md,
  },
  macroRow: { flexDirection: 'row' },
  macroCol: { flex: 1, alignItems: 'center', gap: 2 },
  macroVal: { color: colors.onPrimaryContainer, fontSize: font.large, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  macroUnit: { color: colors.onPrimaryContainer, opacity: 0.82, fontSize: font.caption, ...typeface('bodyMedium') },
}));
