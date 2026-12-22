/**
 * Deterministic race time predictions for running (5K, 10K, Half, Marathon) and triathlon
 * (Sprint, Olympic, Ironman 70.3) built from VDOT, recent bike speed, recent swim pace, and
 * recent weekly running mileage.
 */
import type { BestEfforts } from './bestTimes';
import { estimateRaceTime, RACE_TYPES, type RaceEstimate, type RaceType } from './plan/race';
import { predictedRaceSec, vdotFromRace } from './running/vdot';
import { METERS_PER_MILE } from './units';

export const RUN_PREDICTION_DISTANCES = [
  { id: 'five_k', effortKey: 'fiveK', label: '5K', meters: 5000, minWeeklyMiles: 12 },
  { id: 'ten_k', effortKey: 'tenK', label: '10K', meters: 10000, minWeeklyMiles: 18 },
  { id: 'half_marathon', effortKey: 'half', label: 'Half marathon', meters: 21097.5, minWeeklyMiles: 25 },
  { id: 'marathon', effortKey: 'marathon', label: 'Marathon', meters: 42195, minWeeklyMiles: 38 },
] as const;

export const TRI_PREDICTION_TYPES: readonly RaceType[] = ['sprint_tri', 'olympic_tri', 'ironman_70_3'];

export interface RunPrediction {
  id: (typeof RUN_PREDICTION_DISTANCES)[number]['id'];
  label: string;
  meters: number;
  /** Ideal Daniels VDOT finish time assuming adequate mileage for the distance. */
  predictedSec: number;
  /** Slightly slower realistic time when current weekly mileage is below the distance's base. */
  realisticSec: number | null;
  paceSecPerMile: number;
  paceSecPerKm: number;
  bestRecordedSec: number | null;
  mileageNote: string | null;
}

export interface TriPrediction {
  type: RaceType;
  label: string;
  short: string;
  estimate: RaceEstimate;
}

/** Median swim pace (sec / 100 m) across recent swims with valid distance and duration. */
export function averageSwimPaceSecPer100m(swims: readonly { distanceM: number | null; durationSec: number }[]): number | null {
  const paces = swims
    .filter((s) => s.distanceM !== null && s.distanceM >= 200 && s.durationSec >= 180)
    .map((s) => (s.durationSec / s.distanceM!) * 100)
    .filter((p) => p >= 60 && p <= 360)
    .sort((a, b) => a - b);
  if (paces.length === 0) return null;
  const mid = Math.floor(paces.length / 2);
  return paces.length % 2 === 1 ? paces[mid] : (paces[mid - 1] + paces[mid]) / 2;
}

/** Best VDOT implied by recorded race-distance best efforts (5K, 10K, half, marathon). */
export function vdotFromBestEfforts(efforts: BestEfforts | null | undefined): number | null {
  if (!efforts) return null;
  const candidates: number[] = [];
  for (const d of RUN_PREDICTION_DISTANCES) {
    const sec = efforts[d.effortKey];
    if (sec && sec > 0) candidates.push(vdotFromRace(d.meters, sec));
  }
  if (candidates.length === 0) return null;
  return Math.round(Math.max(...candidates) * 10) / 10;
}

/**
 * Predicts 5K, 10K, Half Marathon, and Marathon times from a VDOT value.
 * When weekly running volume is below what longer distances typically need, also provides a
 * conservative endurance-adjusted time so marathon estimates stay honest.
 */
export function predictRunRaces(input: {
  vdot: number | null;
  weeklyRunMiles: number;
  bestEfforts?: BestEfforts | null;
}): RunPrediction[] {
  if (input.vdot === null || !Number.isFinite(input.vdot) || input.vdot <= 0) return [];
  const { vdot, weeklyRunMiles, bestEfforts } = input;

  return RUN_PREDICTION_DISTANCES.map((d) => {
    const predictedSec = predictedRaceSec(vdot, d.meters);
    const paceSecPerMile = (predictedSec / d.meters) * METERS_PER_MILE;
    const paceSecPerKm = (predictedSec / d.meters) * 1000;
    const bestRecordedSec = bestEfforts?.[d.effortKey] ?? null;

    let realisticSec: number | null = null;
    let mileageNote: string | null = null;
    if (d.meters >= 21000 && weeklyRunMiles < d.minWeeklyMiles) {
      // Scale a modest fatigue penalty (up to 6% for half, 10% for marathon) when mileage is light.
      const shortfall = Math.max(0, 1 - weeklyRunMiles / d.minWeeklyMiles);
      const maxPenalty = d.meters >= 40000 ? 0.1 : 0.055;
      const penalty = Math.round(shortfall * maxPenalty * 1000) / 1000;
      if (penalty >= 0.015) {
        realisticSec = predictedSec * (1 + penalty);
        mileageNote = `Based on ~${weeklyRunMiles.toFixed(0)} mi/wk lately (VDOT assumes ~${d.minWeeklyMiles}+ mi/wk for ${d.label.toLowerCase()}).`;
      }
    }

    return {
      id: d.id,
      label: d.label,
      meters: d.meters,
      predictedSec,
      realisticSec,
      paceSecPerMile,
      paceSecPerKm,
      bestRecordedSec,
      mileageNote,
    };
  });
}

/** Predicts Sprint, Olympic, and Ironman 70.3 finish times and leg splits. */
export function predictTriRaces(input: {
  vdot: number | null;
  bikeSpeedKmh: number | null;
  swimPaceSecPer100m: number | null;
}): TriPrediction[] {
  return TRI_PREDICTION_TYPES.map((type) => ({
    type,
    label: RACE_TYPES[type].label,
    short: RACE_TYPES[type].short,
    estimate: estimateRaceTime(type, input),
  }));
}

/** Generates milestone split checkpoints (e.g. 5K, 10K, Half, Finish) for an even-paced run. */
export function evenRaceCheckpoints(distanceM: number, totalSec: number): { label: string; elapsedSec: number }[] {
  const pacePerM = totalSec / distanceM;
  const marks: { label: string; meters: number }[] =
    distanceM <= 5500
      ? [
          { label: '1 mi', meters: METERS_PER_MILE },
          { label: '2 mi', meters: METERS_PER_MILE * 2 },
          { label: '3 mi', meters: METERS_PER_MILE * 3 },
          { label: 'Finish (5K)', meters: distanceM },
        ]
      : distanceM <= 11000
        ? [
            { label: '5K', meters: 5000 },
            { label: '5 mi', meters: METERS_PER_MILE * 5 },
            { label: 'Finish (10K)', meters: distanceM },
          ]
        : distanceM <= 22000
          ? [
              { label: '5K', meters: 5000 },
              { label: '10K', meters: 10000 },
              { label: '10 mi', meters: METERS_PER_MILE * 10 },
              { label: 'Finish (Half)', meters: distanceM },
            ]
          : [
              { label: '10K', meters: 10000 },
              { label: 'Halfway', meters: distanceM / 2 },
              { label: '20 mi', meters: METERS_PER_MILE * 20 },
              { label: 'Finish (Marathon)', meters: distanceM },
            ];

  return marks.map((m) => ({ label: m.label, elapsedSec: m.meters * pacePerM }));
}
