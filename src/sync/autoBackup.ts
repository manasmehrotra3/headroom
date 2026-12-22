/**
 * Daily backup into a folder you pick once. Android remembers the permission for that folder
 * across restarts, so it runs unattended from the background task, or on the next app open.
 *
 * Android only: iOS drops access to a picked folder when the app closes.
 */
import { Directory, File } from 'expo-file-system';
import { Platform } from 'react-native';

import { TUNABLES } from '@/config/tunables';
import { todayKey } from '@/domain/dates';

import { buildBackup } from './backup';
import { AUTO_BACKUP_KEYS as KEYS } from './backupKeys';
import { autoBackupName, expiredBackups, isBackupDue } from './backupSchedule';
import { getSyncValue, setSyncValue } from './syncService';

export const AUTO_BACKUP_SUPPORTED = Platform.OS === 'android';

/** Opens the folder picker and makes the first backup. Null = cancelled; the current folder stays. */
export async function chooseBackupFolder(): Promise<{ ok: boolean; message: string } | null> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (/cancel/i.test(error instanceof Error ? error.message : String(error))) return null;
    throw error;
  }
  setSyncValue(KEYS.folder, folder.uri);
  return backUpNow();
}

/** Stops future backups. Files already made stay where they are. */
export function turnOffAutoBackup(): void {
  setSyncValue(KEYS.folder, '');
  setSyncValue(KEYS.error, '');
}

/** Writes one backup, checks it reads back intact, and only then clears out old ones. */
export function backUpNow(): { ok: boolean; message: string } {
  const uri = getSyncValue(KEYS.folder);
  if (!uri) return { ok: false, message: 'No backup folder chosen.' };

  let file: File | null = null;
  try {
    const now = new Date();
    const folder = new Directory(uri);
    const json = JSON.stringify(buildBackup());
    file = createIn(folder, autoBackupName(todayKey(now), now));
    file.write(json);
    if (file.textSync() !== json) throw new Error('The backup did not save completely.');

    setSyncValue(KEYS.last, String(now.getTime()));
    setSyncValue(KEYS.error, '');
    clearOld(folder);
    return { ok: true, message: 'Backed up.' };
  } catch (error) {
    try {
      file?.delete();
    } catch {
      // The folder itself is probably gone, so there is nothing left to tidy.
    }
    const message = error instanceof Error ? error.message : String(error);
    setSyncValue(KEYS.error, message);
    return { ok: false, message };
  }
}

/** Safe to call often: does nothing unless a folder is chosen and today has no backup yet. */
export function backUpIfDue(): void {
  if (!AUTO_BACKUP_SUPPORTED || !getSyncValue(KEYS.folder)) return;
  const last = getSyncValue(KEYS.last);
  if (isBackupDue(last ? todayKey(new Date(Number(last))) : null, todayKey())) backUpNow();
}

function createIn(folder: Directory, name: string): File {
  try {
    return folder.createFile(name, 'application/json');
  } catch {
    // The native message is about file handles. In practice the folder was moved, renamed or deleted.
    throw new Error("Couldn't save to that folder. It may have been moved or deleted.");
  }
}

function clearOld(folder: Directory): void {
  try {
    const files = folder.list().filter((entry): entry is File => entry instanceof File);
    // A picked folder's files are addressed by an encoded id that ends in the file name.
    const named = files.map((f) => ({ name: decodeURIComponent(f.uri), file: f }));
    for (const { file } of expiredBackups(named, TUNABLES.backup.keepDays)) file.delete();
  } catch {
    // The new backup is already safe. Leftover old ones only cost space, and are retried tomorrow.
  }
}
