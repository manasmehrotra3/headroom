import { Text, View } from 'react-native';

import { weekDates, WEEKDAY_LABELS, weekdayOf } from '@/domain/dates';
import type { PlannedSession } from '@/domain/plan/types';
import { CheckIcon, SESSION_KIND_ICONS } from '@/ui/icons';
import { M3Pressable } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';
import { shortSessionTitle } from './WeekList';

export function WeekStrip({ sessions, start, selected, today, onSelect }: {
  sessions: PlannedSession[]; start: string; selected: string; today: string; onSelect: (date: string) => void;
}) {
  const workouts = sessions.filter((s) => s.detail.kind !== 'rest');
  const done = workouts.filter((s) => s.status === 'done').length;
  return (
    <View style={styles.wrap}>
      <View style={styles.top}>
        <Text style={styles.h}>This week</Text>
        <Text style={styles.sub}>{done} of {workouts.length} complete</Text>
      </View>
      <View style={styles.days}>
        {weekDates(start).map((date) => {
          const s = sessions.find((v) => v.date === date);
          const active = selected === date;
          const weekday = WEEKDAY_LABELS[weekdayOf(date)];
          const complete = s?.status === 'done';
          const Icon = complete ? CheckIcon : SESSION_KIND_ICONS[s?.detail.kind ?? 'rest'];
          const ink = active ? colors.onPrimary : date === today ? colors.primary : colors.onSurface;
          return (
            <M3Pressable key={date} onPress={() => onSelect(date)} haptic="select" accessibilityRole="button"
              accessibilityLabel={[weekday, date === today ? 'Today' : date, s && shortSessionTitle(s), s?.status].filter(Boolean).join(', ')}
              accessibilityState={{ selected: active }} morphRadius={{ rest: active ? radius.pill : radius.md, pressed: radius.sm }}
              style={[styles.day, active && { backgroundColor: colors.primary }, !active && date === today && { backgroundColor: colors.primaryContainer }]}>
              <Text style={[styles.sub, { color: ink }]}>{weekday.slice(0, 1)}</Text>
              <Text style={[styles.h, { color: ink }]}>{Number(date.slice(-2))}</Text>
              <Icon size={17} color={active ? ink : complete ? colors.success : colors.onSurfaceVariant} />
            </M3Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  wrap: { marginBottom: space.lg, gap: space.sm },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  h: { color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  sub: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('bodyMedium') },
  days: { flexDirection: 'row', gap: 4 },
  day: { flex: 1, alignItems: 'center', paddingVertical: space.sm, gap: 3, backgroundColor: colors.surfaceHigh },
}));
