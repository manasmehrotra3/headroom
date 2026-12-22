import { bestTimes, runsWithoutTimes, type BestEfforts } from './bestTimes';
import { progressWindow, type TrainingActivity } from './progress';

const window = progressWindow('4W', '2026-12-21');
const run = (date: string, distanceM: number, durationSec: number, bestEfforts: BestEfforts | null = null, over: Partial<TrainingActivity> = {}): TrainingActivity => ({
  date,
  type: 'run',
  distanceM,
  durationSec,
  avgHr: 150,
  duplicateOf: null,
  bestEfforts,
  ...over,
});
const best = (runs: TrainingActivity[], id: string) => bestTimes(runs, window).find((b) => b.distance.id === id)!;

describe('bestTimes', () => {
  it('takes the fastest in the range and compares it with the period before', () => {
    const runs = [run('2026-11-10', 6000, 2100, { mile: 540 }), run('2026-12-01', 6000, 2100, { mile: 530 }), run('2026-12-10', 6000, 2100, { mile: 515 }), run('2025-01-01', 6000, 2100, { mile: 400 })];
    expect(best(runs, 'mile')).toMatchObject({ best: { date: '2026-12-10', sec: 515, estimated: false }, previousSec: 540 });
  });

  it('has nothing for a distance never covered', () => {
    expect(best([run('2026-12-10', 6000, 2100, { mile: 515 })], 'half')).toMatchObject({ best: null, previousSec: null });
  });

  it('finds every distance a run contains, even when the watch sent no times', () => {
    const runs = [run('2026-12-10', 8000, 2400)];
    expect(best(runs, 'mile').best).toMatchObject({ estimated: true, sec: expect.closeTo(482.8, 1) });
    expect(best(runs, 'fiveK').best).toMatchObject({ estimated: true, sec: 1500 });
    expect(best(runs, 'tenK').best).toBeNull();
  });

  it('picks the quickest mile from any run, whatever its length', () => {
    const runs = [run('2026-12-08', 1650, 600), run('2026-12-10', 8000, 2400), run('2026-12-12', 16000, 5600)];
    expect(best(runs, 'mile').best).toMatchObject({ date: '2026-12-10' });
  });

  it('does not compare an estimate with a measured time', () => {
    const runs = [run('2026-11-10', 8000, 2800), run('2026-12-10', 8000, 2800, { mile: 450 })];
    expect(best(runs, 'mile')).toMatchObject({ best: { sec: 450 }, previousSec: null });
  });

  it("prefers the watch's time to an estimate of the same run", () => {
    const runs = [run('2026-12-10', 5050, 1500), run('2026-12-10', 5050, 1500, { fiveK: 1490 }, { duplicateOf: 1 })];
    expect(best(runs, 'fiveK').best).toMatchObject({ sec: 1490, estimated: false });
  });

  it('ignores other sports', () => {
    expect(best([run('2026-12-10', 5050, 600, null, { type: 'cycling' })], 'fiveK').best).toBeNull();
  });
});

describe('runsWithoutTimes', () => {
  it('counts runs saved before the 1K was kept', () => {
    expect(runsWithoutTimes([run('2026-12-10', 5000, 1500, { mile: 470 })], window)).toBe(1);
  });

  it('counts runs the watch times are missing from, not runs too short to have any', () => {
    expect(runsWithoutTimes([run('2026-12-10', 5000, 1500), run('2026-12-11', 5000, 1500, { oneK: 290 }), run('2026-12-12', 900, 300)], window)).toBe(1);
    expect(runsWithoutTimes([run('2026-12-10', 5000, 1500), run('2026-12-10', 5000, 1500, { oneK: 290 }, { duplicateOf: 1 })], window)).toBe(0);
  });
});
