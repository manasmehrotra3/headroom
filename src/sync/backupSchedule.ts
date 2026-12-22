/**
 * When an automatic backup is due and which old ones to clear out. Pure, so the part that
 * decides what to delete is tested without touching any files.
 */
import type { DateKey } from '@/domain/dates';

/** Android adds " (1)" when a name is taken. */
const NAME = /headroom-auto-(\d{4}-\d{2}-\d{2})-(\d{6})(?: \(\d+\))?\.json$/;

export function autoBackupName(date: DateKey, now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `headroom-auto-${date}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}.json`;
}

/** Once a calendar day is enough; a clock that has gone backwards counts as due. */
export function isBackupDue(lastDate: DateKey | null, today: DateKey): boolean {
  return lastDate !== today;
}

/**
 * Old automatic backups to delete: everything except the newest from each of the last `keepDays`
 * days that have one. Anything not named like an automatic backup is never returned, so manual
 * exports and unrelated files in the same folder are safe.
 */
export function expiredBackups<T extends { name: string }>(files: readonly T[], keepDays: number): T[] {
  const ours = files.flatMap((file) => {
    const match = NAME.exec(file.name);
    return match ? [{ file, date: match[1], stamp: match[1] + match[2] }] : [];
  });
  ours.sort((a, b) => (a.stamp < b.stamp ? 1 : a.stamp > b.stamp ? -1 : 0));
  const kept = new Set<string>();
  return ours.flatMap(({ file, date }) => {
    if (kept.has(date) || kept.size >= keepDays) return [file];
    kept.add(date);
    return [];
  });
}
