import * as DocumentPicker from 'expo-document-picker';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { upsertActivity } from '@/db/repos/activityRepo';
import { ACTIVITY_TYPES, type ActivityType } from '@/db/schema';
import { linkActivitiesToSessions, refreshWeek, adjustToday } from '@/db/repos/planRepo';
import { startOfWeek, addDays, todayKey } from '@/domain/dates';
import { milesToMeters } from '@/domain/units';
import { checkPostSyncCelebrations } from '@/sync/celebrationEngine';
import { importFitFromUri } from '@/sync/fitSync';
import { dedupeRange, recomputeRange } from '@/sync/syncService';
import { publishWidget } from '@/sync/widget';
import { Body, Button, Card, Chips, Screen, SectionLabel, Stepper, Title } from '@/ui/components';
import { ConnectedButtonGroup } from '@/ui/expressive';
import { NumberField } from '@/ui/fields';
import { formatShortDate } from '@/ui/format';
import { M3Enter, hapticSuccess } from '@/ui/motion';
import { space } from '@/ui/theme';

const TYPE_LABELS: Record<ActivityType, string> = { run: 'Run', tennis: 'Tennis', strength: 'Strength', walk: 'Walk', yoga: 'Yoga', cycling: 'Ride', swim: 'Swim', other: 'Other' };
const TYPE_OPTIONS = ACTIVITY_TYPES.map((id) => ({ id, label: TYPE_LABELS[id] }));
const RPE_OPTIONS = [2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ id: String(n), label: String(n) }));
const FORMAT = [
  { id: 'singles', label: 'Singles' },
  { id: 'doubles', label: 'Doubles' },
] as const;

/** Manual log for anything the watch didn't record, plus direct `.fit` / `.zip` file import. */
export default function LogActivity() {
  const today = todayKey();
  const [type, setType] = useState<ActivityType>('tennis');
  const [date, setDate] = useState(today);
  const [minutes, setMinutes] = useState(60);
  const [rpe, setRpe] = useState(6);
  const [format, setFormat] = useState<'singles' | 'doubles'>('singles');
  const [miles, setMiles] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);

  const dateOptions = [0, -1, -2].map((offset) => ({ id: addDays(today, offset), label: offset === 0 ? 'Today' : formatShortDate(addDays(today, offset)) }));

  const save = () => {
    const startedAt = new Date(`${date}T12:00:00`);
    const endedAt = new Date(startedAt.getTime() + minutes * 60000);
    upsertActivity({
      source: 'manual',
      type,
      title: type === 'tennis' ? `Tennis (${format})` : TYPE_LABELS[type],
      startedAt,
      endedAt,
      rpe,
      rpeEstimated: false,
      distanceM: (type === 'run' || type === 'cycling' || type === 'swim') && miles ? milesToMeters(miles) : null,
      tennisFormat: type === 'tennis' ? format : null,
    });
    dedupeRange(date, date);
    recomputeRange(date, today);
    linkActivitiesToSessions(date, today);
    refreshWeek(startOfWeek(today), today);
    adjustToday(today);
    publishWidget();
    hapticSuccess();
    router.back();
    checkPostSyncCelebrations(today);
  };

  const importFit = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, type: '*/*' });
    if (picked.canceled || !picked.assets[0]) return;
    setImporting(true);
    const res = await importFitFromUri(picked.assets[0].uri);
    setImporting(false);
    if (res.ok && res.activityId) {
      publishWidget();
      hapticSuccess();
      router.replace(`/activity/${res.activityId}`);
      checkPostSyncCelebrations(today);
    } else {
      Alert.alert('Could not import FIT file', res.message);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Log activity' }} />
      <Screen edges={['bottom']} footer={<Button label="Save" onPress={save} />}>
        <Title subtitle="Counts toward training load like everything else.">Log an activity</Title>

        <M3Enter index={0}>
          <Card tone="tertiary">
            <Body>Have a Garmin .fit or .zip export? Import it directly for laps, HR zones and charts.</Body>
            <Button variant="primary" label={importing ? 'Importing…' : 'Import .fit / .zip file'} disabled={importing} onPress={() => void importFit()} />
          </Card>
        </M3Enter>

        <SectionLabel>What</SectionLabel>
        <Chips options={TYPE_OPTIONS} selected={[type]} onToggle={setType} />

        <SectionLabel>When</SectionLabel>
        <ConnectedButtonGroup options={dateOptions} value={date} onChange={setDate} size="compact" />

        <SectionLabel>Details</SectionLabel>
        <Stepper label="Duration" value={minutes} step={5} min={5} max={300} format={(v) => `${v} min`} onChange={setMinutes} />
        {type === 'tennis' ? (
          <View style={{ marginBottom: space.md }}>
            <ConnectedButtonGroup options={FORMAT} value={format} onChange={setFormat} size="large" />
          </View>
        ) : null}
        {type === 'run' || type === 'cycling' || type === 'swim' ? <NumberField decimal label="Distance (miles, optional)" value={miles} onChange={setMiles} /> : null}

        <SectionLabel>How hard (RPE)</SectionLabel>
        <ConnectedButtonGroup options={RPE_OPTIONS} value={String(rpe)} onChange={(id) => setRpe(Number(id))} size="compact" />
        <View style={{ height: space.sm }} />
        <Body dim>3 = easy chat pace · 5 = moderate · 7 = hard · 9 = near maximal</Body>
      </Screen>
    </>
  );
}
