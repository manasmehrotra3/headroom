import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { isFavorite, per100, servingsFor, toggleFavorite, type FoodRow } from '@/db/repos/nutritionRepo';
import { scale } from '@/domain/nutrition/types';
import { Body, Button, Chips, Stepper } from '@/ui/components';
import { M3PopValue, M3Pressable, M3Sheet, hapticSuccess } from '@/ui/motion';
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
  // Keep last picked food while the exit animation plays so content never vanishes mid-slide.
  const [cachedFood, setCachedFood] = useState<FoodRow | null>(food);
  const [servingId, setServingId] = useState<number | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [fav, setFav] = useState(() => (food ? isFavorite(food.id) : false));

  useEffect(() => {
    if (food) {
      setCachedFood(food);
      setServingId(null);
      setQuantity(1);
      setFav(isFavorite(food.id));
    }
  }, [food?.id]);

  const activeFood = food ?? cachedFood;
  const servings = activeFood ? servingsFor(activeFood.id) : [];
  const serving = servings.find((s) => s.id === servingId) ?? servings[0];
  const grams = (serving?.grams ?? 100) * quantity;
  const macros = activeFood ? scale(per100(activeFood), grams) : null;

  return (
    <M3Sheet visible={food !== null} onClose={onClose}>
      {activeFood && macros ? (
        <>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{activeFood.name}</Text>
              <Body dim>
                {activeFood.isEstimate ? 'Estimate · ' : ''}
                {activeFood.sourceRef}
              </Body>
            </View>
            <M3Pressable
              onPress={() => setFav(toggleFavorite(activeFood.id))}
              haptic="select"
              scaleTo={0.86}
              morphRadius={{ rest: 22, pressed: 12 }}
              accessibilityLabel={fav ? 'Remove from favourites' : 'Add to favourites'}
              style={[styles.favBtn, fav && styles.favBtnOn]}
            >
              <M3PopValue triggerKey={fav ? 'on' : 'off'} peakScale={1.25}>
                <Text style={[styles.favStar, fav && { color: colors.onWarningContainer }]}>{fav ? '★' : '☆'}</Text>
              </M3PopValue>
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
              <M3PopValue triggerKey={Math.round(macros.kcal)} peakScale={1.08}>
                <Text style={styles.macroVal}>{Math.round(macros.kcal)}</Text>
              </M3PopValue>
              <Text style={styles.macroUnit}>kcal</Text>
            </View>
            <View style={styles.macroCol}>
              <M3PopValue triggerKey={Math.round(macros.proteinG)} peakScale={1.08}>
                <Text style={[styles.macroVal, { color: colors.tertiary }]}>{Math.round(macros.proteinG)}g</Text>
              </M3PopValue>
              <Text style={styles.macroUnit}>protein</Text>
            </View>
            <View style={styles.macroCol}>
              <M3PopValue triggerKey={Math.round(macros.carbsG)} peakScale={1.08}>
                <Text style={styles.macroVal}>{Math.round(macros.carbsG)}g</Text>
              </M3PopValue>
              <Text style={styles.macroUnit}>carbs</Text>
            </View>
            <View style={styles.macroCol}>
              <M3PopValue triggerKey={Math.round(macros.fatG)} peakScale={1.08}>
                <Text style={styles.macroVal}>{Math.round(macros.fatG)}g</Text>
              </M3PopValue>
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
        </>
      ) : null}
    </M3Sheet>
  );
}

const styles = themedStyles(() => ({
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
