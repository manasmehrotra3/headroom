/**
 * Pure training calendar logic: builds a Monday-first month grid colored by sport,
 * identifies real gaps vs planned rest / sick / travel days, and computes active streaks,
 * weekly consistency streaks, and longest gaps.
 */
import type { ActivityType } from '@/db/schema';
import { addDays, daysBetween, fromDateKey, startOfWeek, toDateKey, type DateKey } from './dates';

export interface CalendarActivity {
  id: number;
  date: DateKey;
  type: ActivityType;
  title: string;
  durationSec: number;
  distanceM: number | null;
  avgHr: number | null;
  rpe: number | null;
  hasFit?: boolean;
}

export interface CalendarPlanned {
  id: number;
  date: DateKey;
  sessionType: string;
  status: 'planned' | 'done' | 'skipped' | 'sick' | 'travel' | 'dropped';
}

export type DayConsistencyStatus = 'active' | 'rest_planned' | 'sick_travel' | 'gap' | 'future';

export interface CalendarDayCell {
  date: DateKey;
  dayNumber: number;
  inMonth: boolean;
  isToday: boolean;
  isFuture: boolean;
  activities: CalendarActivity[];
  /** Highest-duration sport on this day (drives the cell's primary color). */
  primarySport: ActivityType | null;
  /** Unique sports done on this day, ordered by total duration descending. */
  sports: ActivityType[];
  totalMin: number;
  planned: CalendarPlanned | null;
  status: DayConsistencyStatus;
}

export interface MonthConsistencySummary {
  activeDays: number;
  elapsedDays: number;
  gapDays: number;
  plannedRestDays: number;
  sickTravelDays: number;
  totalMinutes: number;
  totalSessions: number;
  /** Longest run of consecutive days in this month with no recorded activity (excluding future days). */
  longestGapDays: number;
  /** Active days / (elapsed days - sick/travel days), 0..1. */
  consistencyRate: number;
  bySport: { type: ActivityType; days: number; sessions: number; minutes: number }[];
}

export interface OverallStreaks {
  /** Consecutive days ending today (or yesterday) with at least one recorded activity. */
  currentActiveStreak: number;
  /** Longest consecutive-day active streak across available history. */
  longestActiveStreak: number;
  /** Consecutive weeks (Mon-Sun) hitting at least `weeklyGoalDays` active days. */
  currentWeekStreak: number;
  longestWeekStreak: number;
  weeklyGoalDays: number;
  /** Current consecutive days without a missed/gap day (planned rest and sick/travel preserve it). */
  currentNoGapStreak: number;
}

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatmapDayCell {
  date: DateKey;
  isToday: boolean;
  isFuture: boolean;
  activities: CalendarActivity[];
  primarySport: ActivityType | null;
  sports: ActivityType[];
  totalMin: number;
  level: HeatmapLevel;
  planned: CalendarPlanned | null;
  status: DayConsistencyStatus;
}

export interface HeatmapWeekColumn {
  weekStart: DateKey;
  monthLabel: string | null;
  days: HeatmapDayCell[];
}

export interface HeatmapData {
  weeks: HeatmapWeekColumn[];
  from: DateKey;
  to: DateKey;
  activeDays: number;
  totalMinutes: number;
  totalSessions: number;
  activeWeeks: number;
}

export function durationToHeatmapLevel(totalMin: number): HeatmapLevel {
  if (totalMin <= 0) return 0;
  if (totalMin < 30) return 1;
  if (totalMin < 60) return 2;
  if (totalMin < 90) return 3;
  return 4;
}

export function monthKey(year: number, monthIndex0: number): string {
  return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}`;
}

export function shiftMonth(year: number, monthIndex0: number, delta: number): { year: number; month: number } {
  const d = new Date(year, monthIndex0 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function formatMonthTitle(year: number, monthIndex0: number): string {
  return new Date(year, monthIndex0, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/** First and last visible DateKeys for a Monday-first month grid (always 35 or 42 cells). */
export function monthGridBounds(year: number, monthIndex0: number): { from: DateKey; to: DateKey; monthStart: DateKey; monthEnd: DateKey } {
  const firstOfMonth = new Date(year, monthIndex0, 1);
  const lastOfMonth = new Date(year, monthIndex0 + 1, 0);
  const monthStart = toDateKey(firstOfMonth);
  const monthEnd = toDateKey(lastOfMonth);

  // JS getDay(): 0=Sun..6=Sat -> Monday offset 0..6
  const leadDays = (firstOfMonth.getDay() + 6) % 7;
  const from = addDays(monthStart, -leadDays);

  const daysInMonth = lastOfMonth.getDate();
  const totalCells = Math.ceil((leadDays + daysInMonth) / 7) * 7;
  const to = addDays(from, totalCells - 1);

  return { from, to, monthStart, monthEnd };
}

/** Builds the Monday-first month grid with sport colors, multi-sport markers, and gap status. */
export function buildMonthGrid(input: {
  year: number;
  month: number;
  today: DateKey;
  activities: readonly CalendarActivity[];
  planned: readonly CalendarPlanned[];
  sportFilter?: ActivityType | 'all';
}): CalendarDayCell[] {
  const { year, month, today, sportFilter = 'all' } = input;
  const { from, to, monthStart, monthEnd } = monthGridBounds(year, month);

  const actsByDate = new Map<DateKey, CalendarActivity[]>();
  for (const a of input.activities) {
    if (sportFilter !== 'all' && a.type !== sportFilter) continue;
    const list = actsByDate.get(a.date) ?? [];
    list.push(a);
    actsByDate.set(a.date, list);
  }

  const planByDate = new Map<DateKey, CalendarPlanned>();
  for (const p of input.planned) {
    if (!planByDate.has(p.date)) planByDate.set(p.date, p);
  }

  const cells: CalendarDayCell[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const dayActs = [...(actsByDate.get(d) ?? [])].sort((a, b) => b.durationSec - a.durationSec);
    const planned = planByDate.get(d) ?? null;
    const inMonth = d >= monthStart && d <= monthEnd;
    const isFuture = d > today;
    const isToday = d === today;

    // Aggregate duration by sport to pick the primary color and ordered sport pills.
    const durBySport = new Map<ActivityType, number>();
    for (const a of dayActs) durBySport.set(a.type, (durBySport.get(a.type) ?? 0) + a.durationSec);
    const sports = [...durBySport.entries()].sort((a, b) => b[1] - a[1]).map(([type]) => type);
    const primarySport = sports[0] ?? null;
    const totalMin = Math.round(dayActs.reduce((s, a) => s + a.durationSec, 0) / 60);

    let status: DayConsistencyStatus;
    if (dayActs.length > 0) {
      status = 'active';
    } else if (isFuture) {
      status = 'future';
    } else if (planned && (planned.status === 'sick' || planned.status === 'travel')) {
      status = 'sick_travel';
    } else if (planned && planned.sessionType === 'rest') {
      status = 'rest_planned';
    } else {
      status = isToday ? 'future' : 'gap';
    }

    cells.push({
      date: d,
      dayNumber: fromDateKey(d).getDate(),
      inMonth,
      isToday,
      isFuture,
      activities: dayActs,
      primarySport,
      sports,
      totalMin,
      planned,
      status,
    });
  }

  return cells;
}

/** Summarizes consistency, gaps, and per-sport totals for the displayed month. */
export function monthConsistency(cells: readonly CalendarDayCell[], today: DateKey): MonthConsistencySummary {
  const inMonth = cells.filter((c) => c.inMonth);
  const elapsed = inMonth.filter((c) => c.date <= today);

  let activeDays = 0;
  let gapDays = 0;
  let plannedRestDays = 0;
  let sickTravelDays = 0;
  let totalMinutes = 0;
  let totalSessions = 0;
  let longestGapDays = 0;
  let currentGap = 0;

  const sportMap = new Map<ActivityType, { days: Set<DateKey>; sessions: number; minutes: number }>();

  for (const c of elapsed) {
    totalMinutes += c.totalMin;
    totalSessions += c.activities.length;

    if (c.status === 'active') {
      activeDays += 1;
      currentGap = 0;
      for (const a of c.activities) {
        const entry = sportMap.get(a.type) ?? { days: new Set<DateKey>(), sessions: 0, minutes: 0 };
        entry.days.add(c.date);
        entry.sessions += 1;
        entry.minutes += Math.round(a.durationSec / 60);
        sportMap.set(a.type, entry);
      }
    } else {
      if (c.status === 'gap') {
        gapDays += 1;
        currentGap += 1;
        if (currentGap > longestGapDays) longestGapDays = currentGap;
      } else if (c.status === 'rest_planned') {
        plannedRestDays += 1;
        currentGap = 0;
      } else if (c.status === 'sick_travel') {
        sickTravelDays += 1;
        currentGap = 0;
      }
    }
  }

  // Consistency rate measures active + planned rest days out of non-sick/travel past days (or active/elapsed when no plan exists).
  const accountable = Math.max(0, elapsed.length - sickTravelDays - plannedRestDays);
  const consistencyRate = accountable > 0 ? Math.min(1, activeDays / accountable) : activeDays > 0 ? 1 : 0;

  const bySport = [...sportMap.entries()]
    .map(([type, v]) => ({ type, days: v.days.size, sessions: v.sessions, minutes: v.minutes }))
    .sort((a, b) => b.minutes - a.minutes);

  return {
    activeDays,
    elapsedDays: elapsed.length,
    gapDays,
    plannedRestDays,
    sickTravelDays,
    totalMinutes,
    totalSessions,
    longestGapDays,
    consistencyRate,
    bySport,
  };
}

/**
 * Computes daily active streaks, weekly consistency streaks (weeks with >= `weeklyGoalDays`
 * active days), and current no-gap streak across all recorded history.
 */
export function computeStreaks(input: {
  activeDates: readonly DateKey[];
  restOrExcusedDates?: readonly DateKey[];
  today: DateKey;
  weeklyGoalDays?: number;
}): OverallStreaks {
  const { today, weeklyGoalDays = 4 } = input;
  const activeSet = new Set(input.activeDates.filter((d) => d <= today));
  const excusedSet = new Set((input.restOrExcusedDates ?? []).filter((d) => d <= today));

  if (activeSet.size === 0) {
    return {
      currentActiveStreak: 0,
      longestActiveStreak: 0,
      currentWeekStreak: 0,
      longestWeekStreak: 0,
      weeklyGoalDays,
      currentNoGapStreak: 0,
    };
  }

  const sorted = [...activeSet].sort();

  // Longest active-day streak across history.
  let longestActiveStreak = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    if (daysBetween(sorted[i - 1], sorted[i]) === 1) {
      run += 1;
      if (run > longestActiveStreak) longestActiveStreak = run;
    } else {
      run = 1;
    }
  }

  // Current active-day streak (alive if today OR yesterday was active).
  let currentActiveStreak = 0;
  let cursor = activeSet.has(today) ? today : activeSet.has(addDays(today, -1)) ? addDays(today, -1) : null;
  while (cursor && activeSet.has(cursor)) {
    currentActiveStreak += 1;
    cursor = addDays(cursor, -1);
  }

  // Current no-gap streak (planned rest / sick / travel days preserve the streak; stops at first gap or before history start).
  const firstDate = sorted[0];
  let currentNoGapStreak = 0;
  let ngCursor = activeSet.has(today) || excusedSet.has(today) ? today : addDays(today, -1);
  while (ngCursor >= firstDate && (activeSet.has(ngCursor) || excusedSet.has(ngCursor))) {
    currentNoGapStreak += 1;
    ngCursor = addDays(ngCursor, -1);
  }

  // Weekly consistency streaks (Mon-Sun weeks with >= weeklyGoalDays active days).
  const countsByWeek = new Map<DateKey, number>();
  for (const d of activeSet) {
    const ws = startOfWeek(d);
    countsByWeek.set(ws, (countsByWeek.get(ws) ?? 0) + 1);
  }

  const firstWeek = startOfWeek(firstDate);
  const thisWeek = startOfWeek(today);
  let longestWeekStreak = 0;
  let weekRun = 0;
  for (let ws = firstWeek; ws <= thisWeek; ws = addDays(ws, 7)) {
    const hit = (countsByWeek.get(ws) ?? 0) >= weeklyGoalDays;
    if (hit) {
      weekRun += 1;
      if (weekRun > longestWeekStreak) longestWeekStreak = weekRun;
    } else if (ws < thisWeek) {
      weekRun = 0;
    }
  }

  // Current week streak: counts completed weeks ending last week + this week if already hit.
  let currentWeekStreak = 0;
  if ((countsByWeek.get(thisWeek) ?? 0) >= weeklyGoalDays) {
    currentWeekStreak += 1;
  }
  let wCursor = addDays(thisWeek, -7);
  while (wCursor >= firstWeek && (countsByWeek.get(wCursor) ?? 0) >= weeklyGoalDays) {
    currentWeekStreak += 1;
    wCursor = addDays(wCursor, -7);
  }

  return {
    currentActiveStreak,
    longestActiveStreak,
    currentWeekStreak,
    longestWeekStreak,
    weeklyGoalDays,
    currentNoGapStreak,
  };
}

/**
 * Builds a Monday-to-Sunday multi-month heatmap grid ending on the week containing `today`.
 * Each cell carries a 0..4 duration intensity level so multi-month consistency reads at a glance.
 */
export function buildHeatmapGrid(input: {
  today: DateKey;
  weekCount?: number;
  activities: readonly CalendarActivity[];
  planned: readonly CalendarPlanned[];
  sportFilter?: ActivityType | 'all';
}): HeatmapData {
  const { today, weekCount = 24, sportFilter = 'all' } = input;
  const currentWeekStart = startOfWeek(today);
  const from = addDays(currentWeekStart, -(Math.max(1, weekCount) - 1) * 7);
  const to = addDays(currentWeekStart, 6);

  const actsByDate = new Map<DateKey, CalendarActivity[]>();
  for (const a of input.activities) {
    if (a.date < from || a.date > to) continue;
    if (sportFilter !== 'all' && a.type !== sportFilter) continue;
    const list = actsByDate.get(a.date) ?? [];
    list.push(a);
    actsByDate.set(a.date, list);
  }

  const planByDate = new Map<DateKey, CalendarPlanned>();
  for (const p of input.planned) {
    if (p.date < from || p.date > to) continue;
    if (!planByDate.has(p.date)) planByDate.set(p.date, p);
  }

  const weeks: HeatmapWeekColumn[] = [];
  let activeDays = 0;
  let totalMinutes = 0;
  let totalSessions = 0;
  let activeWeeks = 0;
  let prevLabeledMonth = -1;

  for (let w = 0; w < weekCount; w++) {
    const ws = addDays(from, w * 7);
    const days: HeatmapDayCell[] = [];
    let weekHadActivity = false;
    let monthLabel: string | null = null;

    for (let offset = 0; offset < 7; offset++) {
      const d = addDays(ws, offset);
      const dateObj = fromDateKey(d);
      if (monthLabel === null && (dateObj.getDate() === 1 || (w === 0 && offset === 0))) {
        const m = dateObj.getMonth();
        if (m !== prevLabeledMonth) {
          monthLabel = dateObj.toLocaleDateString('en-US', { month: 'short' });
          prevLabeledMonth = m;
        }
      }

      const dayActs = [...(actsByDate.get(d) ?? [])].sort((a, b) => b.durationSec - a.durationSec);
      const planned = planByDate.get(d) ?? null;
      const isFuture = d > today;
      const isToday = d === today;

      const durBySport = new Map<ActivityType, number>();
      for (const a of dayActs) durBySport.set(a.type, (durBySport.get(a.type) ?? 0) + a.durationSec);
      const sports = [...durBySport.entries()].sort((a, b) => b[1] - a[1]).map(([type]) => type);
      const primarySport = sports[0] ?? null;
      const totalMin = Math.round(dayActs.reduce((s, a) => s + a.durationSec, 0) / 60);

      let status: DayConsistencyStatus;
      if (dayActs.length > 0) {
        status = 'active';
      } else if (isFuture) {
        status = 'future';
      } else if (planned && (planned.status === 'sick' || planned.status === 'travel')) {
        status = 'sick_travel';
      } else if (planned && planned.sessionType === 'rest') {
        status = 'rest_planned';
      } else {
        status = isToday ? 'future' : 'gap';
      }

      if (dayActs.length > 0 && !isFuture) {
        activeDays += 1;
        totalMinutes += totalMin;
        totalSessions += dayActs.length;
        weekHadActivity = true;
      }

      days.push({
        date: d,
        isToday,
        isFuture,
        activities: dayActs,
        primarySport,
        sports,
        totalMin,
        level: dayActs.length > 0 ? durationToHeatmapLevel(totalMin) : 0,
        planned,
        status,
      });
    }

    if (weekHadActivity) activeWeeks += 1;
    weeks.push({ weekStart: ws, monthLabel, days });
  }

  return { weeks, from, to, activeDays, totalMinutes, totalSessions, activeWeeks };
}
