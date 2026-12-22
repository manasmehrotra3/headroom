/**
 * Pure TypeScript Garmin FIT binary & ZIP parser.
 *
 * Accepts either a raw `.fit` binary or a `.zip` archive containing a `.fit` file (the format
 * Garmin Connect's Personal API returns from `/download-service/files/activity/{id}`).
 *
 * Extracts:
 * - Session summary (sport, timestamps, duration, distance, HR, cadence, power, ascent/descent, TE)
 * - Per-lap splits (mesg 19)
 * - Record time-series (mesg 20), downsampled for compact SQLite storage and crisp charts
 * - Heart-rate zone distribution
 * - Fastest running splits (1K through marathon) when distance + time records are present
 */
import { unzipSync } from 'fflate';

import type { ActivityType } from '@/db/schema';
import { RACE_DISTANCES, type BestEfforts } from '@/domain/bestTimes';

import type { ActivityFitDetail, FitHrZone, FitLap, FitSample } from './types';

/** Garmin FIT epoch: 1989-12-31T00:00:00Z in Unix seconds. */
const FIT_EPOCH_UNIX_SEC = 631065600;
const MAX_SAMPLES = 120;

const MESG_SESSION = 18;
const MESG_LAP = 19;
const MESG_RECORD = 20;

const SPORT_NAMES: Record<number, { name: string; activityType: ActivityType }> = {
  0: { name: 'generic', activityType: 'other' },
  1: { name: 'running', activityType: 'run' },
  2: { name: 'cycling', activityType: 'cycling' },
  5: { name: 'swimming', activityType: 'swim' },
  6: { name: 'basketball', activityType: 'other' },
  8: { name: 'tennis', activityType: 'tennis' },
  10: { name: 'training', activityType: 'strength' },
  11: { name: 'walking', activityType: 'walk' },
  17: { name: 'hiking', activityType: 'walk' },
  64: { name: 'racket', activityType: 'tennis' },
};

const SUB_SPORT_NAMES: Record<number, string> = {
  0: 'generic',
  1: 'treadmill',
  2: 'street',
  3: 'trail',
  4: 'track',
  5: 'spin',
  6: 'indoor_cycling',
  7: 'road',
  8: 'mountain',
  17: 'lap_swimming',
  18: 'open_water',
  20: 'strength_training',
  43: 'yoga',
  44: 'pilates',
  46: 'gravel_cycling',
  58: 'virtual_activity',
  62: 'hiit',
};

const ZONE_DEFS = [
  { zone: 1 as const, label: 'Z1 Easy', maxFrac: 0.68 },
  { zone: 2 as const, label: 'Z2 Aerobic', maxFrac: 0.75 },
  { zone: 3 as const, label: 'Z3 Tempo', maxFrac: 0.83 },
  { zone: 4 as const, label: 'Z4 Threshold', maxFrac: 0.92 },
  { zone: 5 as const, label: 'Z5 Max', maxFrac: Infinity },
];

export interface FitActivitySummary {
  type: ActivityType;
  title: string;
  startMs: number;
  endMs: number;
  durationSec: number;
  distanceM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  activeKcal: number | null;
}

export interface ParsedFitActivity {
  summary: FitActivitySummary | null;
  detail: ActivityFitDetail;
  bestEfforts: BestEfforts | null;
}

interface FieldDef {
  num: number;
  size: number;
  baseType: number;
}

interface LocalDef {
  globalMesgNum: number;
  littleEndian: boolean;
  fields: FieldDef[];
  devByteSize: number;
}

/** Pulls `.fit` bytes out of a ZIP archive, or returns raw bytes directly if already a FIT file. */
export function extractFitBytes(input: Uint8Array): Uint8Array {
  if (input.length >= 4 && input[0] === 0x50 && input[1] === 0x4b && input[2] === 0x03 && input[3] === 0x04) {
    const entries = unzipSync(input);
    const fitEntry = Object.entries(entries).find(([name]) => name.toLowerCase().endsWith('.fit'));
    if (!fitEntry) throw new Error('The ZIP archive does not contain a .fit file.');
    return fitEntry[1];
  }
  return input;
}

/** Checks for the `.FIT` ASCII signature inside the FIT file header. */
export function isFitBinary(bytes: Uint8Array): boolean {
  if (bytes.length < 14) return false;
  const headerSize = bytes[0];
  if (headerSize < 12 || headerSize > bytes.length) return false;
  return bytes[8] === 0x2e && bytes[9] === 0x46 && bytes[10] === 0x49 && bytes[11] === 0x54;
}

function readScalar(view: DataView, offset: number, size: number, baseType: number, littleEndian: boolean): number | null {
  const typeNum = baseType & 0x1f;
  // Ignore array fields (e.g. strings or multi-element bytes) for numeric metrics.
  if (typeNum === 7 || typeNum === 13) return null;
  if (offset + size > view.byteLength) return null;

  if (size === 1) {
    if (typeNum === 1) {
      const v = view.getInt8(offset);
      return v === 0x7f ? null : v;
    }
    const v = view.getUint8(offset);
    if (typeNum === 10) return v === 0x00 ? null : v;
    return v === 0xff ? null : v;
  }
  if (size === 2) {
    if (typeNum === 3) {
      const v = view.getInt16(offset, littleEndian);
      return v === 0x7fff ? null : v;
    }
    const v = view.getUint16(offset, littleEndian);
    if (typeNum === 11) return v === 0x0000 ? null : v;
    return v === 0xffff ? null : v;
  }
  if (size === 4) {
    if (typeNum === 8) {
      const v = view.getFloat32(offset, littleEndian);
      return Number.isFinite(v) ? v : null;
    }
    if (typeNum === 5) {
      const v = view.getInt32(offset, littleEndian);
      return v === 0x7fffffff ? null : v;
    }
    const v = view.getUint32(offset, littleEndian);
    if (typeNum === 12) return v === 0x00000000 ? null : v;
    return v === 0xffffffff ? null : v;
  }
  return null;
}

function fitTimestampToMs(fitSec: number | null | undefined): number | null {
  if (fitSec === null || fitSec === undefined || !Number.isFinite(fitSec) || fitSec <= 0) return null;
  return (fitSec + FIT_EPOCH_UNIX_SEC) * 1000;
}

function cleanPositive(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

function cleanNonNeg(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function decodeAltitude(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null;
  return Math.round((raw / 5 - 500) * 10) / 10;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

interface RawRecord {
  tsSec: number;
  d: number | null;
  hr: number | null;
  spd: number | null;
  alt: number | null;
  cad: number | null;
  pwr: number | null;
}

function computeHrZones(records: readonly RawRecord[], maxHr: number): FitHrZone[] {
  if (records.length < 2 || maxHr <= 0) return [];
  const totals = [0, 0, 0, 0, 0];
  let totalSec = 0;

  for (let i = 1; i < records.length; i++) {
    const prev = records[i - 1];
    const curr = records[i];
    const dt = curr.tsSec - prev.tsSec;
    if (dt <= 0 || dt > 60) continue;
    const hr = curr.hr ?? prev.hr;
    if (hr === null || hr <= 30) continue;
    const frac = hr / maxHr;
    const idx = ZONE_DEFS.findIndex((z) => frac < z.maxFrac);
    const bucket = idx >= 0 ? idx : 4;
    totals[bucket] += dt;
    totalSec += dt;
  }

  if (totalSec <= 0) return [];
  return ZONE_DEFS.map((z, idx) => ({
    zone: z.zone,
    label: z.label,
    seconds: Math.round(totals[idx]),
    fraction: Math.round((totals[idx] / totalSec) * 1000) / 1000,
  }));
}

/** Sliding-window fastest efforts inside a run from FIT (timestamp, cumulative distance) records. */
function computeBestEffortsFromRecords(records: readonly RawRecord[]): BestEfforts | null {
  const pts = records.filter((r): r is RawRecord & { d: number } => r.d !== null && Number.isFinite(r.d));
  if (pts.length < 2) return null;
  const maxDist = pts[pts.length - 1].d - pts[0].d;
  if (maxDist < RACE_DISTANCES[0].meters) return null;

  const efforts: BestEfforts = {};
  for (const dist of RACE_DISTANCES) {
    if (maxDist < dist.meters) continue;
    let bestSec = Infinity;
    let left = 0;
    for (let right = 1; right < pts.length; right++) {
      while (left < right && pts[right].d - pts[left].d >= dist.meters) {
        const dDist = pts[right].d - pts[left].d;
        const dTime = pts[right].tsSec - pts[left].tsSec;
        if (dTime > 0 && dDist > 0) {
          // Interpolate exact target distance time over this span.
          const scaled = dTime * (dist.meters / dDist);
          if (scaled < bestSec) bestSec = scaled;
        }
        left += 1;
      }
    }
    if (Number.isFinite(bestSec) && bestSec > 0) efforts[dist.id] = Math.round(bestSec * 10) / 10;
  }
  return Object.keys(efforts).length > 0 ? efforts : null;
}

function downsampleRecords(records: readonly RawRecord[], startSec: number): FitSample[] {
  if (records.length === 0) return [];
  const step = records.length > MAX_SAMPLES ? (records.length - 1) / (MAX_SAMPLES - 1) : 1;
  const out: FitSample[] = [];
  const count = records.length > MAX_SAMPLES ? MAX_SAMPLES : records.length;

  for (let i = 0; i < count; i++) {
    const idx = Math.min(records.length - 1, Math.round(i * step));
    const r = records[idx];
    out.push({
      t: Math.max(0, Math.round(r.tsSec - startSec)),
      d: r.d === null ? null : Math.round(r.d),
      hr: r.hr === null ? null : Math.round(r.hr),
      spd: r.spd === null ? null : Math.round(r.spd * 100) / 100,
      alt: r.alt,
      cad: r.cad === null ? null : Math.round(r.cad),
      pwr: r.pwr === null ? null : Math.round(r.pwr),
    });
  }
  return out;
}

/**
 * Decodes a Garmin `.fit` or `.zip` payload into structured laps, time-series samples, HR zones,
 * elevation/cadence/power metrics, and an activity summary.
 */
export function parseFitFile(
  rawBytes: Uint8Array,
  options: { source: 'garmin_api' | 'import'; maxHr?: number; parsedAt?: number },
): ParsedFitActivity {
  const bytes = extractFitBytes(rawBytes);
  if (!isFitBinary(bytes)) {
    throw new Error('This file is not a valid Garmin FIT file.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const localDefs = new Map<number, LocalDef>();
  let sessionMsg: Record<number, number> | null = null;
  const lapMsgs: Record<number, number>[] = [];
  const rawRecords: RawRecord[] = [];
  let lastTimestamp = 0;

  let fileOffset = 0;
  while (fileOffset + 14 <= bytes.length) {
    const headerSize = bytes[fileOffset];
    if (headerSize < 12 || fileOffset + headerSize > bytes.length) break;
    if (
      bytes[fileOffset + 8] !== 0x2e ||
      bytes[fileOffset + 9] !== 0x46 ||
      bytes[fileOffset + 10] !== 0x49 ||
      bytes[fileOffset + 11] !== 0x54
    ) {
      break;
    }

    const dataSize = view.getUint32(fileOffset + 4, true);
    const dataStart = fileOffset + headerSize;
    const dataEnd = Math.min(bytes.length, dataStart + dataSize);
    let pos = dataStart;

    while (pos < dataEnd) {
      const header = bytes[pos++];
      const isCompressed = (header & 0x80) !== 0;

      if (isCompressed) {
        const localType = (header >> 5) & 0x03;
        const timeOffset = header & 0x1f;
        const def = localDefs.get(localType);
        if (!def) break;

        let ts = (lastTimestamp & ~0x1f) + timeOffset;
        if (timeOffset < (lastTimestamp & 0x1f)) ts += 32;
        lastTimestamp = ts;

        const fields: Record<number, number> = { 253: ts };
        for (const f of def.fields) {
          const val = readScalar(view, pos, f.size, f.baseType, def.littleEndian);
          if (val !== null) fields[f.num] = val;
          pos += f.size;
        }
        pos += def.devByteSize;
        collectMessage(def.globalMesgNum, fields);
        continue;
      }

      const isDefinition = (header & 0x40) !== 0;
      const hasDevData = (header & 0x20) !== 0;
      const localType = header & 0x0f;

      if (isDefinition) {
        if (pos + 5 > dataEnd) break;
        pos += 1; // reserved
        const arch = bytes[pos++];
        const littleEndian = arch === 0;
        const globalMesgNum = view.getUint16(pos, littleEndian);
        pos += 2;
        const numFields = bytes[pos++];
        const fields: FieldDef[] = [];
        for (let i = 0; i < numFields && pos + 3 <= dataEnd; i++) {
          fields.push({ num: bytes[pos], size: bytes[pos + 1], baseType: bytes[pos + 2] });
          pos += 3;
        }
        let devByteSize = 0;
        if (hasDevData && pos < dataEnd) {
          const numDev = bytes[pos++];
          for (let i = 0; i < numDev && pos + 3 <= dataEnd; i++) {
            devByteSize += bytes[pos + 1];
            pos += 3;
          }
        }
        localDefs.set(localType, { globalMesgNum, littleEndian, fields, devByteSize });
      } else {
        const def = localDefs.get(localType);
        if (!def) break;
        const fields: Record<number, number> = {};
        for (const f of def.fields) {
          const val = readScalar(view, pos, f.size, f.baseType, def.littleEndian);
          if (val !== null) fields[f.num] = val;
          pos += f.size;
        }
        pos += def.devByteSize;
        if (fields[253] !== undefined) lastTimestamp = fields[253];
        collectMessage(def.globalMesgNum, fields);
      }
    }

    // Advance past data + 2-byte trailing CRC (supports chained FIT files).
    fileOffset = dataEnd + 2;
  }

  function collectMessage(globalNum: number, f: Record<number, number>): void {
    if (globalNum === MESG_SESSION) {
      sessionMsg = f;
    } else if (globalNum === MESG_LAP) {
      lapMsgs.push(f);
    } else if (globalNum === MESG_RECORD) {
      const tsSec = f[253];
      if (tsSec === undefined) return;
      const rawSpeed = f[73] ?? f[6];
      const rawAlt = f[78] ?? f[2];
      rawRecords.push({
        tsSec,
        d: f[5] !== undefined ? f[5] / 100 : null,
        hr: f[3] !== undefined ? f[3] : null,
        spd: rawSpeed !== undefined ? rawSpeed / 1000 : null,
        alt: decodeAltitude(rawAlt),
        cad: f[4] !== undefined ? f[4] : null,
        pwr: f[7] !== undefined ? f[7] : null,
      });
    }
  }

  const s = (sessionMsg ?? {}) as Record<number, number>;
  const sportNum = s[5];
  const subSportNum = s[6];
  const sportInfo = sportNum !== undefined ? SPORT_NAMES[sportNum] : undefined;
  const subSportName = subSportNum !== undefined ? SUB_SPORT_NAMES[subSportNum] ?? null : null;
  let activityType: ActivityType = sportInfo?.activityType ?? 'other';
  if (subSportName === 'yoga' || subSportName === 'pilates') activityType = 'yoga';
  if (subSportName === 'strength_training' || subSportName === 'hiit') activityType = 'strength';

  // FIT stores running cadence as single-foot strides/min; convert to standard steps/min.
  const cadenceMultiplier = activityType === 'run' ? 2 : 1;
  if (cadenceMultiplier === 2) {
    for (const r of rawRecords) {
      if (r.cad !== null) r.cad *= 2;
    }
  }

  const sessionStartSec = s[2] ?? rawRecords[0]?.tsSec ?? lapMsgs[0]?.[2] ?? null;
  const startMs = fitTimestampToMs(sessionStartSec);
  const elapsedSec =
    cleanPositive(s[7] !== undefined ? s[7] / 1000 : null) ??
    cleanPositive(s[8] !== undefined ? s[8] / 1000 : null) ??
    (rawRecords.length >= 2 ? Math.max(0, rawRecords[rawRecords.length - 1].tsSec - rawRecords[0].tsSec) : null);

  const laps: FitLap[] = lapMsgs.map((l, index) => {
    const lapStartSec = l[2] ?? sessionStartSec ?? 0;
    const lapDur =
      cleanPositive(l[8] !== undefined ? l[8] / 1000 : null) ??
      cleanPositive(l[7] !== undefined ? l[7] / 1000 : null) ??
      0;
    const rawLapSpd = l[110] ?? l[13];
    const lapCad = cleanPositive(l[17]);
    return {
      index: index + 1,
      startOffsetSec: sessionStartSec !== null ? Math.max(0, Math.round(lapStartSec - sessionStartSec)) : 0,
      durationSec: Math.round(lapDur),
      distanceM: cleanNonNeg(l[9] !== undefined ? l[9] / 100 : null),
      avgHr: cleanPositive(l[15]) ? Math.round(l[15]) : null,
      maxHr: cleanPositive(l[16]) ? Math.round(l[16]) : null,
      avgSpeedMps: cleanPositive(rawLapSpd !== undefined ? rawLapSpd / 1000 : null),
      avgCadence: lapCad !== null ? Math.round(lapCad * cadenceMultiplier) : null,
      avgPowerW: cleanPositive(l[19]) ? Math.round(l[19]) : null,
      ascentM: cleanNonNeg(l[21]) !== null ? Math.round(l[21]) : null,
      descentM: cleanNonNeg(l[22]) !== null ? Math.round(l[22]) : null,
    };
  });

  const avgCad = cleanPositive(s[18]);
  const maxCad = cleanPositive(s[19]);
  const samples = downsampleRecords(rawRecords, sessionStartSec ?? rawRecords[0]?.tsSec ?? 0);
  const maxHrForZones = options.maxHr ?? cleanPositive(s[17]) ?? 185;
  const hrZones = computeHrZones(rawRecords, maxHrForZones);

  const detail: ActivityFitDetail = {
    source: options.source,
    parsedAt: options.parsedAt ?? Date.now(),
    sport: sportInfo?.name ?? null,
    subSport: subSportName,
    ascentM: cleanNonNeg(s[22]) !== null ? Math.round(s[22]) : null,
    descentM: cleanNonNeg(s[23]) !== null ? Math.round(s[23]) : null,
    avgCadence: avgCad !== null ? Math.round(avgCad * cadenceMultiplier) : null,
    maxCadence: maxCad !== null ? Math.round(maxCad * cadenceMultiplier) : null,
    avgPowerW: cleanPositive(s[20]) ? Math.round(s[20]) : null,
    normalizedPowerW: cleanPositive(s[34]) ? Math.round(s[34]) : null,
    trainingEffectAerobic: cleanPositive(s[24]) !== null ? round1(s[24] / 10) : null,
    trainingEffectAnaerobic: cleanPositive(s[137]) !== null ? round1(s[137] / 10) : null,
    laps,
    samples,
    hrZones,
  };

  const titleByType: Record<ActivityType, string> = {
    run: 'Run',
    cycling: 'Ride',
    swim: 'Swim',
    tennis: 'Tennis',
    strength: 'Strength',
    walk: 'Walk',
    yoga: 'Yoga',
    other: 'Workout',
  };

  const summary: FitActivitySummary | null =
    startMs !== null && elapsedSec !== null && elapsedSec > 0
      ? {
          type: activityType,
          title: titleByType[activityType],
          startMs,
          endMs: startMs + Math.round(elapsedSec * 1000),
          durationSec: Math.round(elapsedSec),
          distanceM: cleanPositive(s[9] !== undefined ? s[9] / 100 : null) ?? cleanPositive(rawRecords.at(-1)?.d ?? null),
          avgHr: cleanPositive(s[16]) ? Math.round(s[16]) : null,
          maxHr: cleanPositive(s[17]) ? Math.round(s[17]) : null,
          activeKcal: cleanPositive(s[11]) ?? null,
        }
      : null;

  const bestEfforts = activityType === 'run' ? computeBestEffortsFromRecords(rawRecords) : null;

  return { summary, detail, bestEfforts };
}
