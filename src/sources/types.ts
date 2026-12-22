import type { ActivityType } from '@/db/schema';
import type { BestEfforts } from '@/domain/bestTimes';
import type { DateKey } from '@/domain/dates';
import type { ActivityFitDetail } from '@/domain/fit/types';

/** Everything a data source can hand back for a time range. Epoch ms throughout. */
export interface SourceActivity {
  externalId: string;
  type: ActivityType;
  title: string;
  startMs: number;
  endMs: number;
  distanceM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  activeKcal: number | null;
  /** Fastest times inside a run. Left out by sources that don't have them. */
  bestEfforts?: BestEfforts | null;
  /** HR zones, elevation, cadence, power, training effect, laps and series when available. */
  fitDetail?: ActivityFitDetail | null;
}

export interface SourceSleep {
  externalId: string;
  startMs: number;
  endMs: number;
  stages: { start: number; end: number; stage: number }[];
  /**
   * The source's own sleep score out of 100, when it publishes one. Garmin does; Health Connect
   * and Apple Health do not, and send null, which leaves Headroom's own calculation in charge.
   */
  score: number | null;
}

export interface SourceDaily {
  date: DateKey;
  restingHr: number | null;
  hrvRmssd: number | null;
  steps: number | null;
  activeKcal: number | null;
  vo2Max: number | null;
}

export interface SourceWeight {
  externalId: string;
  ms: number;
  kg: number;
}

export interface SourceData {
  activities: SourceActivity[];
  sleep: SourceSleep[];
  daily: SourceDaily[];
  weights: SourceWeight[];
}

/**
 * A place activity and recovery data comes from. Health Connect (Android) and Apple Health (iOS)
 * read what Garmin wrote into the phone; the Garmin API source reads Garmin Connect directly over
 * the internet; the mock source generates believable data so every screen works on an emulator.
 * (A Strava source would implement this too, if that phase is ever built.)
 */
export interface ActivitySource {
  id: 'health_connect' | 'apple_health' | 'garmin_api' | 'mock';
  read(fromMs: number, toMs: number): Promise<SourceData>;
}
