/**
 * JSON export / import of every table, for backups and moving to a new phone.
 * The export is a plain file you can keep anywhere; import replaces the current data.
 */
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { db, sqlite } from '@/db/client';
import { todayKey } from '@/domain/dates';

import { AUTO_BACKUP_KEYS } from './backupKeys';
import { BACKUP_TABLES } from './backupTables';

const TABLES = BACKUP_TABLES;

export interface Backup {
  /** 'fitness' is the old marker, kept so exports made before the app was renamed still import. */
  app: 'headroom' | 'fitness';
  version: 1;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
}

/** Dates are stored as epoch ms in SQLite; read the raw rows so the JSON round-trips exactly. */
export function buildBackup(): Backup {
  const tables: Backup['tables'] = {};
  for (const name of Object.keys(TABLES)) tables[name] = sqlite.getAllSync(`SELECT * FROM ${name}`) as Record<string, unknown>[];
  return { app: 'headroom', version: 1, exportedAt: new Date().toISOString(), tables };
}

/** Writes the backup to a file and opens the share sheet (Drive, email, Files…). */
export async function exportBackup(): Promise<string> {
  const backup = buildBackup();
  const uri = `${FileSystem.cacheDirectory}headroom-backup-${todayKey()}.json`;
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(backup));
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/json', dialogTitle: 'Save your Headroom backup' });
  return uri;
}

/** Picks a backup file and replaces every table with its contents. Photos are not included. */
export async function importBackup(): Promise<{ ok: boolean; message: string }> {
  const picked = await DocumentPicker.getDocumentAsync({ type: ['application/json', '*/*'], copyToCacheDirectory: true });
  if (picked.canceled || !picked.assets[0]) return { ok: false, message: 'Cancelled.' };
  const text = await FileSystem.readAsStringAsync(picked.assets[0].uri);
  let backup: Backup;
  try {
    backup = JSON.parse(text) as Backup;
  } catch {
    return { ok: false, message: 'That file is not valid JSON.' };
  }
  if ((backup.app !== 'headroom' && backup.app !== 'fitness') || !backup.tables) return { ok: false, message: 'That file is not a Headroom backup.' };

  let rows = 0;
  const phoneKeys = Object.values(AUTO_BACKUP_KEYS);
  const marks = phoneKeys.map(() => '?').join(', ');
  sqlite.withTransactionSync(() => {
    // The backup folder belongs to this phone; the file may come from another one.
    const keep = sqlite.getAllSync<{ key: string; value: string }>(`SELECT key, value FROM sync_state WHERE key IN (${marks})`, phoneKeys);
    for (const name of Object.keys(TABLES)) {
      const data = backup.tables[name];
      if (!data) continue;
      sqlite.runSync(`DELETE FROM ${name}`);
      for (const row of data) {
        const columns = Object.keys(row);
        if (columns.length === 0) continue;
        sqlite.runSync(
          `INSERT INTO ${name} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
          columns.map((c) => row[c] as string | number | null),
        );
        rows += 1;
      }
    }
    sqlite.runSync(`DELETE FROM sync_state WHERE key IN (${marks})`, phoneKeys);
    for (const row of keep) sqlite.runSync('INSERT INTO sync_state (key, value) VALUES (?, ?)', [row.key, row.value]);
  });
  void db;
  return { ok: true, message: `Restored ${rows} rows from ${backup.exportedAt.slice(0, 10)}. Restart the app to be safe.` };
}
