import { averageOfLoggedDays, groupLogsByDay } from './history';

const log = (id: number, date: string, kcal: number, proteinG: number) => ({ id, date, kcal, proteinG, carbsG: 10, fatG: 5, fiberG: 1 });

describe('groupLogsByDay', () => {
  it('totals each day and puts the newest day first', () => {
    const days = groupLogsByDay([log(1, '2026-12-14', 400, 20), log(2, '2026-12-15', 500, 30), log(3, '2026-12-14', 300, 10)]);
    expect(days.map((d) => d.date)).toEqual(['2026-12-15', '2026-12-14']);
    expect(days[1].totals).toEqual({ kcal: 700, proteinG: 30, carbsG: 20, fatG: 10, fiberG: 2 });
    expect(days[1].entries.map((e) => e.id)).toEqual([1, 3]);
  });

  it('returns nothing for no logs', () => {
    expect(groupLogsByDay([])).toEqual([]);
  });
});

describe('averageOfLoggedDays', () => {
  it('averages only the days given', () => {
    const days = groupLogsByDay([log(1, '2026-12-14', 1800, 120), log(2, '2026-12-15', 2200, 140)]);
    expect(averageOfLoggedDays(days)).toEqual({ kcal: 2000, proteinG: 130 });
  });

  it('is null with no days', () => {
    expect(averageOfLoggedDays([])).toBeNull();
  });
});
