import { inArray } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { TUNABLES } from '@/config/tunables';
import { db } from '@/db/client';
import { syncState } from '@/db/schema';
import { todayKey } from '@/domain/dates';
import { AUTO_BACKUP_SUPPORTED, backUpNow, chooseBackupFolder, turnOffAutoBackup } from '@/sync/autoBackup';
import { exportBackup, importBackup } from '@/sync/backup';
import { AUTO_BACKUP_KEYS } from '@/sync/backupKeys';
import { Body, Button, Card, Screen, SectionLabel, Title, WarningList } from '@/ui/components';
import { formatClock, formatShortDate } from '@/ui/format';

export default function BackupScreen() {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const doExport = async () => {
    setBusy(true);
    try {
      await exportBackup();
      setStatus('Backup created. Save it somewhere safe (Drive, email to yourself…).');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const doImport = () =>
    Alert.alert('Replace all data?', 'Everything currently in the app is replaced by the backup. Export first if unsure.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Import',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          const result = await importBackup();
          setStatus(result.message);
          setBusy(false);
        },
      },
    ]);

  return (
    <>
      <Stack.Screen options={{ title: 'Backup & restore' }} />
      <Screen edges={['bottom']}>
        <Title subtitle="All your data lives only on this phone. Keep a backup before big updates or a new phone.">Backup</Title>
        {AUTO_BACKUP_SUPPORTED ? <AutomaticBackup /> : null}
        <SectionLabel>Export</SectionLabel>
        <Card>
          <Body dim>Creates one JSON file with every table: profile, workouts, activities, sleep, food logs, plans. Progress photos are not included; they stay in the phone's app folder.</Body>
          <Button label={busy ? 'Working…' : 'Export backup'} onPress={() => void doExport()} disabled={busy} />
        </Card>
        <SectionLabel>Restore</SectionLabel>
        <Card>
          <Body dim>Pick a backup file. The app's current data is replaced.</Body>
          <Button variant="danger" label="Import backup…" onPress={doImport} disabled={busy} />
        </Card>
        {status ? <Body>{status}</Body> : null}
      </Screen>
    </>
  );
}

/** "Downloads/Headroom" out of the encoded address Android gives a picked folder. */
function folderName(uri: string): string {
  return decodeURIComponent(uri).replace(/\/+$/, '').split(':').at(-1) || 'Phone storage';
}

function AutomaticBackup() {
  const { data: rows } = useLiveQuery(db.select().from(syncState).where(inArray(syncState.key, Object.values(AUTO_BACKUP_KEYS))));
  const value = (key: string) => rows.find((r) => r.key === key)?.value || null;
  const folder = value(AUTO_BACKUP_KEYS.folder);
  const lastMs = value(AUTO_BACKUP_KEYS.last);
  const error = value(AUTO_BACKUP_KEYS.error);
  const last = lastMs ? new Date(Number(lastMs)) : null;

  const choose = () =>
    void chooseBackupFolder().then(
      (result) => (result && !result.ok ? Alert.alert('Backup failed', result.message) : undefined),
      (e: unknown) => Alert.alert("Couldn't open that folder", e instanceof Error ? e.message : String(e)),
    );
  const now = () => {
    const result = backUpNow();
    Alert.alert(result.ok ? 'Backed up' : 'Backup failed', result.ok ? undefined : result.message);
  };

  return (
    <>
      <SectionLabel>Automatic</SectionLabel>
      <Card>
        {folder ? (
          <>
            <Body>On, daily to {folderName(folder)}</Body>
            <Body dim>{last ? `Last backup ${formatShortDate(todayKey(last))}, ${formatClock(last)}` : 'No backup made yet.'}</Body>
            {error ? <WarningList warnings={[`The last backup failed. ${error} Tap Change folder to pick one again.`]} /> : null}
            <Button label="Back up now" onPress={now} />
            <Button variant="secondary" label="Change folder" onPress={choose} />
            <Button variant="secondary" label="Turn off" onPress={turnOffAutoBackup} />
          </>
        ) : (
          <>
            <Body dim>Saves a backup every day and keeps the last {TUNABLES.backup.keepDays}. Android asks you to pick a folder; make a new one, such as Documents/Headroom.</Body>
            <Button label="Choose a folder" onPress={choose} />
          </>
        )}
        <Body dim>A folder on this phone survives uninstalling the app, but not losing the phone. For that, use Export below to put a copy in Drive now and then, or pick a folder that another app syncs.</Body>
      </Card>
    </>
  );
}
