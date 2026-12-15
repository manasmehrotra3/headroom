import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Text, View } from 'react-native';

import { TUNABLES } from '@/config/tunables';
import { getFood, logPhotoItem, per100, photoCatalogFoods } from '@/db/repos/nutritionRepo';
import { todayKey } from '@/domain/dates';
import { aiFoodId, catalogText, itemMacros, reviewTotals, toReviewItems, type ReviewItem } from '@/domain/nutrition/photoEstimate';
import { LOG_SLOT_LABELS, LOG_SLOTS, type LogSlot } from '@/domain/nutrition/types';
import { estimateMealPhoto, hasFoodAiKey } from '@/services/foodPhotoAi';
import { Body, Button, Card, Chips, Field, Screen, SectionLabel, Stepper } from '@/ui/components';
import { colors, font, radius, space } from '@/ui/theme';

const SLOT_OPTIONS = LOG_SLOTS.map((id) => ({ id, label: LOG_SLOT_LABELS[id] }));
const CONFIDENCE_LABEL = { high: 'sure', medium: 'fairly sure', low: 'a guess' } as const;

/**
 * Photo of a meal → Claude's estimate → a list you can adjust → logged. Nothing is logged until
 * you tap Log: portion sizes from a photo are guesses, so every item can be changed or dropped.
 *
 * Opened from search with a `name` (a food search couldn't find), it adds that one food instead:
 * Claude estimates it from the name, your note and, if you take one, a photo. Once logged it is
 * saved under that name, so it shows up in search from then on.
 */
export default function PhotoEstimateScreen() {
  const params = useLocalSearchParams<{ slot?: LogSlot; date?: string; name?: string }>();
  const date = params.date ?? todayKey();
  const ownFood = params.name !== undefined;
  const [foodName, setFoodName] = useState(params.name?.trim() ?? '');
  const [slot, setSlot] = useState<LogSlot>(params.slot ?? 'lunch');
  const [keySaved, setKeySaved] = useState<boolean | null>(null);
  const [photo, setPhoto] = useState<{ uri: string; base64: string } | null>(null);
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const [items, setItems] = useState<ReviewItem[] | null>(null);

  // Re-checked on focus, so coming back from Settings after adding a key just works.
  useFocusEffect(
    useCallback(() => {
      void hasFoodAiKey().then(setKeySaved);
    }, []),
  );

  const pick = async (from: 'camera' | 'library') => {
    if (from === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return setStatus('Camera access is needed to photograph a meal.');
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: TUNABLES.foodAi.imageQuality, base64: true };
    const result = from === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets[0];
    if (!asset?.base64) return;
    setPhoto({ uri: asset.uri, base64: asset.base64 });
    setItems(null);
    setNote('');
    setStatus('');
  };

  const canEstimate = ownFood ? foodName.trim().length > 0 : photo !== null;

  const estimate = async () => {
    if (!canEstimate) return;
    setBusy(true);
    setStatus(ownFood ? `Claude is estimating ${foodName.trim()}…` : 'Claude is looking at your meal…');
    try {
      const foods = photoCatalogFoods();
      const name = foodName.trim();
      const result = await estimateMealPhoto({
        base64: photo?.base64,
        foodName: ownFood ? name : undefined,
        hint,
        catalog: catalogText(foods),
        knownIds: new Set(foods.map((f) => f.id)),
      });
      // A food of your own always keeps Claude's values and the name you typed, so it is saved
      // as a new food under that name rather than folded into a similar one already in the list.
      let rows = toReviewItems(result, (id) => {
        const food = ownFood ? undefined : getFood(id);
        return food ? per100(food) : undefined;
      });
      if (ownFood && rows.length === 1) rows = [{ ...rows[0], name }];
      setItems(rows);
      setNote(result.note);
      setStatus(rows.length ? '' : ownFood ? 'Claude could not estimate this food. Try adding a note or a photo.' : 'No food found in this photo.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const update = (key: string, change: Partial<ReviewItem>) => setItems((list) => list?.map((i) => (i.key === key ? { ...i, ...change } : i)) ?? null);

  const logAll = () => {
    const chosen = items?.filter((i) => i.include) ?? [];
    for (const i of chosen) {
      logPhotoItem({ date, slot, catalogId: i.catalogId, newFoodId: aiFoodId(i.name), name: i.name, portion: i.portion, grams: i.grams, per100: i.per100 });
    }
    router.back();
  };

  if (keySaved === false) {
    return (
      <>
        <Stack.Screen options={{ title: ownFood ? 'Add your own food' : 'Meal photo' }} />
        <Screen edges={['bottom']}>
          <Body>{ownFood ? 'Your own foods are' : 'Meal photos are'} estimated by Claude, which needs your own Anthropic API key. Add one once and it stays on this phone.</Body>
          <View style={{ height: space.md }} />
          <Button label="Add an API key" onPress={() => router.push('/edit/foodai')} />
        </Screen>
      </>
    );
  }

  const chosenCount = items?.filter((i) => i.include).length ?? 0;
  const totals = items ? reviewTotals(items) : null;

  return (
    <>
      <Stack.Screen options={{ title: ownFood ? 'Add your own food' : 'Meal photo' }} />
      <Screen edges={['bottom']}>
        {ownFood ? (
          <>
            <Field label="Food name" value={foodName} onChangeText={setFoodName} placeholder="mum's methi thepla" />
            <Field label="Note for Claude (optional)" value={hint} onChangeText={setHint} placeholder="homemade, 1 bowl, made with ghee…" />
            <SectionLabel>Photo (optional, helps with portion size)</SectionLabel>
          </>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.md }}>
          <View style={{ flex: 1 }}>
            <Button variant={ownFood ? 'secondary' : 'primary'} label="Take photo" onPress={() => void pick('camera')} disabled={busy} />
          </View>
          <View style={{ flex: 1 }}>
            <Button variant="secondary" label="From gallery" onPress={() => void pick('library')} disabled={busy} />
          </View>
        </View>

        {photo ? (
          <Image source={{ uri: photo.uri }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, marginBottom: space.md }} resizeMode="cover" />
        ) : null}
        {photo && !ownFood ? <Field label="Note for Claude (optional)" value={hint} onChangeText={setHint} placeholder="restaurant, less oil, ate half the rice…" /> : null}
        {canEstimate ? (
          <Button label={busy ? 'Estimating…' : items ? 'Estimate again' : 'Estimate calories'} onPress={() => void estimate()} disabled={busy} />
        ) : ownFood ? (
          <Body dim>Type the food's name to estimate it.</Body>
        ) : (
          <Body dim>Photograph the whole plate from above, with the katori and rotis in view. Only the photo and your note are sent to Anthropic.</Body>
        )}

        {status ? (
          <View style={{ marginTop: space.md }}>
            <Body>{status}</Body>
          </View>
        ) : null}

        {items && items.length > 0 && totals ? (
          <>
            <SectionLabel>Check before logging</SectionLabel>
            {note ? <Body dim>{note}</Body> : null}
            {items.map((i) => {
              const m = itemMacros(i);
              return (
                <Card key={i.key} tone={i.include ? 'default' : 'low'}>
                  <Text style={{ color: i.include ? colors.text : colors.onSurfaceVariant, fontSize: font.body, fontWeight: '700' }}>{i.name}</Text>
                  <Text style={{ color: colors.onSurfaceVariant, fontSize: font.small }}>
                    {i.portion} · {CONFIDENCE_LABEL[i.confidence]} · {i.catalogId ? 'values from your food list' : 'values estimated by Claude'}
                  </Text>
                  {i.include ? (
                    <Stepper
                      label="Portion"
                      value={i.grams}
                      step={TUNABLES.foodAi.gramsStep}
                      min={TUNABLES.foodAi.gramsStep}
                      max={2000}
                      format={(g) => `${g} g · ${Math.round(m.kcal)} kcal · ${Math.round(m.proteinG)}g P`}
                      onChange={(grams) => update(i.key, { grams })}
                    />
                  ) : null}
                  <Button variant="secondary" label={i.include ? 'Leave out' : 'Put back'} onPress={() => update(i.key, { include: !i.include })} />
                </Card>
              );
            })}

            <SectionLabel>Log to</SectionLabel>
            <Chips options={SLOT_OPTIONS} selected={[slot]} onToggle={setSlot} />
            <View style={{ height: space.md }} />
            <Button
              label={`Log ${chosenCount} item${chosenCount === 1 ? '' : 's'} · ${Math.round(totals.kcal)} kcal · ${Math.round(totals.proteinG)}g P`}
              onPress={logAll}
              disabled={chosenCount === 0}
            />
          </>
        ) : null}
      </Screen>
    </>
  );
}
