/**
 * Structured telemetry for an activity, populated immediately from Garmin summary fields
 * (`garmin_summary`), demo data (`mock`), or enriched with per-lap splits and time-series
 * samples from a parsed Garmin FIT file (`garmin_api` / `import`).
 *
 * Stored as JSON on `activities.fit_detail`.
 */

export interface FitLap {
  index: number;
  startOffsetSec: number;
  durationSec: number;
  distanceM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  avgSpeedMps: number | null;
  avgCadence: number | null;
  avgPowerW: number | null;
  ascentM: number | null;
  descentM: number | null;
}

export interface FitSample {
  /** Elapsed seconds from activity start. */
  t: number;
  /** Cumulative distance in metres, when recorded. */
  d: number | null;
  /** Heart rate in bpm. */
  hr: number | null;
  /** Speed in m/s. */
  spd: number | null;
  /** Altitude in metres. */
  alt: number | null;
  /** Cadence (spm for runs, rpm for cycling, strokes/min for swim). */
  cad: number | null;
  /** Power in watts. */
  pwr: number | null;
}

export interface FitHrZone {
  zone: 1 | 2 | 3 | 4 | 5;
  label: string;
  seconds: number;
  fraction: number;
}

export interface ActivityFitDetail {
  source: 'garmin_summary' | 'garmin_api' | 'import' | 'mock';
  parsedAt: number;
  sport: string | null;
  subSport: string | null;
  ascentM: number | null;
  descentM: number | null;
  avgCadence: number | null;
  maxCadence: number | null;
  avgPowerW: number | null;
  normalizedPowerW: number | null;
  maxPowerW?: number | null;
  trainingEffectAerobic: number | null;
  trainingEffectAnaerobic: number | null;
  trainingEffectLabel?: string | null;
  laps: FitLap[];
  samples: FitSample[];
  hrZones: FitHrZone[];
}

/** Merges full FIT file data with any summary telemetry already stored on the activity. */
export function mergeFitDetail(
  existing: ActivityFitDetail | null | undefined,
  incoming: ActivityFitDetail | null | undefined,
): ActivityFitDetail | null {
  if (!incoming) return existing ?? null;
  if (!existing) return incoming;

  const incomingHasFile = incoming.source === 'garmin_api' || incoming.source === 'import';
  const existingHasFile = existing.source === 'garmin_api' || existing.source === 'import';

  // When a summary re-sync arrives for an activity that already has a full FIT file, keep the
  // FIT laps/samples while refreshing summary fields (watch HR zones, TE label, max power).
  if (existingHasFile && !incomingHasFile) {
    return {
      ...existing,
      ascentM: incoming.ascentM ?? existing.ascentM,
      descentM: incoming.descentM ?? existing.descentM,
      avgCadence: incoming.avgCadence ?? existing.avgCadence,
      maxCadence: incoming.maxCadence ?? existing.maxCadence,
      avgPowerW: incoming.avgPowerW ?? existing.avgPowerW,
      normalizedPowerW: incoming.normalizedPowerW ?? existing.normalizedPowerW,
      maxPowerW: incoming.maxPowerW ?? existing.maxPowerW ?? null,
      trainingEffectAerobic: incoming.trainingEffectAerobic ?? existing.trainingEffectAerobic,
      trainingEffectAnaerobic: incoming.trainingEffectAnaerobic ?? existing.trainingEffectAnaerobic,
      trainingEffectLabel: incoming.trainingEffectLabel ?? existing.trainingEffectLabel ?? null,
      hrZones: incoming.hrZones.length > 0 ? incoming.hrZones : existing.hrZones,
    };
  }

  // When a full FIT file arrives on top of a Garmin summary, keep Garmin's exact watch HR zones
  // and training effect label if the FIT file lacked them, and attach laps + samples.
  return {
    ...existing,
    ...incoming,
    ascentM: incoming.ascentM ?? existing.ascentM,
    descentM: incoming.descentM ?? existing.descentM,
    avgCadence: incoming.avgCadence ?? existing.avgCadence,
    maxCadence: incoming.maxCadence ?? existing.maxCadence,
    avgPowerW: incoming.avgPowerW ?? existing.avgPowerW,
    normalizedPowerW: incoming.normalizedPowerW ?? existing.normalizedPowerW,
    maxPowerW: incoming.maxPowerW ?? existing.maxPowerW ?? null,
    trainingEffectAerobic: incoming.trainingEffectAerobic ?? existing.trainingEffectAerobic,
    trainingEffectAnaerobic: incoming.trainingEffectAnaerobic ?? existing.trainingEffectAnaerobic,
    trainingEffectLabel: incoming.trainingEffectLabel ?? existing.trainingEffectLabel ?? null,
    hrZones: existing.source === 'garmin_summary' && existing.hrZones.length > 0 ? existing.hrZones : incoming.hrZones.length > 0 ? incoming.hrZones : existing.hrZones,
    laps: incoming.laps.length > 0 ? incoming.laps : existing.laps,
    samples: incoming.samples.length > 0 ? incoming.samples : existing.samples,
  };
}
