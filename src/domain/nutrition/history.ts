import type { DateKey } from '@/domain/dates';

import { addMacros, ZERO_MACROS, type Macros } from './types';

export type HistoryLog = Macros & { id: number; date: DateKey };

export type HistoryDay<T extends HistoryLog> = { date: DateKey; totals: Macros; entries: T[] };

/** Groups food logs into one entry per day, newest day first, keeping each day's entries in the given order. */
export function groupLogsByDay<T extends HistoryLog>(logs: readonly T[]): HistoryDay<T>[] {
  const byDate = new Map<DateKey, HistoryDay<T>>();
  for (const log of logs) {
    let day = byDate.get(log.date);
    if (!day) {
      day = { date: log.date, totals: ZERO_MACROS, entries: [] };
      byDate.set(log.date, day);
    }
    day.entries.push(log);
    day.totals = addMacros(day.totals, log);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Average calories and protein over the days that have anything logged. Empty days are skipped, not counted as zero. */
export function averageOfLoggedDays(days: readonly { totals: Macros }[]): { kcal: number; proteinG: number } | null {
  if (days.length === 0) return null;
  const sum = days.reduce((acc, d) => addMacros(acc, d.totals), ZERO_MACROS);
  return { kcal: sum.kcal / days.length, proteinG: sum.proteinG / days.length };
}
