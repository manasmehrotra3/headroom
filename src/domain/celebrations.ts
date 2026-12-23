/**
 * Pure celebration detection for daily goals, weight drops, running PBs, and milestones.
 * Every event carries a deterministic `dedupeKey` so the persistence layer never replays
 * the same achievement twice, and historical backfills outside the recency window stay quiet.
 */
import { TUNABLES } from '../config/tunables';
import { effortsAt, RACE_DISTANCES, type RaceDistance } from './bestTimes';
import { addDays, type DateKey } from './dates';
import { isFastestRun, type Milestone } from './milestones';
import type { TrainingActivity } from './progress';
import { formatDuration, formatPace, kgToLb, METERS_PER_MILE } from './units';
import type { TrendPoint } from './weightTrend';

export type CelebrationTier = 'micro' | 'milestone';
export type CelebrationCategory = 'pb' | 'weight' | 'nutrition' | 'strength' | 'steps';
export type CelebrationTone = 'primary' | 'success' | 'tertiary';

export interface CelebrationComparison {
  previousLabel: string;
  previousValue: string;
  currentLabel: string;
  currentValue: string;
}

export interface CelebrationGoalProgress {
  /** 0 to 1 */
  fraction: number;
  leftLabel: string;
  centerLabel: string;
  rightLabel: string;
}

export interface CelebrationEvent {
  dedupeKey: string;
  tier: CelebrationTier;
  category: CelebrationCategory;
  kicker: string;
  badgeLabel: string;
  title: string;
  headlineValue?: string;
  subtitle: string;
  /** Compact delta string for multi-win summary rows, e.g. "36s faster" or "-10 lb". */
  deltaLabel?: string;
  /** Compact previous string for multi-win summary rows, e.g. "Was 24:18". */
  previousSummary?: string;
  comparison?: CelebrationComparison;
  goalProgress?: CelebrationGoalProgress;
  tone: CelebrationTone;
  route?: string;
}

export interface DetectionResult {
  event: CelebrationEvent | null;
  markSeen: string[];
}

export interface MultiDetectionResult {
  events: CelebrationEvent[];
  markSeen: string[];
}

const DEFAULT_RECENCY_DAYS = 3;
const WEIGHT_DELTA_MIN_KG = 0.045; // ~0.1 lb
const KCAL_UPPER_TOLERANCE = 1.05;

const DISTANCE_BADGE: Record<RaceDistance['id'], string> = {
  oneK: '1K',
  mile: '1 mi',
  fiveK: '5K',
  tenK: '10K',
  half: 'Half',
  marathon: '26.2',
};

export function milestoneSeenKey(m: Pick<Milestone, 'id' | 'value'>): string {
  return `milestone:${m.id}:${m.value}`;
}

export function formatDeltaSeconds(sec: number): string {
  const rounded = Math.max(1, Math.round(sec));
  if (rounded < 60) return `${rounded}s faster`;
  return `${formatDuration(rounded)} faster`;
}

/**
 * Checks whether today's food totals crossed the protein target, landed in the calorie target
 * window (90% to 105% of target), or locked in both. Only celebrates for `today`.
 */
export function detectFoodCelebration(input: {
  date: DateKey;
  today: DateKey;
  totals: { kcal: number; proteinG: number };
  targets: { kcal: number; proteinG: number } | null;
  seen: ReadonlySet<string>;
}): DetectionResult {
  const { date, today, totals, targets, seen } = input;
  if (date !== today || !targets) return { event: null, markSeen: [] };

  const proteinMin = targets.proteinG * (1 - TUNABLES.progress.proteinToleranceFraction);
  const kcalMin = targets.kcal * (1 - TUNABLES.progress.kcalToleranceFraction);
  const kcalMax = targets.kcal * KCAL_UPPER_TOLERANCE;

  const proteinHit = targets.proteinG > 0 && totals.proteinG >= proteinMin;
  const kcalHit = targets.kcal > 0 && totals.kcal >= kcalMin && totals.kcal <= kcalMax;

  const proteinKey = `food:protein:${date}`;
  const kcalKey = `food:kcal:${date}`;
  const bothKey = `food:both:${date}`;

  if (proteinHit && kcalHit && !seen.has(bothKey)) {
    return {
      event: {
        dedupeKey: bothKey,
        tier: 'micro',
        category: 'nutrition',
        kicker: 'Daily Goal',
        badgeLabel: '✓',
        title: 'Macros locked in',
        subtitle: `${Math.round(totals.kcal).toLocaleString('en-US')} kcal · ${Math.round(totals.proteinG)} g protein · On target today`,
        tone: 'success',
      },
      markSeen: [bothKey, proteinKey, kcalKey],
    };
  }

  if (proteinHit && !seen.has(proteinKey)) {
    return {
      event: {
        dedupeKey: proteinKey,
        tier: 'micro',
        category: 'nutrition',
        kicker: 'Daily Goal',
        badgeLabel: '✓',
        title: 'Protein target hit',
        subtitle: `${Math.round(totals.proteinG)} / ${Math.round(targets.proteinG)} g protein reached today`,
        tone: 'success',
      },
      markSeen: [proteinKey],
    };
  }

  if (kcalHit && !seen.has(kcalKey)) {
    return {
      event: {
        dedupeKey: kcalKey,
        tier: 'micro',
        category: 'nutrition',
        kicker: 'Daily Goal',
        badgeLabel: '✓',
        title: 'Calorie target hit',
        subtitle: `${Math.round(totals.kcal).toLocaleString('en-US')} / ${Math.round(targets.kcal).toLocaleString('en-US')} kcal · Right in range`,
        tone: 'primary',
      },
      markSeen: [kcalKey],
    };
  }

  return { event: null, markSeen: [] };
}

/**
 * Checks the latest weigh-in for:
 * 1. Goal weight reached (Tier 2 milestone)
 * 2. Every 5 lb mark crossed toward goal weight (Tier 2 milestone)
 * 3. New 7-day trend low/high in goal direction (Tier 1 micro)
 * 4. Single weigh-in drop vs the immediately preceding weigh-in (Tier 1 micro)
 */
export function detectWeightCelebration(input: {
  points: readonly TrendPoint[];
  startWeightKg: number | null;
  goalWeightKg: number | null;
  today: DateKey;
  seen: ReadonlySet<string>;
  recencyDays?: number;
}): DetectionResult {
  const { points, startWeightKg, goalWeightKg, today, seen, recencyDays = DEFAULT_RECENCY_DAYS } = input;
  if (points.length < 2) return { event: null, markSeen: [] };

  const latest = points[points.length - 1];
  const cutoff = addDays(today, -recencyDays);
  if (latest.date < cutoff) return { event: null, markSeen: [] };

  const losing = goalWeightKg === null || startWeightKg === null ? true : goalWeightKg <= startWeightKg;
  const sign = losing ? -1 : 1;
  const word = losing ? 'lost' : 'gained';
  const latestAvgLb = kgToLb(latest.averageKg);
  const latestRawLb = kgToLb(latest.weightKg);

  // 1 & 2. Goal weight and 5 lb milestones toward the goal.
  if (startWeightKg !== null && goalWeightKg !== null) {
    const startLb = kgToLb(startWeightKg);
    const goalLb = kgToLb(goalWeightKg);
    const totalDistanceLb = Math.abs(goalLb - startLb);

    if (totalDistanceLb >= 1) {
      const moved = points.map((p) => (kgToLb(p.averageKg) - startLb) * sign);
      const nowMoved = moved[moved.length - 1];
      const priorMoved = moved.slice(0, -1);
      const goalBandLb = kgToLb(TUNABLES.progress.weightGoalBandKg);

      // Goal weight reached (within goal band or crossed, after previously being short).
      const reachedGoal = nowMoved >= totalDistanceLb - goalBandLb && priorMoved.some((m) => m < totalDistanceLb - goalBandLb);
      const goalKey = `weight:goal:${Math.round(goalLb)}`;
      if (reachedGoal && !seen.has(goalKey)) {
        return {
          event: {
            dedupeKey: goalKey,
            tier: 'milestone',
            category: 'weight',
            kicker: 'Goal Reached',
            badgeLabel: 'GOAL',
            title: 'Goal weight reached',
            headlineValue: `${latestAvgLb.toFixed(1)} lb`,
            subtitle: `7-day trend reached your ${goalLb.toFixed(0)} lb goal (${totalDistanceLb.toFixed(1)} lb ${word})`,
            deltaLabel: `${goalLb.toFixed(0)} lb goal`,
            goalProgress: {
              fraction: 1,
              leftLabel: `Start ${startLb.toFixed(0)} lb`,
              centerLabel: '100% to goal',
              rightLabel: `Goal ${goalLb.toFixed(0)} lb`,
            },
            tone: 'success',
            route: '/progress/weight',
          },
          markSeen: [goalKey],
        };
      }

      // Every 5 lb step toward the goal.
      const step = TUNABLES.milestones.weightStepLb;
      const stepsCount = Math.floor((totalDistanceLb - 0.01) / step);
      let highestCrossed: number | null = null;
      for (let i = 1; i <= stepsCount; i++) {
        const mark = i * step;
        if (nowMoved >= mark && priorMoved.some((m) => m < mark)) {
          highestCrossed = mark;
        }
      }
      if (highestCrossed !== null) {
        const markKey = `weight:mark:${highestCrossed}`;
        if (!seen.has(markKey)) {
          const leftLb = Math.max(0, totalDistanceLb - nowMoved);
          const pct = Math.min(100, Math.max(1, Math.round((nowMoved / totalDistanceLb) * 100)));
          const prefix = losing ? '-' : '+';
          return {
            event: {
              dedupeKey: markKey,
              tier: 'milestone',
              category: 'weight',
              kicker: 'Weight Milestone',
              badgeLabel: `${prefix}${highestCrossed} lb`,
              title: `${highestCrossed} lb toward your goal`,
              headlineValue: `${latestAvgLb.toFixed(1)} lb`,
              subtitle: `7-day trend hit ${latestAvgLb.toFixed(1)} lb · ${leftLb.toFixed(1)} lb left to ${goalLb.toFixed(0)} lb`,
              deltaLabel: `${prefix}${highestCrossed} lb`,
              goalProgress: {
                fraction: Math.min(1, Math.max(0, nowMoved / totalDistanceLb)),
                leftLabel: `Start ${startLb.toFixed(0)} lb`,
                centerLabel: `${pct}% to goal`,
                rightLabel: `Goal ${goalLb.toFixed(0)} lb`,
              },
              tone: 'success',
              route: '/progress/weight',
            },
            markSeen: [markKey],
          };
        }
      }
    }
  }

  // 3. New 7-day trend low (or high if gaining).
  const priorPoints = points.slice(0, -1);
  const priorBestAvgKg = losing
    ? Math.min(...priorPoints.map((p) => p.averageKg))
    : Math.max(...priorPoints.map((p) => p.averageKg));
  const avgDiffKg = (priorBestAvgKg - latest.averageKg) * (losing ? 1 : -1);

  if (avgDiffKg >= WEIGHT_DELTA_MIN_KG) {
    const lowKey = `weight:low:${latest.date}:${latestAvgLb.toFixed(1)}`;
    if (!seen.has(lowKey)) {
      const deltaLb = kgToLb(avgDiffKg);
      const goalNote = goalWeightKg !== null ? ` toward ${kgToLb(goalWeightKg).toFixed(0)} lb goal` : '';
      return {
        event: {
          dedupeKey: lowKey,
          tier: 'micro',
          category: 'weight',
          kicker: 'Weight Trend',
          badgeLabel: losing ? '↓' : '↑',
          title: losing ? 'New 7-day trend low' : 'New 7-day trend high',
          subtitle: `${latestAvgLb.toFixed(1)} lb · ${losing ? 'Down' : 'Up'} ${deltaLb.toFixed(1)} lb${goalNote}`,
          tone: 'primary',
          route: '/progress/weight',
        },
        markSeen: [lowKey],
      };
    }
  }

  // 4. Single weigh-in drop vs the previous weigh-in.
  const prev = priorPoints[priorPoints.length - 1];
  const rawDiffKg = (prev.weightKg - latest.weightKg) * (losing ? 1 : -1);
  if (rawDiffKg >= WEIGHT_DELTA_MIN_KG) {
    const dropKey = `weight:drop:${latest.date}:${latestRawLb.toFixed(1)}`;
    if (!seen.has(dropKey)) {
      const deltaLb = kgToLb(rawDiffKg);
      return {
        event: {
          dedupeKey: dropKey,
          tier: 'micro',
          category: 'weight',
          kicker: 'Weigh-In',
          badgeLabel: losing ? '↓' : '↑',
          title: losing ? 'Weight down' : 'Weight up',
          subtitle: `${latestRawLb.toFixed(1)} lb · ${losing ? 'Down' : 'Up'} ${deltaLb.toFixed(1)} lb from last weigh-in`,
          tone: 'primary',
          route: '/progress/weight',
        },
        markSeen: [dropKey],
      };
    }
  }

  return { event: null, markSeen: [] };
}

function runningPbEvent(
  milestone: Milestone,
  activities: readonly TrainingActivity[],
): CelebrationEvent {
  const distId = milestone.id.replace(/^best-/, '') as RaceDistance['id'];
  const distance = RACE_DISTANCES.find((d) => d.id === distId);
  const badgeLabel = distance ? DISTANCE_BADGE[distance.id] : 'PB';

  let subtitle = milestone.detail ? `Beat previous ${milestone.detail.replace(/^was /, '')}` : 'New fastest run record';
  let deltaLabel: string | undefined;
  let previousSummary = milestone.detail ? `Was ${milestone.detail.replace(/^was /, '')}` : undefined;
  let comparison: CelebrationComparison | undefined;

  if (distance) {
    const efforts = effortsAt(activities, distance).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    let bestSec: number | null = null;
    let prevBestSec: number | null = null;
    let bestEstimated = false;

    for (const effort of efforts) {
      if (bestSec === null || effort.sec < bestSec) {
        prevBestSec = bestSec;
        bestSec = effort.sec;
        bestEstimated = effort.estimated;
      }
    }

    if (bestSec !== null) {
      const pace = formatPace((bestSec / distance.meters) * METERS_PER_MILE);
      if (prevBestSec !== null && prevBestSec > bestSec) {
        const savedSec = prevBestSec - bestSec;
        const pct = ((savedSec / prevBestSec) * 100).toFixed(1);
        deltaLabel = formatDeltaSeconds(savedSec);
        const prevFmt = formatDuration(prevBestSec);
        previousSummary = `Was ${prevFmt}`;
        subtitle = `${pace} · Beat your previous ${prevFmt} (${deltaLabel})`;
        comparison = {
          previousLabel: 'Previous best',
          previousValue: prevFmt,
          currentLabel: 'New record',
          currentValue: `${bestEstimated ? '~' : ''}${formatDuration(bestSec)} (-${pct}%)`,
        };
      } else {
        subtitle = `${pace} · First timed ${distance.label.toLowerCase()} record`;
      }
    }
  }

  return {
    dedupeKey: milestoneSeenKey(milestone),
    tier: 'milestone',
    category: 'pb',
    kicker: 'New Personal Best',
    badgeLabel,
    title: milestone.title,
    headlineValue: milestone.value,
    subtitle,
    deltaLabel,
    previousSummary,
    comparison,
    tone: 'primary',
    route: '/progress/milestones',
  };
}

function genericMilestoneEvent(milestone: Milestone): CelebrationEvent {
  if (milestone.kind === 'strength') {
    return {
      dedupeKey: milestoneSeenKey(milestone),
      tier: 'milestone',
      category: 'strength',
      kicker: 'Strength PR',
      badgeLabel: 'PR',
      title: milestone.title,
      headlineValue: milestone.value,
      subtitle: 'New estimated one-rep max record',
      deltaLabel: 'New PR',
      tone: 'tertiary',
      route: '/progress/milestones',
    };
  }

  if (milestone.kind === 'protein') {
    const short = milestone.value.replace(/\s*days?/i, 'd');
    return {
      dedupeKey: milestoneSeenKey(milestone),
      tier: 'milestone',
      category: 'nutrition',
      kicker: 'Consistency',
      badgeLabel: short,
      title: milestone.title,
      headlineValue: milestone.value,
      subtitle: 'Consecutive days hitting your protein target',
      deltaLabel: milestone.value,
      tone: 'success',
      route: '/progress/milestones',
    };
  }

  const badgeByKind: Record<string, string> = {
    run: 'RUN',
    cycling: 'RIDE',
    swim: 'SWIM',
    vo2: 'VO2',
    steps: 'MAX',
  };

  const prev = milestone.detail ? milestone.detail.replace(/^was /, '') : null;

  return {
    dedupeKey: milestoneSeenKey(milestone),
    tier: 'milestone',
    category: 'pb',
    kicker: 'New Milestone',
    badgeLabel: badgeByKind[milestone.kind] ?? 'NEW',
    title: milestone.title,
    headlineValue: milestone.value,
    subtitle: prev ? `Beat your previous record of ${prev}` : 'New all-time personal milestone',
    deltaLabel: 'New best',
    previousSummary: prev ? `Was ${prev}` : undefined,
    comparison: prev
      ? {
          previousLabel: 'Previous best',
          previousValue: prev,
          currentLabel: 'New record',
          currentValue: milestone.value,
        }
      : undefined,
    tone: 'primary',
    route: '/progress/milestones',
  };
}

/**
 * Finds newly achieved running PBs, strength PRs, and other milestones within the recency window.
 * Weight milestones are intentionally handled by `detectWeightCelebration` so they never double-fire.
 */
export function detectMilestoneCelebrations(input: {
  reached: readonly Milestone[];
  activities: readonly TrainingActivity[];
  today: DateKey;
  seen: ReadonlySet<string>;
  recencyDays?: number;
}): MultiDetectionResult {
  const { reached, activities, today, seen, recencyDays = DEFAULT_RECENCY_DAYS } = input;
  const cutoff = addDays(today, -recencyDays);

  const events: CelebrationEvent[] = [];
  const markSeen: string[] = [];

  for (const m of reached) {
    if (m.kind === 'weight') continue;
    if (m.date < cutoff) continue;
    const key = milestoneSeenKey(m);
    if (seen.has(key)) continue;

    const event = isFastestRun(m) ? runningPbEvent(m, activities) : genericMilestoneEvent(m);
    events.push(event);
    markSeen.push(key);
  }

  // Sort fastest runs (longest race distance first) ahead of other milestones for crisp hero presentation.
  const priorityOrder = (e: CelebrationEvent) => {
    if (e.category === 'pb' && e.dedupeKey.includes('best-')) return 0;
    if (e.category === 'strength') return 1;
    return 2;
  };
  events.sort((a, b) => priorityOrder(a) - priorityOrder(b));

  return { events, markSeen };
}

/** Daily step goal celebration (Tier 1 micro), once per day. */
export function detectStepGoalCelebration(input: {
  date: DateKey;
  today: DateKey;
  steps: number | null;
  stepGoal: number;
  seen: ReadonlySet<string>;
}): DetectionResult {
  const { date, today, steps, stepGoal, seen } = input;
  if (date !== today || steps === null || stepGoal <= 0 || steps < stepGoal) {
    return { event: null, markSeen: [] };
  }
  const key = `steps:goal:${date}`;
  if (seen.has(key)) return { event: null, markSeen: [] };

  return {
    event: {
      dedupeKey: key,
      tier: 'micro',
      category: 'steps',
      kicker: 'Daily Goal',
      badgeLabel: '✓',
      title: 'Step goal hit',
      subtitle: `${Math.round(steps).toLocaleString('en-US')} / ${Math.round(stepGoal).toLocaleString('en-US')} steps today`,
      tone: 'success',
    },
    markSeen: [key],
  };
}

/**
 * Collects every already-achieved milestone/goal key on first install/upgrade so upgrading users
 * are never flooded with historical records.
 */
export function collectBaselineSeenKeys(input: {
  reached: readonly Milestone[];
  points: readonly TrendPoint[];
  startWeightKg: number | null;
  goalWeightKg: number | null;
  today: DateKey;
  todayFood: { kcal: number; proteinG: number } | null;
  todayTargets: { kcal: number; proteinG: number } | null;
  todaySteps: number | null;
  stepGoal: number;
}): string[] {
  const keys = new Set<string>();

  for (const m of input.reached) {
    keys.add(milestoneSeenKey(m));
  }

  // Seed already-crossed weight marks and goal weight.
  if (input.startWeightKg !== null && input.goalWeightKg !== null && input.points.length > 0) {
    const startLb = kgToLb(input.startWeightKg);
    const goalLb = kgToLb(input.goalWeightKg);
    const distance = Math.abs(goalLb - startLb);
    if (distance >= 1) {
      const sign = goalLb > startLb ? 1 : -1;
      const latestMoved = (kgToLb(input.points[input.points.length - 1].averageKg) - startLb) * sign;
      const bandLb = kgToLb(TUNABLES.progress.weightGoalBandKg);
      if (latestMoved >= distance - bandLb) {
        keys.add(`weight:goal:${Math.round(goalLb)}`);
      }
      const step = TUNABLES.milestones.weightStepLb;
      for (let mark = step; mark < distance; mark += step) {
        if (latestMoved >= mark) keys.add(`weight:mark:${mark}`);
      }
    }
  }

  if (input.todayFood && input.todayTargets) {
    const food = detectFoodCelebration({
      date: input.today,
      today: input.today,
      totals: input.todayFood,
      targets: input.todayTargets,
      seen: new Set(),
    });
    for (const k of food.markSeen) keys.add(k);
  }

  const steps = detectStepGoalCelebration({
    date: input.today,
    today: input.today,
    steps: input.todaySteps,
    stepGoal: input.stepGoal,
    seen: new Set(),
  });
  for (const k of steps.markSeen) keys.add(k);

  return [...keys];
}

/** Sample celebration event for the Settings preview button. */
export function previewCelebrationEvent(): CelebrationEvent {
  return {
    dedupeKey: `preview:pb:${Date.now()}`,
    tier: 'milestone',
    category: 'pb',
    kicker: 'New Personal Best',
    badgeLabel: '5K',
    title: 'Fastest 5K',
    headlineValue: '23:42',
    subtitle: '7:36 /mi · Beat your previous 24:18 (36s faster)',
    deltaLabel: '36s faster',
    previousSummary: 'Was 24:18',
    comparison: {
      previousLabel: 'Previous best',
      previousValue: '24:18',
      currentLabel: 'New record',
      currentValue: '23:42 (-2.5%)',
    },
    tone: 'primary',
  };
}
