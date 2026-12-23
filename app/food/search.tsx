import { useQuery } from '@tanstack/react-query';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { db } from '@/db/client';
import {
  addFood,
  copyYesterday,
  favoriteFoods,
  getFood,
  listMealCombos,
  logFood,
  logMealCombo,
  recentFoods,
  searchFoods,
  type FoodRow,
  type MealComboWithItems,
} from '@/db/repos/nutritionRepo';
import { mealComboItems, mealCombos } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import type { LogSlot } from '@/domain/nutrition/types';
import { LOG_SLOT_LABELS } from '@/domain/nutrition/types';
import { todayKey } from '@/domain/dates';
import { ComboLogSheet } from '@/features/food/ComboLogSheet';
import { PortionSheet } from '@/features/food/PortionSheet';
import { hasUsdaKey, searchOpenFoodFactsIndia, searchUsda, type LookupResult } from '@/services/foodLookup';
import { Body, Button, Card, RowGroup, RowLink, Screen, SectionLabel } from '@/ui/components';
import { ConnectedButtonGroup, segmentedCorners } from '@/ui/expressive';
import { M3Enter, M3Pressable, hapticSuccess } from '@/ui/motion';
import { SkeletonRowGroup } from '@/ui/Skeleton';
import { showSnackbar } from '@/ui/Snackbar';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const TABS = [
  { id: 'search', label: 'Search' },
  { id: 'combos', label: 'Combos' },
  { id: 'favorites', label: 'Favs' },
  { id: 'recent', label: 'Recent' },
] as const;

type SearchTabId = (typeof TABS)[number]['id'];

/** Quick add: local INDB/IFCT Indian DB first, saved combos, Open Food Facts India & USDA online. */
export default function FoodSearch() {
  const params = useLocalSearchParams<{ slot?: LogSlot; date?: string; tab?: string }>();
  const slot: LogSlot = params.slot ?? 'lunch';
  const date = params.date ?? todayKey();
  const initialTab: SearchTabId =
    params.tab === 'combos' || params.tab === 'favorites' || params.tab === 'recent' ? params.tab : 'search';
  const [tab, setTab] = useState<SearchTabId>(initialTab);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<FoodRow | null>(null);
  const [pickedCombo, setPickedCombo] = useState<MealComboWithItems | null>(null);
  const [onlineSource, setOnlineSource] = useState<'none' | 'off' | 'usda'>('none');

  const { updatedAt: combosAt } = useLiveQuery(db.select({ id: mealCombos.id }).from(mealCombos));
  const { updatedAt: comboItemsAt } = useLiveQuery(db.select({ id: mealComboItems.id }).from(mealComboItems));
  const combos = useDbValue(() => listMealCombos(slot), [slot, combosAt, comboItemsAt]);

  const local = useMemo(
    () => (tab === 'search' ? searchFoods(query) : tab === 'favorites' ? favoriteFoods() : tab === 'recent' ? recentFoods() : []),
    [tab, query, picked],
  );
  const offIndia = useQuery({
    queryKey: ['off-india', query],
    queryFn: () => searchOpenFoodFactsIndia(query),
    enabled: onlineSource === 'off' && query.trim().length >= 3,
  });
  const usda = useQuery({
    queryKey: ['usda', query],
    queryFn: () => searchUsda(query),
    enabled: onlineSource === 'usda' && query.trim().length >= 3,
  });

  const log = (input: { servingLabel: string; quantity: number; grams: number }) => {
    if (!picked) return;
    logFood({ date, slot, food: picked, ...input });
    setPicked(null);
    router.back();
  };

  const pickOnline = (result: LookupResult) => {
    addFood(result);
    setPicked(getFood(result.id) ?? null);
  };

  const activeQuery = onlineSource === 'off' ? offIndia : usda;
  const typed = query.trim();
  const showAddOwn = tab === 'search' && typed.length >= 2;
  // Right under "Nothing local matches" when search came up empty, otherwise at the bottom.
  const addOwn = showAddOwn ? (
    <Card>
      <Body>Can't find "{typed}"? Add it as your own food. Claude estimates the calories from the name, with a photo if you want to add one.</Body>
      <View style={{ height: space.sm }} />
      <Button variant="tonal" label={`Add "${typed}" with Claude`} onPress={() => router.push({ pathname: '/food/photo', params: { slot, date, name: typed } })} />
    </Card>
  ) : null;

  return (
    <>
      <Stack.Screen options={{ title: `Add to ${LOG_SLOT_LABELS[slot].toLowerCase()}` }} />
      <Screen edges={['bottom']}>
        <ConnectedButtonGroup options={TABS} value={tab} onChange={setTab} size="compact" fullWidth />
        <View style={{ height: space.md }} />
        {tab === 'search' ? (
          <TextInput
            value={query}
            onChangeText={(t) => {
              setQuery(t);
              setOnlineSource('none');
            }}
            placeholder="pesarattu, handvo, lobia, paneer, tempeh…"
            placeholderTextColor={colors.outline}
            autoFocus
            style={{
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
            }}
          />
        ) : null}
        <View style={{ marginBottom: space.sm }}>
          <Button variant="tonal" label="Estimate from a meal photo" onPress={() => router.push({ pathname: '/food/photo', params: { slot, date } })} />
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.md }}>
          <View style={{ flex: 1 }}>
            <Button variant="secondary" label="Scan barcode" onPress={() => router.push({ pathname: '/food/scan', params: { slot, date } })} />
          </View>
          <View style={{ flex: 1 }}>
            <Button variant="secondary" label="New recipe" onPress={() => router.push('/food/recipe')} />
          </View>
        </View>
        {tab === 'recent' ? (
          <View style={{ marginBottom: space.md }}>
            <Button
              variant="secondary"
              label={`Copy yesterday's ${LOG_SLOT_LABELS[slot].toLowerCase()}`}
              onPress={() => {
                copyYesterday(date, slot);
                router.back();
              }}
            />
          </View>
        ) : null}

        <M3Enter key={tab} index={0} direction="fade">
          {tab === 'combos' ? (
            <View style={{ gap: space.sm }}>
              <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.xs }}>
                <View style={{ flex: 1 }}>
                  <Button
                    variant="secondary"
                    label="+ New combo"
                    onPress={() => router.push({ pathname: '/food/combos', params: { slot, date, create: '1' } })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    variant="tonal"
                    label="Manage all"
                    onPress={() => router.push({ pathname: '/food/combos', params: { slot, date } })}
                  />
                </View>
              </View>
              {combos.length > 0 ? (
                <View style={{ gap: 3 }}>
                  {combos.map((combo, idx) => (
                    <M3Pressable
                      key={combo.id}
                      accessibilityRole="button"
                      onPress={() => setPickedCombo(combo)}
                      haptic="tap"
                      scaleTo={0.98}
                      style={[styles.comboRow, segmentedCorners(idx === 0, idx === combos.length - 1)]}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.comboName} numberOfLines={1}>
                          {combo.name}
                        </Text>
                        <Text style={styles.comboMeta} numberOfLines={1}>
                          {Math.round(combo.totals.kcal)} kcal · {Math.round(combo.totals.proteinG)}g P · {combo.items.length} item{combo.items.length === 1 ? '' : 's'}
                        </Text>
                      </View>
                      <M3Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Log ${combo.name} now`}
                        onPress={(e) => {
                          e.stopPropagation();
                          hapticSuccess();
                          logMealCombo({ comboId: combo.id, date, slot });
                          showSnackbar({ message: `Logged ${combo.name}.`, tone: 'accent' });
                          router.back();
                        }}
                        haptic="medium"
                        scaleTo={0.92}
                        style={styles.quickLogPill}
                      >
                        <Text style={styles.quickLogText}>Log</Text>
                      </M3Pressable>
                    </M3Pressable>
                  ))}
                </View>
              ) : (
                <Card tone="low">
                  <Body dim>
                    No saved plates yet. Save one after a Claude meal photo, tap "Save plate" on any meal in Food, or tap "+ New combo" above.
                  </Body>
                </Card>
              )}
            </View>
          ) : local.length > 0 ? (
            <RowGroup>
              {local.map((f) => (
                <RowLink key={f.id} label={f.name} value={`${Math.round(f.kcal100)} kcal · ${Math.round(f.protein100)}g P`} onPress={() => setPicked(f)} />
              ))}
            </RowGroup>
          ) : (
            <>
              <Body dim>{tab === 'search' ? 'Nothing local matches.' : 'Nothing here yet.'}</Body>
              {addOwn}
            </>
          )}
        </M3Enter>

        {tab === 'search' && query.trim().length >= 3 ? (
          <View style={{ marginTop: space.md, gap: space.sm }}>
            <SectionLabel>Online Indian & packaged lookup</SectionLabel>
            <Button variant="primary" label="Search Open Food Facts India (free)" onPress={() => setOnlineSource('off')} />
            {hasUsdaKey() ? (
              <Button variant="secondary" label="Search USDA FoodData Central" onPress={() => setOnlineSource('usda')} />
            ) : null}

            {onlineSource !== 'none' ? (
              activeQuery.isLoading ? (
                <View style={{ gap: space.xs }}>
                  <Body dim>Searching {onlineSource === 'off' ? 'Open Food Facts India' : 'USDA'}…</Body>
                  <SkeletonRowGroup count={4} />
                </View>
              ) : activeQuery.error ? (
                <Body dim>{(activeQuery.error as Error).message}</Body>
              ) : (activeQuery.data ?? []).length === 0 ? (
                <Body dim>No online matches for "{query.trim()}".</Body>
              ) : (
                <RowGroup>
                  {(activeQuery.data ?? []).map((r) => (
                    <RowLink key={r.id} label={r.name} value={`${Math.round(r.per100.kcal)} kcal · ${Math.round(r.per100.proteinG)}g P`} onPress={() => pickOnline(r)} />
                  ))}
                </RowGroup>
              )
            ) : null}
          </View>
        ) : null}

        {local.length > 0 && addOwn ? <View style={{ marginTop: space.md }}>{addOwn}</View> : null}

        <Text style={{ color: colors.onSurfaceVariant, fontSize: font.small, marginTop: space.md }}>
          Local Indian dishes follow INDB / IFCT 2017 estimates. Online picks are saved locally for offline use.
        </Text>
      </Screen>
      <PortionSheet food={picked} onLog={log} onClose={() => setPicked(null)} />
      <ComboLogSheet
        combo={pickedCombo}
        defaultSlot={slot}
        onLog={({ comboId, slot: targetSlot, items }) => {
          logMealCombo({ comboId, date, slot: targetSlot, items });
          setPickedCombo(null);
          router.back();
        }}
        onClose={() => setPickedCombo(null)}
      />
    </>
  );
}

const styles = themedStyles(() => ({
  comboRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 68,
  },
  comboName: { color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  comboMeta: { color: colors.onSurfaceVariant, fontSize: font.small - 1, ...typeface('body'), fontVariant: ['tabular-nums'] },
  quickLogPill: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  quickLogText: { color: colors.onPrimary, fontSize: font.small, ...typeface('bodyBold') },
}));
