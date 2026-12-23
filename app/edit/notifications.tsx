import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, Text } from 'react-native';

import { loadSettings, saveNotificationTime } from '@/db/repos/profileRepo';
import { db } from '@/db/client';
import { settings } from '@/db/schema';
import { M3Expand, hapticSuccess } from '@/ui/motion';
import { setSyncValue } from '@/sync/syncService';
import { SCHEDULE_START, SNAPSHOT, prepareDueReview } from '@/sync/weeklyReview';
import { WEEKDAYS, WEEKDAY_LABELS, todayKey, formatTimeOfDay, formatTimeOfDay12h, parseTimeOfDay } from '@/domain/dates';
import { EditScreen } from '@/features/settings/EditScreen';
import { eveningPreviewLine, morningDigestLine, scheduleDailyNotifications } from '@/sync/digest';
import { ensureNotificationPermission } from '@/sync/notifications';
import { Body, Field, Chips, SectionLabel, Stepper } from '@/ui/components';
import { colors, font } from '@/ui/theme';
import { eq } from 'drizzle-orm';

const ON_OFF = [
  { id: 'on', label: 'On' },
  { id: 'off', label: 'Off' },
] as const;

export default function NotificationSettings() {
  const [current] = useState(loadSettings);
  const [morning, setMorning] = useState(parseTimeOfDay(current.notificationTime) ?? 390);
  const [eveningOn, setEveningOn] = useState(current.eveningPreviewTime !== '');
  const [evening, setEvening] = useState(parseTimeOfDay(current.eveningPreviewTime) ?? 20 * 60);
  const [enabled, setEnabled] = useState(current.weeklyReviewEnabled);
  const [dashboard, setDashboard] = useState(current.raceDashboard);
  const [day, setDay] = useState(current.weeklyReviewDay);
  const [time, setTime] = useState(current.weeklyReviewTime);
  const [granted, setGranted] = useState<boolean | null>(null);

  const save = async () => {
    const minutes = parseTimeOfDay(time);
    if (enabled && minutes === null) return Alert.alert('Check the review time', 'Use a local time from 00:00 through 23:59.');
    const reviewTime = formatTimeOfDay(minutes ?? 1080);
    if (enabled !== current.weeklyReviewEnabled || day !== current.weeklyReviewDay || reviewTime !== current.weeklyReviewTime) {
      const now = new Date();
      setSyncValue(SCHEDULE_START, todayKey(now) + 'T' + formatTimeOfDay(now.getHours() * 60 + now.getMinutes()));
      setSyncValue(SNAPSHOT, '');
      setSyncValue('weeklyReviewPrepared', '');
    }
    saveNotificationTime(formatTimeOfDay(morning));
    db.update(settings).set({ weeklyReviewEnabled: enabled, weeklyReviewTime: reviewTime, weeklyReviewDay: day, raceDashboard: dashboard, eveningPreviewTime: eveningOn ? formatTimeOfDay(evening) : '' }).where(eq(settings.id, 1)).run();
    prepareDueReview();
    try {
      const ok = await ensureNotificationPermission();
      setGranted(ok);
      await scheduleDailyNotifications();
      hapticSuccess();
      if (!ok) {
        Alert.alert('Preferences saved', 'Reviews are available in Progress. Enable notifications in system settings for reminders.');
      }
      router.back();
    } catch {
      Alert.alert('Could not schedule notifications', 'Your preferences were saved. Check notification permissions and try again.');
    }
  };

  return (
    <EditScreen title="Coaching & notifications" onSave={() => void save()}>
      <SectionLabel>Race readiness dashboard</SectionLabel>
      <Chips options={ON_OFF} selected={[dashboard ? 'on' : 'off']} onToggle={(id) => setDashboard(id === 'on')} />
      <Body dim>See recent training and your next focus in Train when you have a race booked.</Body>
      <SectionLabel>Weekly review</SectionLabel>
      <Chips options={ON_OFF} selected={[enabled ? 'on' : 'off']} onToggle={(id) => setEnabled(id === 'on')} />
      {enabled ? <M3Expand>
        <Chips options={WEEKDAYS.map((id) => ({ id, label: WEEKDAY_LABELS[id].slice(0, 3) }))} selected={[day]} onToggle={setDay} />
        <Field label="Local time (24 hour)" value={time} onChangeText={setTime} placeholder="18:00"
          hint={parseTimeOfDay(time) === null ? 'Use HH:MM' : 'Every ' + WEEKDAY_LABELS[day] + ' at ' + formatTimeOfDay12h(parseTimeOfDay(time)!)} />
        <Body dim>You’ll get a reminder. If your phone pauses background work, the review is prepared when you open Headroom. Changes need your approval.</Body>
      </M3Expand> : <Body dim>Open a review manually any time from Progress.</Body>}
      <SectionLabel>Morning digest</SectionLabel>
      <Stepper label="Time" value={morning} step={15} min={4 * 60} max={11 * 60} format={formatTimeOfDay12h} onChange={setMorning} />
      <Body dim>Today it would say:</Body>
      <Text style={{ color: colors.text, fontSize: font.body, marginBottom: 12 }}>{morningDigestLine()}</Text>

      <SectionLabel>Evening preview of tomorrow</SectionLabel>
      <Chips options={ON_OFF} selected={[eveningOn ? 'on' : 'off']} onToggle={(id) => setEveningOn(id === 'on')} />
      {eveningOn ? <Stepper label="Time" value={evening} step={15} min={17 * 60} max={23 * 60} format={formatTimeOfDay12h} onChange={setEvening} /> : null}
      <Body dim>Tonight it would say:</Body>
      <Text style={{ color: colors.text, fontSize: font.body }}>{eveningPreviewLine()}</Text>
      {granted === false ? <Text style={{ color: colors.warning, fontSize: font.body }}>Notifications are blocked for this app in system settings.</Text> : null}
    </EditScreen>
  );
}
