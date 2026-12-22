import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';

import { isFavorite, per100, servingsFor, toggleFavorite, type FoodRow } from '@/db/repos/nutritionRepo';
import { scale } from '@/domain/nutrition/types';
import { Body, Button, Chips, Stepper } from '@/ui/components';
import { M3Pressable, hapticSuccess } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

/** Material 3 Expressive bottom sheet: pick household serving & quantity, preview macros, log. */
export function PortionSheet({
  food,
  onLog,
  onClose,
}: {
  food: FoodRow | null;
  onLog: (input: { servingLabel: string; quantity: number; grams: number }) => void;
  onClose: () => void;
}) {
  const servings = food ? servingsFor(food.id) : [];
  const [servingId, setServingId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [fav, setFav] = useState(() => (food ? isFavorite(food.id) : false));

  if (!food) return null;
  const serving = servings.find((s) => s.id === servingId) ?? servings[0];
  const grams = (serving?.grams ?? 100) * quantity;
  const macros = scale(per100(food), grams);

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View entering={FadeIn.duration(180)} style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <Animated.View entering={SlideInDown.springify().damping(20).stiffness(240)} style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{food.name}</Text>
              <Body dim>
                {food.isEstimate ? 'Estimate · ' : ''}
                {food.sourceRef}
              </Body>
            </View>
            <M3Pressable
              onPress={() => setFav(toggleFavorite(food.id))}
              haptic="select"
              scaleTo={0.88}
              accessibilityLabel={fav ? 'Remove from favourites' : 'Add to favourites'}
              style={[styles.favBtn, fav && styles.favBtnOn]}
            >
              <Text style={[styles.favStar, fav && { color: colors.onWarningContainer }]}>{fav ? '★' : '☆'}</Text>
            </M3Pressable>
          </View>

          <Chips options={servings.map((s) => ({ id: String(s.id), label: s.label }))} selected={[String(serving?.id)]} onToggle={(id) => setServingId(Number(id))} />
          <Stepper
            label="How many"
            value={quantity}
            step={0.5}
            min={0.5}
            max={10}
            format={(v) => `${v} × ${serving?.label ?? '100 g'}`}
            onChange={setQuantity}
          />

          <View style={styles.macroCard}>
            <View style={styles.macroCol}>
              <Text style={styles.macroVal}>{Math.round(macros.kcal)}</Text>
              <Text style={styles.macroUnit}>kcal</Text>
            </View>
            <View style={styles.macroCol}>
              <Text style={[styles.macroVal, { color: colors.tertiary }]}>{Math.round(macros.proteinG)}g</Text>
              <Text style={styles.macroUnit}>protein</Text>
            </View>
            <View style={styles.macroCol}>
              <Text style={styles.macroVal}>{Math.round(macros.carbsG)}g</Text>
              <Text style={styles.macroUnit}>carbs</Text>
            </View>
            <View style={styles.macroCol}>
              <Text style={styles.macroVal}>{Math.round(macros.fatG)}g</Text>
              <Text style={styles.macroUnit}>fat</Text>
            </View>
          </View>
          <Text style={styles.gramsNote}>
            Fibre {Math.round(macros.fiberG)} g · {Math.round(grams)} g total
          </Text>

          <Button
            label="Log it"
            onPress={() => {
              hapticSuccess();
              onLog({ servingLabel: serving?.label ?? '100 g', quantity, grams });
            }}
          />
          <Button variant="secondary" label="Cancel" onPress={onClose} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(6, 10, 14, 0.68)' },
  sheet: {
    backgroundColor: colors.sheet,
    padding: space.lg,
    paddingBottom: space.xxl,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    gap: space.md,
  },
  handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 99, backgroundColor: colors.outlineVariant },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  title: { color: colors.onSurface, fontSize: font.large + 2, ...typeface('title') },
  favBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favBtnOn: { backgroundColor: colors.warningContainer },
  favStar: { color: colors.onSurfaceVariant, fontSize: 22 },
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
  gramsNote: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), textAlign: 'center', marginTop: -space.xs },
}));
