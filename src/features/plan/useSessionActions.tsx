import { useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { markSessionDay, moveSessionTo, sessionOnDate } from '@/db/repos/planRepo';
import { todayKey, WEEKDAY_LABELS, weekdayOf, type DateKey } from '@/domain/dates';
import type { PlannedSession } from '@/domain/plan/types';
import { isReserved } from '@/domain/plan/weekBuilder';
import { Body, Button } from '@/ui/components';
import { segmentedCorners } from '@/ui/expressive';
import { M3Expand, M3Pressable, M3Sheet } from '@/ui/motion';
import { showSnackbar } from '@/ui/Snackbar';
import { colors, font, radius, space, TAP_MIN, themedStyles, typeface } from '@/ui/theme';

export function useSessionActions(sessions: PlannedSession[]) {
  const today = todayKey();
  const { height } = useWindowDimensions();
  const [actionsFor, setActionsFor] = useState<PlannedSession | null>(null);
  const [sheetSession, setSheetSession] = useState<PlannedSession | null>(null);
  const [moving, setMoving] = useState(false);
  const openActions = (session: PlannedSession) => {
    setMoving(false);
    setSheetSession(session);
    setActionsFor(session);
  };

  const closeActions = () => {
    setActionsFor(null);
    setMoving(false);
  };

  const canChange = (date: DateKey) => {
    const live = sessionOnDate(date);
    const expected = actionsFor?.date === date ? actionsFor : sessions.find((s) => s.date === date);
    if (live && live.status === 'planned' && !isReserved(live) && date >= todayKey() &&
        expected && expected.id === live.id && expected.sessionType === live.sessionType) return true;
    closeActions();
    showSnackbar({ message: 'The plan changed. Check the updated session.' });
    return false;
  };
  const act = (status: 'sick' | 'travel' | 'skipped') => {
    if (!actionsFor || !canChange(actionsFor.date)) return;
    const dayLabel = WEEKDAY_LABELS[weekdayOf(actionsFor.date)];
    markSessionDay(actionsFor.date, status);
    setActionsFor(null);
    const label = status === 'skipped' ? 'skipped' : status === 'sick' ? 'sick day' : 'travel day';
    showSnackbar({ message: `Marked ${dayLabel} as ${label}.` });
  };
  const move = (toDate: DateKey) => {
    if (!actionsFor || !canChange(actionsFor.date)) return;
    if (!canChange(toDate)) return;
    const fromLabel = WEEKDAY_LABELS[weekdayOf(actionsFor.date)];
    const toLabel = WEEKDAY_LABELS[weekdayOf(toDate)];
    moveSessionTo(actionsFor.date, toDate);
    setActionsFor(null);
    setMoving(false);
    showSnackbar({ message: `Swapped ${fromLabel} with ${toLabel}.`, tone: 'accent' });
  };

  const activeSheet = actionsFor ?? sheetSession;
  const swappableDays = activeSheet
    ? sessions.filter((s) => !isReserved(s) && s.date !== activeSheet.date && s.status === 'planned' && s.date >= today)
    : [];

  const sheet = (
      <M3Sheet visible={actionsFor !== null} onClose={closeActions}>
        {activeSheet ? (
          <ScrollView style={{ maxHeight: height * 0.72 }} contentContainerStyle={{ gap: space.md }}>
            <Text style={styles.sheetTitle}>
              {WEEKDAY_LABELS[weekdayOf(activeSheet.date)]}: {activeSheet.detail.kind === 'run' ? activeSheet.detail.title : activeSheet.sessionType.replace('_', ' ')}
            </Text>
            {moving ? (
              <M3Expand key="move-step" style={{ gap: space.md }}>
                <Body dim>{swappableDays.length ? 'Swap with which day?' : 'No other day is available this week.'}</Body>
                <View style={styles.segStack}>
                  {swappableDays.map((s, i) => (
                    <M3Pressable
                      key={s.date}
                      onPress={() => move(s.date)}
                      haptic="select"
                      style={[styles.option, segmentedCorners(i === 0, i === swappableDays.length - 1)]}
                    >
                      <Text style={styles.optionText}>
                        {WEEKDAY_LABELS[weekdayOf(s.date)]} · {s.detail.kind === 'run' ? s.detail.title : s.sessionType.replace('_', ' ')}
                      </Text>
                    </M3Pressable>
                  ))}
                </View>
                <Button variant="secondary" label="Back" onPress={() => setMoving(false)} />
              </M3Expand>
            ) : (
              <M3Expand key="main-step" style={{ gap: space.md }}>
                <View style={styles.segStack}>
                  {[
                    { label: 'Move to another day', onPress: () => setMoving(true) },
                    { label: 'Skip it (nothing moves)', onPress: () => act('skipped') },
                    { label: 'Sick day (re-place + next day easy)', onPress: () => act('sick') },
                    { label: 'Travel day (re-place if a free day fits)', onPress: () => act('travel') },
                  ].map((item, i, all) => (
                    <M3Pressable
                      key={item.label}
                      onPress={item.onPress}
                      haptic="tap"
                      style={[styles.option, segmentedCorners(i === 0, i === all.length - 1)]}
                    >
                      <Text style={styles.optionText}>{item.label}</Text>
                    </M3Pressable>
                  ))}
                </View>
                <Button variant="secondary" label="Cancel" onPress={closeActions} />
              </M3Expand>
            )}
          </ScrollView>
        ) : null}
      </M3Sheet>

  );
  return { openActions, sheet };
}

const styles = themedStyles(() => ({
  sheetTitle: { color: colors.onSurface, fontSize: font.large, ...typeface('title'), textTransform: 'capitalize' },
  segStack: { gap: 3 },
  option: {
    minHeight: TAP_MIN,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    backgroundColor: colors.surface,
  },
  optionText: { color: colors.onSurface, fontSize: font.body, ...typeface('bodyMedium') },
}));
