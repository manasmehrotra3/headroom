import {
  collectBaselineSeenKeys,
  detectFoodCelebration,
  detectMilestoneCelebrations,
  detectStepGoalCelebration,
  detectWeightCelebration,
  milestoneSeenKey,
} from './celebrations';
import type { Milestone } from './milestones';
import type { TrainingActivity } from './progress';
import { lbToKg } from './units';
import { weightTrend } from './weightTrend';

const TODAY = '2026-12-23';

describe('detectFoodCelebration', () => {
  const targets = { kcal: 2000, proteinG: 150 };

  it('fires protein target hit once when reaching >= 95% of protein target', () => {
    const first = detectFoodCelebration({
      date: TODAY,
      today: TODAY,
      totals: { kcal: 1500, proteinG: 144 },
      targets,
      seen: new Set(),
    });
    expect(first.event?.title).toBe('Protein target hit');
    expect(first.event?.tier).toBe('micro');
    expect(first.markSeen).toContain(`food:protein:${TODAY}`);

    const second = detectFoodCelebration({
      date: TODAY,
      today: TODAY,
      totals: { kcal: 1600, proteinG: 155 },
      targets,
      seen: new Set(first.markSeen),
    });
    expect(second.event).toBeNull();
  });

  it('fires calorie target hit when inside 90% to 105% window, not when way over', () => {
    const inRange = detectFoodCelebration({
      date: TODAY,
      today: TODAY,
      totals: { kcal: 1920, proteinG: 100 },
      targets,
      seen: new Set(),
    });
    expect(inRange.event?.title).toBe('Calorie target hit');

    const over = detectFoodCelebration({
      date: TODAY,
      today: TODAY,
      totals: { kcal: 2350, proteinG: 100 },
      targets,
      seen: new Set(),
    });
    expect(over.event).toBeNull();
  });

  it('upgrades to Macros locked in when both protein and calories hit target', () => {
    const res = detectFoodCelebration({
      date: TODAY,
      today: TODAY,
      totals: { kcal: 2020, proteinG: 152 },
      targets,
      seen: new Set([`food:protein:${TODAY}`]),
    });
    expect(res.event?.title).toBe('Macros locked in');
    expect(res.markSeen).toEqual(expect.arrayContaining([`food:both:${TODAY}`, `food:protein:${TODAY}`, `food:kcal:${TODAY}`]));
  });

  it('ignores past days when back-logging food', () => {
    const res = detectFoodCelebration({
      date: '2026-12-21',
      today: TODAY,
      totals: { kcal: 2000, proteinG: 155 },
      targets,
      seen: new Set(),
    });
    expect(res.event).toBeNull();
  });
});

describe('detectWeightCelebration', () => {
  it('celebrates a new 7-day trend low as a Tier 1 micro win', () => {
    const points = weightTrend([
      { date: '2026-12-18', weightKg: lbToKg(176.0) },
      { date: '2026-12-20', weightKg: lbToKg(175.6) },
      { date: '2026-12-23', weightKg: lbToKg(174.4) },
    ]);
    const res = detectWeightCelebration({
      points,
      startWeightKg: lbToKg(180),
      goalWeightKg: lbToKg(165),
      today: TODAY,
      seen: new Set(),
    });
    expect(res.event?.tier).toBe('micro');
    expect(res.event?.title).toBe('New 7-day trend low');
  });

  it('celebrates a single weigh-in drop even when 7-day trend is not an all-time low', () => {
    const points = weightTrend([
      { date: '2026-12-10', weightKg: lbToKg(172.0) },
      { date: '2026-12-21', weightKg: lbToKg(175.0) },
      { date: '2026-12-23', weightKg: lbToKg(174.2) },
    ]);
    const res = detectWeightCelebration({
      points,
      startWeightKg: lbToKg(180),
      goalWeightKg: lbToKg(165),
      today: TODAY,
      seen: new Set(),
    });
    expect(res.event?.tier).toBe('micro');
    expect(res.event?.title).toBe('Weight down');
  });

  it('upgrades to a Tier 2 milestone sheet when crossing a 5 lb mark toward goal', () => {
    const points = weightTrend([
      { date: '2026-12-15', weightKg: lbToKg(176.0) },
      { date: '2026-12-23', weightKg: lbToKg(174.5) },
    ]);
    const res = detectWeightCelebration({
      points,
      startWeightKg: lbToKg(180),
      goalWeightKg: lbToKg(165),
      today: TODAY,
      seen: new Set(),
    });
    expect(res.event?.tier).toBe('milestone');
    expect(res.event?.badgeLabel).toBe('-5 lb');
    expect(res.event?.title).toBe('5 lb toward your goal');
    expect(res.event?.goalProgress?.fraction).toBeGreaterThan(0.3);
  });

  it('celebrates reaching goal weight as a Tier 2 milestone', () => {
    const points = weightTrend([
      { date: '2026-12-10', weightKg: lbToKg(169.0) },
      { date: '2026-12-23', weightKg: lbToKg(165.4) },
    ]);
    const res = detectWeightCelebration({
      points,
      startWeightKg: lbToKg(180),
      goalWeightKg: lbToKg(165),
      today: TODAY,
      seen: new Set(),
    });
    expect(res.event?.tier).toBe('milestone');
    expect(res.event?.badgeLabel).toBe('GOAL');
    expect(res.event?.title).toBe('Goal weight reached');
  });
});

describe('detectMilestoneCelebrations', () => {
  const runs: TrainingActivity[] = [
    { date: '2026-10-14', type: 'run', durationSec: 1500, distanceM: 5050, avgHr: 162, duplicateOf: null, bestEfforts: { fiveK: 1458, mile: 455 } },
    { date: '2026-12-23', type: 'run', durationSec: 1440, distanceM: 5050, avgHr: 165, duplicateOf: null, bestEfforts: { fiveK: 1422, mile: 440 } },
  ];

  const reached: Milestone[] = [
    { id: 'best-fiveK', kind: 'run', title: 'Fastest 5K', value: '23:42', detail: 'was 24:18', date: TODAY },
    { id: 'best-mile', kind: 'run', title: 'Fastest mile', value: '7:20', detail: 'was 7:35', date: TODAY },
    { id: 'longest-run', kind: 'run', title: 'Longest run', value: '12.0 mi', detail: 'was 10.0 mi', date: '2026-11-01' },
    { id: 'weight-mark', kind: 'weight', title: 'Toward your goal weight', value: '5 lb lost', detail: null, date: TODAY },
  ];

  it('emits Tier 2 running PBs with exact delta and skips stale or weight milestones', () => {
    const res = detectMilestoneCelebrations({
      reached,
      activities: runs,
      today: TODAY,
      seen: new Set(),
    });
    expect(res.events).toHaveLength(2);
    expect(res.events[0].badgeLabel).toBe('5K');
    expect(res.events[0].deltaLabel).toBe('36s faster');
    expect(res.events[0].comparison?.previousValue).toBe('24:18');
    expect(res.events[1].badgeLabel).toBe('1 mi');
    expect(res.events[1].deltaLabel).toBe('15s faster');
  });

  it('celebrates again if the same PB distance is later beaten with a faster time', () => {
    const seen = new Set([milestoneSeenKey(reached[0])]);
    const faster: Milestone = { ...reached[0], value: '23:10', detail: 'was 23:42' };
    const res = detectMilestoneCelebrations({
      reached: [faster],
      activities: [
        ...runs,
        { date: TODAY, type: 'run', durationSec: 1400, distanceM: 5050, avgHr: 168, duplicateOf: null, bestEfforts: { fiveK: 1390 } },
      ],
      today: TODAY,
      seen,
    });
    expect(res.events).toHaveLength(1);
    expect(res.events[0].headlineValue).toBe('23:10');
  });
});

describe('detectStepGoalCelebration & collectBaselineSeenKeys', () => {
  it('celebrates daily step goal once per day', () => {
    const first = detectStepGoalCelebration({
      date: TODAY,
      today: TODAY,
      steps: 8420,
      stepGoal: 8000,
      seen: new Set(),
    });
    expect(first.event?.title).toBe('Step goal hit');

    const second = detectStepGoalCelebration({
      date: TODAY,
      today: TODAY,
      steps: 9100,
      stepGoal: 8000,
      seen: new Set(first.markSeen),
    });
    expect(second.event).toBeNull();
  });

  it('collects baseline keys so existing milestones do not replay on upgrade', () => {
    const keys = collectBaselineSeenKeys({
      reached: [{ id: 'best-fiveK', kind: 'run', title: 'Fastest 5K', value: '23:42', detail: null, date: TODAY }],
      points: weightTrend([{ date: TODAY, weightKg: lbToKg(174) }]),
      startWeightKg: lbToKg(180),
      goalWeightKg: lbToKg(165),
      today: TODAY,
      todayFood: { kcal: 2000, proteinG: 155 },
      todayTargets: { kcal: 2000, proteinG: 150 },
      todaySteps: 9000,
      stepGoal: 8000,
    });
    expect(keys).toEqual(
      expect.arrayContaining([
        'milestone:best-fiveK:23:42',
        'weight:mark:5',
        `food:both:${TODAY}`,
        `steps:goal:${TODAY}`,
      ]),
    );
  });
});
