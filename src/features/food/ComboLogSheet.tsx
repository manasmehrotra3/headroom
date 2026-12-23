import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import type { MealComboWithItems } from '@/db/repos/nutritionRepo';
import {
  comboItemMacros,
  comboTotals,
  scalePlate,
  setItemQuantity,
  type ComboItemDraft,
} from '@/domain/nutrition/combo';
import { LOG_SLOT_LABELS, LOG_SLOTS, type LogSlot } from '@/domain/nutrition/types';
import { Button, Chips } from '@/ui/components';
import { ConnectedButtonGroup, segmentedCorners } from '@/ui/expressive';
import { CheckIcon } from '@/ui/icons';
import { M3Checkmark, M3PopValue, M3Pressable, M3Sheet, hapticSuccess } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const SCALE_OPTIONS = [
  { id: '0.75', label: '0.75×' },
  { id: '1', label: '1×' },
  { id: '1.25', label: '1.25×' },
  { id: '1.5', label: '1.5×' },
] as const;

const SLOT_OPTIONS = LOG_SLOTS.map((id) => ({ id, label: LOG_SLOT_LABELS[id] }));

/**
 * Material 3 Expressive bottom sheet to log a saved meal combo with optional
 * whole-plate scaling, per-item quantity tweaks, item toggles, and slot selection.
 */
export function ComboLogSheet({
  combo,
  defaultSlot,
  allowSlotPick = false,
  onLog,
  onEdit,
  onDelete,
  onClose,
}: {
  combo: MealComboWithItems | null;
  defaultSlot: LogSlot;
  allowSlotPick?: boolean;
  onLog: (input: { comboId: number; slot: LogSlot; items: ComboItemDraft[] }) => void;
  onEdit?: (combo: MealComboWithItems) => void;
  onDelete?: (combo: MealComboWithItems) => void;
  onClose: () => void;
}) {
  const [cached, setCached] = useState<MealComboWithItems | null>(combo);
  const [slot, setSlot] = useState<LogSlot>(combo?.defaultSlot ?? defaultSlot);
  const [plateScale, setPlateScale] = useState<string>('1');
  const [draftItems, setDraftItems] = useState<ComboItemDraft[]>(() => combo?.items ?? []);

  useEffect(() => {
    if (combo) {
      setCached(combo);
      setSlot(allowSlotPick ? (combo.defaultSlot ?? defaultSlot) : defaultSlot);
      setPlateScale('1');
      setDraftItems(combo.items.map((item) => ({ ...item, include: true })));
    }
  }, [combo, defaultSlot, allowSlotPick]);

  const active = combo ?? cached;
  const includedCount = draftItems.filter((i) => i.include !== false).length;
  const totals = comboTotals(draftItems);

  const onScaleChange = (id: string) => {
    setPlateScale(id);
    if (!active) return;
    const factor = Number(id);
    const scaled = scalePlate(active.items, factor);
    setDraftItems((prev) =>
      scaled.map((item, idx) => ({
        ...item,
        include: prev[idx]?.include !== false,
      })),
    );
  };

  const toggleItem = (idx: number) => {
    setDraftItems((prev) => prev.map((it, i) => (i === idx ? { ...it, include: it.include === false } : it)));
  };

  const stepItem = (idx: number, delta: number) => {
    setDraftItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const step = it.quantity >= 1 ? 0.5 : 0.25;
        return setItemQuantity(it, Math.max(0.25, it.quantity + delta * step));
      }),
    );
  };

  return (
    <M3Sheet visible={combo !== null} onClose={onClose}>
      {active ? (
        <>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={2}>
                {active.name}
              </Text>
              <Text style={styles.sub}>
                {active.items.length} item{active.items.length === 1 ? '' : 's'}
                {active.useCount > 0 ? ` · logged ${active.useCount}×` : ''}
              </Text>
            </View>
            {onEdit ? (
              <M3Pressable
                onPress={() => {
                  onClose();
                  onEdit(active);
                }}
                haptic="tap"
                scaleTo={0.93}
                style={styles.headerChip}
              >
                <Text style={styles.headerChipText}>Edit</Text>
              </M3Pressable>
            ) : null}
          </View>

          <View style={styles.scaleRow}>
            <Text style={styles.scaleLabel}>Plate size</Text>
            <ConnectedButtonGroup options={SCALE_OPTIONS} value={plateScale} onChange={onScaleChange} size="compact" />
          </View>

          <ScrollView style={styles.itemsScroll} showsVerticalScrollIndicator={false}>
            <View style={styles.segStack}>
              {draftItems.map((item, idx) => {
                const included = item.include !== false;
                const m = comboItemMacros(item);
                return (
                  <View
                    key={`${item.foodId}-${idx}`}
                    style={[
                      styles.itemRow,
                      segmentedCorners(idx === 0, idx === draftItems.length - 1),
                      !included && styles.itemRowOff,
                    ]}
                  >
                    <M3Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: included }}
                      onPress={() => toggleItem(idx)}
                      haptic="select"
                      scaleTo={0.9}
                      style={[styles.checkBox, included && styles.checkBoxOn]}
                    >
                      <M3Checkmark visible={included}>
                        <CheckIcon color={colors.onPrimary} size={13} />
                      </M3Checkmark>
                    </M3Pressable>

                    <View style={{ flex: 1 }}>
                      <Text style={[styles.itemName, !included && styles.itemDim]} numberOfLines={1}>
                        {item.foodName}
                      </Text>
                      <Text style={styles.itemMeta} numberOfLines={1}>
                        {item.quantity} × {item.servingLabel} ({Math.round(item.grams)} g) · {Math.round(m.kcal)} kcal · {Math.round(m.proteinG)}g P
                      </Text>
                    </View>

                    {included ? (
                      <View style={styles.miniStepper}>
                        <M3Pressable
                          accessibilityLabel={`Decrease ${item.foodName}`}
                          onPress={() => stepItem(idx, -1)}
                          haptic="select"
                          scaleTo={0.86}
                          style={styles.miniBtn}
                        >
                          <Text style={styles.miniBtnText}>−</Text>
                        </M3Pressable>
                        <M3Pressable
                          accessibilityLabel={`Increase ${item.foodName}`}
                          onPress={() => stepItem(idx, 1)}
                          haptic="select"
                          scaleTo={0.86}
                          style={styles.miniBtn}
                        >
                          <Text style={styles.miniBtnText}>+</Text>
                        </M3Pressable>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </ScrollView>

          {allowSlotPick ? (
            <View style={{ gap: 6 }}>
              <Text style={styles.scaleLabel}>Log to</Text>
              <Chips options={SLOT_OPTIONS} selected={[slot]} onToggle={setSlot} />
            </View>
          ) : null}

          <View style={styles.macroCard}>
            <View style={styles.macroCol}>
              <M3PopValue triggerKey={Math.round(totals.kcal)} peakScale={1.08}>
                <Text style={styles.macroVal}>{Math.round(totals.kcal)}</Text>
              </M3PopValue>
              <Text style={styles.macroUnit}>kcal</Text>
            </View>
            <View style={styles.macroCol}>
              <M3PopValue triggerKey={Math.round(totals.proteinG)} peakScale={1.08}>
                <Text style={[styles.macroVal, { color: colors.tertiary }]}>{Math.round(totals.proteinG)}g</Text>
              </M3PopValue>
              <Text style={styles.macroUnit}>protein</Text>
            </View>
            <View style={styles.macroCol}>
              <M3PopValue triggerKey={Math.round(totals.carbsG)} peakScale={1.08}>
                <Text style={styles.macroVal}>{Math.round(totals.carbsG)}g</Text>
              </M3PopValue>
              <Text style={styles.macroUnit}>carbs</Text>
            </View>
            <View style={styles.macroCol}>
              <M3PopValue triggerKey={Math.round(totals.fatG)} peakScale={1.08}>
                <Text style={styles.macroVal}>{Math.round(totals.fatG)}g</Text>
              </M3PopValue>
              <Text style={styles.macroUnit}>fat</Text>
            </View>
          </View>

          <Button
            label={`Log ${includedCount} item${includedCount === 1 ? '' : 's'} to ${LOG_SLOT_LABELS[slot].toLowerCase()}`}
            disabled={includedCount === 0}
            onPress={() => {
              hapticSuccess();
              onLog({ comboId: active.id, slot, items: draftItems });
            }}
          />

          <View style={styles.bottomRow}>
            {onDelete ? (
              <View style={{ flex: 1 }}>
                <Button
                  variant="danger"
                  label="Delete"
                  onPress={() => {
                    onClose();
                    onDelete(active);
                  }}
                />
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="Cancel" onPress={onClose} />
            </View>
          </View>
        </>
      ) : null}
    </M3Sheet>
  );
}

const styles = themedStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  title: { color: colors.onSurface, fontSize: font.large + 2, ...typeface('title') },
  sub: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), marginTop: 2 },
  headerChip: {
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  headerChipText: { color: colors.onSecondaryContainer, fontSize: font.small, ...typeface('bodyBold') },
  scaleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  scaleLabel: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('bodyMedium') },
  itemsScroll: { maxHeight: 220 },
  segStack: { gap: 3 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
  },
  itemRowOff: { backgroundColor: colors.surfaceLow, opacity: 0.65 },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 99,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  itemName: { color: colors.onSurface, fontSize: font.body, ...typeface('bodyMedium') },
  itemDim: { textDecorationLine: 'line-through', color: colors.onSurfaceVariant },
  itemMeta: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('body'), fontVariant: ['tabular-nums'], marginTop: 1 },
  miniStepper: { flexDirection: 'row', gap: 5 },
  miniBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceHighest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniBtnText: { color: colors.onSurface, fontSize: 18, ...typeface('bodyBold'), lineHeight: 20 },
  macroCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
  },
  macroCol: { flex: 1, alignItems: 'center', gap: 2 },
  macroVal: { color: colors.primary, fontSize: font.large, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  macroUnit: { color: colors.onSurfaceVariant, fontSize: font.caption, ...typeface('bodyMedium') },
  bottomRow: { flexDirection: 'row', gap: space.sm },
}));
