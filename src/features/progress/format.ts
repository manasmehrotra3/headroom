import type { Period, ProgressStatus, ProgressWindow, Sport, SportProgress } from '@/domain/progress';
import { formatDuration, METERS_PER_MILE, metersToMiles } from '@/domain/units';
import { formatMonthDay, formatShortDate } from '@/ui/format';
import { colors } from '@/ui/theme';

/** "Dec 15 – Dec 21", or "Sun, Dec 21" for a single day. */
export function formatPeriod(p: Period): string {
  return p.from === p.to ? formatShortDate(p.from) : `${formatMonthDay(p.from)} – ${formatMonthDay(p.to)}`;
}

/** "▲ 2.1 mi", with the size of the change already formatted. A change that rounds away is "No change", not "▲ 0.0 mi". */
export function changeText(change: number, size: string): string {
  if (!/[1-9]/.test(size.replace(/ .*$/, ''))) return 'No change';
  return `${change > 0 ? '▲' : '▼'} ${size}`;
}

/** The arrow says up or down; the color says whether that is good. */
export function statusColor(status: ProgressStatus): string {
  return status === 'improving' ? colors.success : status === 'slipping' ? colors.warning : colors.onSurfaceVariant;
}

/** "the 12 weeks before", or "the year before". */
export function previousLabel(window: ProgressWindow): string {
  return window.range === '1Y' ? 'the year before' : window.range === '6M' ? 'the 6 months before' : `the ${window.weeks} weeks before`;
}

interface SportStyle {
  title: string;
  /** Read when used, so a theme switch repaints. */
  color: () => string;
  /** Distance as this sport talks about it: miles, or metres in the pool. */
  distance: (meters: number) => string;
  axis: (meters: number) => number;
  unit: string;
  speedTitle: string;
  /** Lower is better for a pace, higher for a speed. */
  speedIsPace: boolean;
  /** Metres per second -> the number charted. */
  speedValue: (mps: number) => number;
  formatSpeed: (value: number) => string;
  formatSpeedAxis: (value: number) => string;
}

const miles = (meters: number) => metersToMiles(meters).toFixed(1);

export const SPORT_STYLES: Record<Sport, SportStyle> = {
  run: {
    title: 'Running',
    color: () => colors.sportRun,
    distance: miles,
    axis: metersToMiles,
    unit: 'mi',
    speedTitle: 'Average pace',
    speedIsPace: true,
    speedValue: (mps) => METERS_PER_MILE / mps,
    formatSpeed: (v) => `${formatDuration(v)} /mi`,
    formatSpeedAxis: formatDuration,
  },
  cycling: {
    title: 'Cycling',
    color: () => colors.sportCycling,
    distance: miles,
    axis: metersToMiles,
    unit: 'mi',
    speedTitle: 'Average speed',
    speedIsPace: false,
    speedValue: (mps) => metersToMiles(mps * 3600),
    formatSpeed: (v) => `${v.toFixed(1)} mph`,
    formatSpeedAxis: (v) => String(Number(v.toFixed(2))),
  },
  swim: {
    title: 'Swimming',
    color: () => colors.sportSwim,
    distance: (m) => Math.round(m).toLocaleString('en-US'),
    axis: (m) => m,
    unit: 'm',
    speedTitle: 'Average pace, rests included',
    speedIsPace: true,
    speedValue: (mps) => 100 / mps,
    formatSpeed: (v) => `${formatDuration(v)} /100 m`,
    formatSpeedAxis: formatDuration,
  },
};

/** "▲ 2.1 mi", "New", or null when there is no earlier period to compare with. */
export function sportChange(p: SportProgress): string | null {
  if (p.isNew) return 'New';
  if (p.previousMetersPerWeek === null || (p.previousMetersPerWeek === 0 && p.metersPerWeek === 0)) return null;
  const s = SPORT_STYLES[p.sport];
  const change = p.metersPerWeek - p.previousMetersPerWeek;
  return changeText(change, `${s.distance(Math.abs(change))} ${s.unit}`);
}
