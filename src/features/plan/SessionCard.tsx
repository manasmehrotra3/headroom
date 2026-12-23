/**
 * Material 3 Expressive Session Card with an attached SplitButton (`Start` | `▾`)
 * so starting a workout and moving/skipping it sit in one unified tactile control.
 */
import { useState } from 'react';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { isReserved } from '@/domain/plan/weekBuilder';
import { TUNABLES } from '@/config/tunables';
import { todayKey, WEEKDAY_LABELS, weekdayOf } from '@/domain/dates';
import type { PlannedSession } from '@/domain/plan/types';
import { beginWorkout } from '@/features/workout/startWorkout';
import { Badge, useBadgeLink } from '@/ui/SharedBadge';
import { todayWidget } from '@/domain/todayWidget';
import { Chip } from '@/ui/cards';
import { SplitButton } from '@/ui/expressive';
import { formatShortDate } from '@/ui/format';
import { ExpandIcon } from '@/ui/icons';
import { M3_LAYOUT, M3Expand, M3Pressable } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const STATUS_LABEL: Record<PlannedSession['status'], string> = {
  planned: '',
  done: 'Done',
  skipped: 'Skipped',
  sick: 'Sick day',
  travel: 'Travel',
  dropped: 'Dropped',
};

export function SessionCard({ session, isToday, onActions, featured = false, actualMin }: { featured?: boolean; actualMin?: number; session: PlannedSession; isToday: boolean; onActions: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const done = session.status === 'done';
  const missed = session.detail.kind !== 'rest' && session.status === 'planned' && session.date < todayKey() && !isToday;
  const inactive = session.status !== 'planned' || missed;
  const title = session.detail.kind === 'race' ? session.detail.race.name
    : todayWidget({ ...session, status: 'planned' }, null).title;
  const variant = session.variant === 'easy' ? 'easy version' : session.variant === 'deload' ? 'deload' : null;

  const { ref, navigate: openDetail } = useBadgeLink('session-' + session.id, () => {
    if (session.detail.kind === 'race') router.push({ pathname: '/insights/race', params: { raceId: session.detail.race.id } });
    else if (session.detail.kind === 'run') router.push(`/run/${session.id}`);
    else if (session.detail.kind === 'bike') router.push(`/ride/${session.id}`);
    else router.push(`/plan/${session.id}`);
  });

  const primary = () => {
    if (session.detail.kind === 'race') return openDetail();
    if (session.detail.kind === 'run' || session.detail.kind === 'bike') return openDetail();
    if (session.detail.kind === 'strength' || session.detail.kind === 'mobility') {
      const { workoutId } = beginWorkout(session.sessionType, session.variant, session.id);
      router.push(`/workout/${workoutId}`);
    } else if (session.detail.kind === 'swim') {
      openDetail();
    } else if (session.detail.kind === 'tennis') {
      router.push('/log/activity');
    }
  };

  const canStart = (!featured || isToday) && !inactive && session.sessionType !== 'rest';
  const canManage = session.status === 'planned' && session.date >= todayKey() && !isReserved(session);
  const startLabel = session.sessionType === 'race' ? 'Race plan' :
    session.detail.kind === 'run'
      ? 'View run'
      : session.detail.kind === 'bike'
        ? 'View ride'
        : session.detail.kind === 'swim'
          ? 'View swim'
          : session.detail.kind === 'tennis'
            ? 'Log tennis'
            : session.detail.kind === 'rest'
              ? ''
              : 'Start workout';

  const muted = inactive && !done;
  const ink = featured ? colors.onPrimaryContainer : colors.onSurface;
  const meta = featured ? colors.onPrimaryContainer : colors.onSurfaceVariant;
  const details = [
    done && actualMin != null ? actualMin + ' min logged' : null,
    session.targetMin > 0 ? session.targetMin + (done ? ' min planned' : ' min') : null,
    session.detail.kind === 'swim' ? session.detail.totalM.toLocaleString() + ' m' : null,
    variant, session.addOn && !done ? '+' + TUNABLES.plan.addOnMin + ' min core' : null,
    session.movedFrom ? 'From ' + WEEKDAY_LABELS[weekdayOf(session.movedFrom)] : null,
  ].filter(Boolean).join(' · ');
  const statusText = missed ? 'Not done' : STATUS_LABEL[session.status];
  const cardBg = featured ? colors.primaryContainer : isToday && !inactive ? colors.surfaceHigh : colors.surface;

  return (
    <Animated.View layout={M3_LAYOUT} style={[styles.card, { backgroundColor: cardBg }, isToday && !inactive && styles.todayCard, muted && styles.inactive]}>
      <M3Pressable
        onPress={openDetail}
        accessibilityRole="button"
        accessibilityLabel={`${title}: see the full plan`}
        haptic="tap"
        scaleTo={0.985}
        style={styles.body}
      >
        <View style={styles.row}>
          <Text style={[styles.day, { color: meta }]}>{isToday ? 'TODAY' : WEEKDAY_LABELS[weekdayOf(session.date)].toUpperCase()} · {formatShortDate(session.date).replace(/^\w+, /, '').toUpperCase()}</Text>
          {statusText ? <Chip label={done ? '✓ Completed' : statusText} tone={done ? 'accent' : missed ? 'warning' : 'neutral'} /> : null}
        </View>
        <View style={[styles.row, { paddingVertical: featured ? space.sm : space.xs }]}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.title, { color: ink }, featured && { fontSize: font.title + 3 }, muted && { textDecorationLine: 'line-through' }]}>{title}</Text>
            {details ? <Text style={[styles.meta, { color: meta }]}>{details}</Text> : null}
          </View>
          <View ref={ref} collapsable={false}><Badge name={session.detail.kind} size={featured ? 74 : 46} /></View>
        </View>
      </M3Pressable>
      {session.reason || session.detail.kind === 'run' || session.detail.kind === 'bike' || session.detail.kind === 'swim' ? (
        <>
          <M3Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
            style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Text style={[styles.more, { color: meta }]}>{expanded ? 'Hide details' : session.reason ? 'Why this session?' : 'Session details'}</Text>
            <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
              <ExpandIcon size={16} color={meta} />
            </View>
          </M3Pressable>
          {expanded ? <M3Expand style={{ gap: space.sm }}>
            {session.reason ? <Text style={[styles.meta, { color: meta }]}>{session.reason}</Text> : null}
            {session.detail.kind === 'run' || session.detail.kind === 'bike' || session.detail.kind === 'swim'
              ? <Text style={[styles.meta, { color: meta }]}>{session.detail.summary}</Text> : null}
          </M3Expand> : null}
        </>
      ) : null}

      <View style={styles.actions}>
        {canStart ? (
          <SplitButton
            label={startLabel}
            onPrimary={primary}
            onMenu={canManage ? onActions : undefined}
            tone={isToday ? 'primary' : 'tonal'}
            menuAccessibilityLabel="Move or skip session"
          />
        ) : featured && !isToday && !inactive ? (
          <SplitButton label="View plan" onPrimary={openDetail} onMenu={canManage ? onActions : undefined} menuAccessibilityLabel="Move or skip session" />
        ) : canManage ? (
          <M3Pressable onPress={onActions} haptic="tap" style={styles.tonalPill}>
            <Text style={styles.tonalPillText}>Move / skip…</Text>
          </M3Pressable>
        ) : null}

        {session.status === 'done' && (session.detail.kind === 'run' || session.detail.kind === 'bike') ? (
          <M3Pressable
            onPress={openDetail}
            haptic="tap"
            style={styles.tonalPill}
          >
            <Text style={styles.tonalPillText}>Planned vs actual</Text>
          </M3Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = themedStyles(() => ({
  card: {
    borderRadius: radius.xl,
    padding: space.lg,
    marginBottom: space.md,
    gap: space.xs,
  },
  todayCard: {
    borderWidth: 1.5,
    borderColor: colors.primaryContainer,
  },
  body: { gap: 5 },
  more: { flexShrink: 1, fontSize: font.caption + 1, ...typeface('bodyMedium') },
  inactive: { opacity: 0.68 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  day: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('label'), letterSpacing: 0.8 },
  title: { color: colors.onSurface, fontSize: font.large + 2, ...typeface('title'), letterSpacing: -0.2 },
  meta: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), lineHeight: 19 },
  actions: { marginTop: space.sm, gap: space.sm },
  tonalPill: {
    minHeight: 46,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.secondaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tonalPillText: { color: colors.onSecondaryContainer, fontSize: font.body, ...typeface('bodyBold') },
}));
