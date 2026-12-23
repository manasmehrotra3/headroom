import { and, desc, gte, lt } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { db } from '@/db/client';
import { dayTargets } from '@/db/repos/nutritionRepo';
import { foodLogs, nutritionTargets, plannedSessions } from '@/db/schema';
import { useDbValue } from '@/db/useDbValue';
import { SegmentedControl } from '@/ui/cards';
import { addDays, startOfYear, todayKey } from '@/domain/dates';
import { averageOfLoggedDays, groupLogsByDay } from '@/domain/nutrition/history';
import { LOG_SLOTS, LOG_SLOT_LABELS } from '@/domain/nutrition/types';
import { Body, Card, Screen, SectionLabel } from '@/ui/components';
import { formatShortDate } from '@/ui/format';
import { M3Enter, M3Pressable } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

/** How far back the list goes. */
const HISTORY_DAYS = 90;

/** Past days' food: calories, protein and the other macros against that day's targets, with what was eaten. */
export default function FoodHistoryScreen() {
  const today = todayKey();
  const params = useLocalSearchParams<{ range?: string }>();
  const [range, setRange] = useState<'90' | 'YTD'>(params.range === 'YTD' ? 'YTD' : '90');
  const from = range === 'YTD' ? startOfYear(today) : addDays(today, -HISTORY_DAYS);
  const { data: logs } = useLiveQuery(
    db
      .select()
      .from(foodLogs)
      .where(and(lt(foodLogs.date, today), gte(foodLogs.date, from)))
      .orderBy(desc(foodLogs.date), foodLogs.loggedAt),
    [today, from],
  );
  // dayTargets reads both tables, so their stamps keep the targets fresh (see useDbValue).
  const { updatedAt: targetsAt } = useLiveQuery(db.select({ id: nutritionTargets.id }).from(nutritionTargets));
  const { updatedAt: sessionsAt } = useLiveQuery(db.select({ id: plannedSessions.id }).from(plannedSessions).where(lt(plannedSessions.date, today)), [today]);

  const days = groupLogsByDay(logs);
  const datesKey = days.map((d) => d.date).join(',');
  const targets = useDbValue(() => new Map(days.map((d) => [d.date, dayTargets(d.date)])), [datesKey, targetsAt, sessionsAt]);

  const lastWeek = days.filter((d) => d.date >= addDays(today, -7));
  const weekAvg = averageOfLoggedDays(lastWeek);
  const [open, setOpen] = useState<string | null>(null);

  return (
    <>
      <Stack.Screen options={{ title: 'Past days' }} />
      <Screen edges={['bottom']}>
        <SegmentedControl options={[{ id: '90', label: '90 days' }, { id: 'YTD', label: 'YTD' }]} value={range} onChange={setRange} />
        {weekAvg ? (
          <Card tone="high">
            <Text style={styles.summaryLabel}>LAST 7 DAYS · {lastWeek.length} LOGGED</Text>
            <View style={styles.summaryRow}>
              <Stat value={Math.round(weekAvg.kcal).toLocaleString()} unit="kcal / day" />
              <Stat value={String(Math.round(weekAvg.proteinG))} unit="g protein / day" />
            </View>
            <Body dim>Averaged over the days with food logged.</Body>
          </Card>
        ) : null}

        {days.length === 0 ? <Body dim>Nothing logged before today in this range.</Body> : null}

        {days.map((day, idx) => {
          const t = targets.get(day.date) ?? null;
          const expanded = open === day.date;
          return (
            <M3Enter key={day.date} index={Math.min(idx, 6)}>
              {idx === 0 || day.date.slice(0, 7) !== days[idx - 1].date.slice(0, 7) ? <SectionLabel>{monthLabel(day.date)}</SectionLabel> : null}
              <M3Pressable
                accessibilityRole="button"
                accessibilityLabel={`${formatShortDate(day.date)}, ${Math.round(day.totals.kcal)} calories. ${expanded ? 'Hide' : 'Show'} meals`}
                onPress={() => setOpen(expanded ? null : day.date)}
                haptic="tap"
                scaleTo={0.98}
              >
                <Card>
                  <View style={styles.dayHeader}>
                    <Text style={styles.dayTitle}>{formatShortDate(day.date)}</Text>
                    <Text style={styles.chevron}>{expanded ? '▴' : '▾'}</Text>
                  </View>
                  <Meter label="Calories" value={day.totals.kcal} target={t?.kcal} unit="kcal" color={colors.primary} />
                  <Meter label="Protein" value={day.totals.proteinG} target={t?.proteinG} unit="g" color={colors.tertiary} />
                  <View style={styles.chipsRow}>
                    <MacroChip text={`Carbs ${Math.round(day.totals.carbsG)}${t ? `/${Math.round(t.carbsG)}` : ''}g`} />
                    <MacroChip text={`Fat ${Math.round(day.totals.fatG)}${t ? `/${Math.round(t.fatG)}` : ''}g`} />
                    <MacroChip text={`Fibre ${Math.round(day.totals.fiberG)}g`} />
                  </View>
                  {expanded
                    ? LOG_SLOTS.map((slot) => {
                        const entries = day.entries.filter((e) => e.slot === slot);
                        if (entries.length === 0) return null;
                        return (
                          <View key={slot} style={{ gap: 6 }}>
                            <Text style={styles.slotLabel}>{LOG_SLOT_LABELS[slot].toUpperCase()}</Text>
                            {entries.map((e) => (
                              <View key={e.id} style={styles.entry}>
                                <Text style={styles.entryName} numberOfLines={1}>
                                  {e.foodName}
                                </Text>
                                <Text style={styles.entryMeta}>
                                  {e.servingLabel} · {Math.round(e.kcal)} kcal · {Math.round(e.proteinG)} g P
                                </Text>
                              </View>
                            ))}
                          </View>
                        );
                      })
                    : null}
                </Card>
              </M3Pressable>
            </M3Enter>
          );
        })}
      </Screen>
    </>
  );
}

function monthLabel(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function Stat({ value, unit }: { value: string; unit: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statUnit}>{unit}</Text>
    </View>
  );
}

function Meter({ label, value, target, unit, color }: { label: string; value: number; target?: number; unit: string; color: string }) {
  const ratio = target && target > 0 ? value / target : 0;
  const over = ratio > 1.1;
  return (
    <View style={{ gap: 5 }}>
      <View style={styles.meterRow}>
        <Text style={styles.meterLabel}>{label}</Text>
        <Text style={styles.meterValue}>
          {Math.round(value).toLocaleString()}
          {target ? ` / ${Math.round(target).toLocaleString()}` : ''} {unit}
        </Text>
      </View>
      {target ? (
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.min(ratio, 1) * 100}%`, backgroundColor: over ? colors.warning : color }]} />
        </View>
      ) : null}
    </View>
  );
}

function MacroChip({ text }: { text: string }) {
  return (
    <View style={styles.chip}>
      <Text style={styles.chipText}>{text}</Text>
    </View>
  );
}

const styles = themedStyles(() => ({
  summaryLabel: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('label'), letterSpacing: 1 },
  summaryRow: { flexDirection: 'row', gap: space.md },
  statValue: { color: colors.onSurface, fontSize: font.title + 4, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  statUnit: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body') },
  dayHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dayTitle: { color: colors.onSurface, fontSize: font.body + 1, ...typeface('heading') },
  chevron: { color: colors.onSurfaceVariant, fontSize: font.body },
  meterRow: { flexDirection: 'row', justifyContent: 'space-between' },
  meterLabel: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body') },
  meterValue: { color: colors.onSurface, fontSize: font.small, ...typeface('bodyMedium'), fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceHighest, overflow: 'hidden' },
  fill: { height: 6, borderRadius: radius.pill },
  chipsRow: { flexDirection: 'row', gap: space.sm },
  chip: { flex: 1, backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 8, alignItems: 'center' },
  chipText: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('label'), fontVariant: ['tabular-nums'] },
  slotLabel: { color: colors.primary, fontSize: font.caption + 1, ...typeface('label'), letterSpacing: 1, marginTop: space.xs },
  entry: { backgroundColor: colors.surfaceLow, borderRadius: radius.md, paddingVertical: space.sm, paddingHorizontal: space.md },
  entryName: { color: colors.onSurface, fontSize: font.body, ...typeface('bodyMedium') },
  entryMeta: { color: colors.onSurfaceVariant, fontSize: font.small - 1, ...typeface('body'), marginTop: 2 },
}));
