import { addDays } from './dates';
import { historyStart, PROGRESS_RANGES, progressWindow } from './progress';
import { todayLayout } from './todayLayout';

describe('Today priorities', () => {
  it('brings check-in forward until training starts', () => {
    expect(todayLayout(7, false)).toEqual({ promptCheckIn: true, evening: false, showRecovery: false });
    expect(todayLayout(11, true)).toEqual({ promptCheckIn: false, evening: false, showRecovery: true });
  });
  it('shows the next day from 5pm and keeps completed sessions available', () => {
    expect(todayLayout(16, false).evening).toBe(false);
    expect(todayLayout(17, false)).toEqual({ promptCheckIn: false, evening: true, showRecovery: false });
    expect(todayLayout(22, true)).toEqual({ promptCheckIn: false, evening: true, showRecovery: true });
  });
});

describe('Progress to history', () => {
  it.each(PROGRESS_RANGES)('preserves exact dates for $label', ({ id }) => {
    for (const today of ['2027-01-01', '2028-03-01']) {
      expect(historyStart(id, today)).toBe(progressWindow(id, today).from);
    }
  });
  it('keeps legacy windows distinct from weeks and from all time', () => {
    const today = '2027-01-01';
    expect(historyStart('4W', today)).toBe(addDays(today, -27));
    expect(historyStart('12W', today)).toBe(addDays(today, -83));
    expect(historyStart('3M', today)).toBe(addDays(today, -89));
    expect(historyStart('6W', today)).toBe(addDays(today, -41));
    expect(historyStart('YTD', today)).toBe(today);
    expect(historyStart('all', today)).toBe('0001-01-01');
  });
});
