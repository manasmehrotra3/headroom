/**
 * Generated demo data so every screen works without a watch (e.g. on an emulator).
 * Deterministic: the same dates always give the same data.
 */
import { RACE_DISTANCES, type BestEfforts } from '@/domain/bestTimes';
import { addDays, fromDateKey, toDateKey, weekdayOf, type DateKey } from '@/domain/dates';
import type { ActivityFitDetail, FitLap, FitSample } from '@/domain/fit/types';
import { SLEEP_STAGE } from '@/domain/sleepScore';

import type { ActivitySource, SourceActivity, SourceDaily, SourceData, SourceSleep, SourceWeight } from './types';

/** Small seeded PRNG (mulberry32) so mock data is stable between runs. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MOCK_EPOCH_MS = new Date(2026, 6, 1).getTime();

function seedFor(date: DateKey): number {
  return Number(date.replace(/-/g, ''));
}

const at = (date: DateKey, hour: number, minute: number) => {
  const d = fromDateKey(date);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
};

function mockSleep(date: DateKey, r: () => number): SourceSleep {
  // Bed the night before, around 23:00 ± 40 min; wake around 6:45 ± 30 min.
  const bed = at(addDays(date, -1), 23, 0) + (r() - 0.5) * 80 * 60000;
  const wake = at(date, 6, 45) + (r() - 0.5) * 60 * 60000;
  const total = wake - bed;
  const stages: SourceSleep['stages'] = [];
  let cursor = bed;
  // Cycle: light, deep, light, REM, occasional awake.
  const pattern = [SLEEP_STAGE.LIGHT, SLEEP_STAGE.DEEP, SLEEP_STAGE.LIGHT, SLEEP_STAGE.REM, SLEEP_STAGE.AWAKE];
  let i = 0;
  while (cursor < wake) {
    const stage = pattern[i % pattern.length];
    const minutes = stage === SLEEP_STAGE.AWAKE ? 2 + r() * 6 : stage === SLEEP_STAGE.DEEP ? 15 + r() * 20 : 20 + r() * 25;
    const end = Math.min(wake, cursor + minutes * 60000);
    stages.push({ start: cursor, end, stage });
    cursor = end;
    i += 1;
  }
  void total;
  return { externalId: `mock:sleep:${date}`, startMs: bed, endMs: wake, stages, score: null };
}

/** The shorter the stretch, the quicker it is than the run's average. */
function mockBestEfforts(distanceM: number, sec: number): BestEfforts {
  return Object.fromEntries(RACE_DISTANCES.filter((d) => d.meters <= distanceM).map((d) => [d.id, (sec / distanceM) * d.meters * (0.92 + 0.08 * (d.meters / distanceM))]));
}

/** Realistic mock FIT telemetry (zones, elevation, cadence, power, TE, laps, samples) for demo mode. */
function mockFitDetail(input: {
  sport: 'running' | 'cycling' | 'swimming';
  durationSec: number;
  distanceM: number;
  avgHr: number;
  maxHr: number;
  zoneShares: [number, number, number, number, number];
  ascentM: number | null;
  descentM: number | null;
  avgCadence: number;
  maxCadence: number;
  avgPowerW: number | null;
  normalizedPowerW: number | null;
  aerobicTe: number;
  anaerobicTe: number;
  teLabel: string;
}): ActivityFitDetail {
  const { durationSec, distanceM, avgHr, maxHr, zoneShares } = input;
  const lapUnitM = input.sport === 'swimming' ? 200 : input.sport === 'cycling' ? 5000 : 1609.344;
  const lapCount = Math.max(1, Math.min(12, Math.round(distanceM / lapUnitM)));
  const avgSpd = distanceM / Math.max(1, durationSec);
  const laps: FitLap[] = Array.from({ length: lapCount }, (_, i) => {
    const frac = (i + 1) / lapCount;
    const spdFactor = 0.96 + 0.08 * Math.sin(frac * Math.PI);
    const lapDist = Math.round(distanceM / lapCount);
    const lapDur = Math.round(durationSec / lapCount);
    return {
      index: i + 1,
      startOffsetSec: Math.round((i * durationSec) / lapCount),
      durationSec: lapDur,
      distanceM: lapDist,
      avgHr: Math.round(avgHr - 4 + frac * 8),
      maxHr: Math.min(maxHr, Math.round(avgHr + 6 + frac * 6)),
      avgSpeedMps: Math.round(avgSpd * spdFactor * 100) / 100,
      avgCadence: Math.round(input.avgCadence - 2 + frac * 4),
      avgPowerW: input.avgPowerW ? Math.round(input.avgPowerW * spdFactor) : null,
      ascentM: input.ascentM ? Math.round(input.ascentM / lapCount) : null,
      descentM: input.descentM ? Math.round(input.descentM / lapCount) : null,
    };
  });

  const sampleCount = 36;
  const samples: FitSample[] = Array.from({ length: sampleCount }, (_, i) => {
    const frac = i / (sampleCount - 1);
    const wave = Math.sin(frac * Math.PI * 2);
    return {
      t: Math.round(frac * durationSec),
      d: Math.round(frac * distanceM),
      hr: Math.min(maxHr, Math.round(avgHr - 12 + frac * 18 + wave * 4)),
      spd: Math.round(avgSpd * (0.95 + 0.08 * Math.sin(frac * Math.PI)) * 100) / 100,
      alt: input.ascentM !== null ? Math.round((65 + (input.ascentM / 2) * (0.5 - 0.5 * Math.cos(frac * Math.PI * 2))) * 10) / 10 : null,
      cad: Math.round(input.avgCadence + wave * 3),
      pwr: input.avgPowerW ? Math.round(input.avgPowerW + wave * 18) : null,
    };
  });

  const labels = ['Z1 Easy', 'Z2 Aerobic', 'Z3 Tempo', 'Z4 Threshold', 'Z5 Max'] as const;
  const hrZones = zoneShares.map((fraction, idx) => ({
    zone: (idx + 1) as 1 | 2 | 3 | 4 | 5,
    label: labels[idx],
    seconds: Math.round(durationSec * fraction),
    fraction,
  }));

  return {
    source: 'mock',
    parsedAt: Date.now(),
    sport: input.sport,
    subSport: null,
    ascentM: input.ascentM,
    descentM: input.descentM,
    avgCadence: input.avgCadence,
    maxCadence: input.maxCadence,
    avgPowerW: input.avgPowerW,
    normalizedPowerW: input.normalizedPowerW,
    maxPowerW: input.avgPowerW ? Math.round(input.avgPowerW * 1.45) : null,
    trainingEffectAerobic: input.aerobicTe,
    trainingEffectAnaerobic: input.anaerobicTe,
    trainingEffectLabel: input.teLabel,
    laps,
    samples,
    hrZones,
  };
}

function mockActivity(date: DateKey, r: () => number): SourceActivity | null {
  const weekday = weekdayOf(date);
  const jitter = (r() - 0.5) * 0.2;
  switch (weekday) {
    case 'mon':
    case 'thu':
      return {
        externalId: `mock:act:${date}`,
        type: 'strength',
        title: 'Strength',
        startMs: at(date, 18, 0),
        endMs: at(date, 18, 0) + 44 * 60000,
        distanceM: null,
        avgHr: Math.round(118 + jitter * 40),
        maxHr: 150,
        activeKcal: 260,
      };
    case 'wed': {
      const minutes = 32 + jitter * 20;
      const distanceM = 4800 + jitter * 2000;
      const avgHr = Math.round(158 + jitter * 20);
      return {
        externalId: `mock:act:${date}`,
        type: 'run',
        title: 'Run',
        startMs: at(date, 6, 30),
        endMs: at(date, 6, 30) + minutes * 60000,
        distanceM,
        avgHr,
        maxHr: 178,
        activeKcal: 380,
        bestEfforts: mockBestEfforts(distanceM, minutes * 60),
        fitDetail: mockFitDetail({
          sport: 'running',
          durationSec: Math.round(minutes * 60),
          distanceM,
          avgHr,
          maxHr: 178,
          zoneShares: [0.06, 0.14, 0.34, 0.41, 0.05],
          ascentM: 42,
          descentM: 40,
          avgCadence: 176,
          maxCadence: 188,
          avgPowerW: 252,
          normalizedPowerW: 258,
          aerobicTe: 3.4,
          anaerobicTe: 1.2,
          teLabel: 'TEMPO',
        }),
      };
    }
    case 'sat': {
      // One longer run a month, and every third month a half marathon.
      const [, month, day] = date.split('-').map(Number);
      const long = day > 7 ? 1 : month % 3 === 0 ? 3.55 : 1.8;
      const minutes = (38 + jitter * 20) * long;
      const distanceM = (6000 + jitter * 500) * long;
      const avgHr = Math.round(146 + jitter * 20);
      return {
        externalId: `mock:act:${date}`,
        type: 'run',
        title: long > 1 ? 'Long run' : 'Run',
        startMs: at(date, 8, 0),
        endMs: at(date, 8, 0) + minutes * 60000,
        distanceM,
        avgHr,
        maxHr: 165,
        activeKcal: Math.round(430 * long),
        bestEfforts: mockBestEfforts(distanceM, minutes * 60),
        fitDetail: mockFitDetail({
          sport: 'running',
          durationSec: Math.round(minutes * 60),
          distanceM,
          avgHr,
          maxHr: 165,
          zoneShares: [0.08, 0.46, 0.36, 0.1, 0],
          ascentM: Math.round(55 * long),
          descentM: Math.round(52 * long),
          avgCadence: 172,
          maxCadence: 184,
          avgPowerW: 228,
          normalizedPowerW: 234,
          aerobicTe: Math.min(5, Math.round((3.0 + long * 0.5) * 10) / 10),
          anaerobicTe: 0.4,
          teLabel: 'AEROBIC_BASE',
        }),
      };
    }
    case 'tue': {
      const minutes = 34 + jitter * 20;
      const distanceM = Math.round((1100 + jitter * 1500) / 50) * 50;
      const avgHr = Math.round(134 + jitter * 20);
      return {
        externalId: `mock:act:${date}`,
        type: 'swim',
        title: 'Pool swim',
        startMs: at(date, 7, 0),
        endMs: at(date, 7, 0) + minutes * 60000,
        distanceM,
        avgHr,
        maxHr: 152,
        activeKcal: 310,
        fitDetail: mockFitDetail({
          sport: 'swimming',
          durationSec: Math.round(minutes * 60),
          distanceM,
          avgHr,
          maxHr: 152,
          zoneShares: [0.18, 0.52, 0.24, 0.06, 0],
          ascentM: null,
          descentM: null,
          avgCadence: 28,
          maxCadence: 34,
          avgPowerW: null,
          normalizedPowerW: null,
          aerobicTe: 2.6,
          anaerobicTe: 0.2,
          teLabel: 'AEROBIC_BASE',
        }),
      };
    }
    case 'fri': {
      const minutes = 62 + jitter * 60;
      const distanceM = 25000 + jitter * 20000;
      const avgHr = Math.round(136 + jitter * 20);
      return {
        externalId: `mock:act:${date}`,
        type: 'cycling',
        title: 'Ride',
        startMs: at(date, 17, 30),
        endMs: at(date, 17, 30) + minutes * 60000,
        distanceM,
        avgHr,
        maxHr: 160,
        activeKcal: 540,
        fitDetail: mockFitDetail({
          sport: 'cycling',
          durationSec: Math.round(minutes * 60),
          distanceM,
          avgHr,
          maxHr: 160,
          zoneShares: [0.14, 0.54, 0.25, 0.07, 0],
          ascentM: 210,
          descentM: 205,
          avgCadence: 88,
          maxCadence: 104,
          avgPowerW: 175,
          normalizedPowerW: 186,
          aerobicTe: 3.1,
          anaerobicTe: 0.6,
          teLabel: 'AEROBIC_BASE',
        }),
      };
    }
    case 'sun':
      return r() < 0.85
        ? {
            externalId: `mock:act:${date}`,
            type: 'tennis',
            title: 'Tennis',
            startMs: at(date, 9, 0),
            endMs: at(date, 9, 0) + (85 + jitter * 60) * 60000,
            distanceM: null,
            avgHr: Math.round(132 + jitter * 30),
            maxHr: 168,
            activeKcal: 620,
          }
        : null;
    default:
      return null;
  }
}

export const mockSource: ActivitySource = {
  id: 'mock',

  async read(fromMs, toMs): Promise<SourceData> {
    const activities: SourceActivity[] = [];
    const sleep: SourceSleep[] = [];
    const daily: SourceDaily[] = [];
    const weights: SourceWeight[] = [];

    const first = toDateKey(new Date(fromMs));
    const last = toDateKey(new Date(toMs));
    const startKg = 84;

    for (let date = first; date <= last; date = addDays(date, 1)) {
      const r = rng(seedFor(date));
      // Anchored to a fixed date so re-syncs reproduce the same weights.
      const weeksFromStart = Math.max(0, (fromDateKey(date).getTime() - MOCK_EPOCH_MS) / (7 * 86400000));

      const night = mockSleep(date, r);
      if (night.endMs <= toMs) sleep.push(night);

      const activity = mockActivity(date, r);
      if (activity && activity.endMs <= toMs) activities.push(activity);

      daily.push({
        date,
        restingHr: Math.round(54 + (r() - 0.5) * 6 + (weekdayOf(date) === 'mon' ? 2 : 0)),
        hrvRmssd: Math.round(55 + (r() - 0.5) * 20),
        steps: Math.round(7000 + r() * 5000),
        activeKcal: Math.round(300 + r() * 300),
        // Watches update VO2 max every few days, and it creeps up with training.
        vo2Max: r() < 0.3 ? Math.round((44 + weeksFromStart * 0.12 + (r() - 0.5) * 0.6) * 10) / 10 : null,
      });

      // Steady loss of ~0.4 kg/week with daily noise, weighed most mornings.
      if (r() < 0.8) {
        weights.push({ externalId: `mock:w:${date}`, ms: at(date, 7, 0), kg: startKg - weeksFromStart * 0.4 + (r() - 0.5) * 1.2 });
      }
    }
    return { activities, sleep, daily, weights };
  },
};
