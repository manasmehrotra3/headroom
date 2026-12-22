import { zipSync } from 'fflate';

import { extractFitBytes, isFitBinary, parseFitFile } from './parser';

/**
 * Minimal FIT binary builder for unit tests: writes a 14-byte FIT header, definition + data
 * messages, and a 2-byte CRC placeholder.
 */
function buildSyntheticFit(messages: { globalNum: number; fields: { num: number; size: number; baseType: number; value: number }[] }[]): Uint8Array {
  const body: number[] = [];
  const pushU16 = (v: number) => body.push(v & 0xff, (v >> 8) & 0xff);
  const pushU32 = (v: number) => body.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff);

  const localByGlobal = new Map<number, number>();
  let nextLocal = 0;

  for (const msg of messages) {
    let local = localByGlobal.get(msg.globalNum);
    if (local === undefined) {
      local = nextLocal++;
      localByGlobal.set(msg.globalNum, local);
      // Definition message header (0x40 | local)
      body.push(0x40 | local, 0x00, 0x00); // reserved=0, arch=0 (little-endian)
      pushU16(msg.globalNum);
      body.push(msg.fields.length);
      for (const f of msg.fields) body.push(f.num, f.size, f.baseType);
    }
    // Data message header (local)
    body.push(local);
    for (const f of msg.fields) {
      if (f.size === 1) body.push(f.value & 0xff);
      else if (f.size === 2) pushU16(f.value);
      else if (f.size === 4) pushU32(f.value);
    }
  }

  const header = new Uint8Array(14);
  header[0] = 14; // header size
  header[1] = 0x20; // protocol version
  header[2] = 0x08;
  header[3] = 0x08;
  const dv = new DataView(header.buffer);
  dv.setUint32(4, body.length, true);
  header[8] = 0x2e; // '.'
  header[9] = 0x46; // 'F'
  header[10] = 0x49; // 'I'
  header[11] = 0x54; // 'T'

  const out = new Uint8Array(header.length + body.length + 2);
  out.set(header, 0);
  out.set(body, header.length);
  return out;
}

describe('FIT binary and ZIP parser', () => {
  const startFitSec = 1_160_000_000; // ~2026

  function sampleRunFit(): Uint8Array {
    const msgs: Parameters<typeof buildSyntheticFit>[0] = [
      // Session (18): running, 20 min, 4000m, avgHR 155, maxHR 174, cadence 88 (x2 = 176 spm), ascent 42m, TE 3.2
      {
        globalNum: 18,
        fields: [
          { num: 2, size: 4, baseType: 0x86, value: startFitSec },
          { num: 5, size: 1, baseType: 0x00, value: 1 }, // running
          { num: 7, size: 4, baseType: 0x86, value: 1200 * 1000 }, // elapsed 1200s
          { num: 9, size: 4, baseType: 0x86, value: 4000 * 100 }, // 4000m
          { num: 11, size: 2, baseType: 0x84, value: 320 }, // kcal
          { num: 16, size: 1, baseType: 0x02, value: 155 }, // avg HR
          { num: 17, size: 1, baseType: 0x02, value: 174 }, // max HR
          { num: 18, size: 1, baseType: 0x02, value: 88 }, // single-foot cadence -> 176 spm
          { num: 22, size: 2, baseType: 0x84, value: 42 }, // ascent
          { num: 23, size: 2, baseType: 0x84, value: 38 }, // descent
          { num: 24, size: 1, baseType: 0x02, value: 32 }, // aerobic TE 3.2
        ],
      },
      // Two 2000m laps
      {
        globalNum: 19,
        fields: [
          { num: 2, size: 4, baseType: 0x86, value: startFitSec },
          { num: 8, size: 4, baseType: 0x86, value: 600 * 1000 },
          { num: 9, size: 4, baseType: 0x86, value: 2000 * 100 },
          { num: 13, size: 2, baseType: 0x84, value: 3333 }, // 3.333 m/s
          { num: 15, size: 1, baseType: 0x02, value: 150 },
          { num: 17, size: 1, baseType: 0x02, value: 87 },
        ],
      },
      {
        globalNum: 19,
        fields: [
          { num: 2, size: 4, baseType: 0x86, value: startFitSec + 600 },
          { num: 8, size: 4, baseType: 0x86, value: 600 * 1000 },
          { num: 9, size: 4, baseType: 0x86, value: 2000 * 100 },
          { num: 13, size: 2, baseType: 0x84, value: 3333 },
          { num: 15, size: 1, baseType: 0x02, value: 160 },
          { num: 17, size: 1, baseType: 0x02, value: 89 },
        ],
      },
    ];

    // 41 records every 30s over 1200s (0..4000m)
    for (let i = 0; i <= 40; i++) {
      msgs.push({
        globalNum: 20,
        fields: [
          { num: 253, size: 4, baseType: 0x86, value: startFitSec + i * 30 },
          { num: 5, size: 4, baseType: 0x86, value: i * 100 * 100 }, // 100m per 30s -> 3.33 m/s
          { num: 3, size: 1, baseType: 0x02, value: i < 20 ? 145 : 168 },
          { num: 6, size: 2, baseType: 0x84, value: 3333 },
          { num: 2, size: 2, baseType: 0x84, value: (510 + i) * 5 }, // altitude = 10 + i m
          { num: 4, size: 1, baseType: 0x02, value: 88 },
        ],
      });
    }

    return buildSyntheticFit(msgs);
  }

  it('decodes session metrics, laps, HR zones, doubled running cadence, and best efforts', () => {
    const fit = sampleRunFit();
    expect(isFitBinary(fit)).toBe(true);

    const parsed = parseFitFile(fit, { source: 'garmin_api', maxHr: 190, parsedAt: 1000 });
    expect(parsed.summary?.type).toBe('run');
    expect(parsed.summary?.distanceM).toBe(4000);
    expect(parsed.summary?.durationSec).toBe(1200);
    expect(parsed.summary?.avgHr).toBe(155);
    expect(parsed.detail.avgCadence).toBe(176);
    expect(parsed.detail.ascentM).toBe(42);
    expect(parsed.detail.trainingEffectAerobic).toBe(3.2);
    expect(parsed.detail.laps).toHaveLength(2);
    expect(parsed.detail.laps[0].avgCadence).toBe(174);
    expect(parsed.detail.samples.length).toBe(41);
    expect(parsed.detail.samples[0].alt).toBe(10);
    expect(parsed.detail.hrZones).toHaveLength(5);
    expect(parsed.detail.hrZones.reduce((s, z) => s + z.seconds, 0)).toBe(1200);
    // 100m every 30s -> 1K in 300s, 1 mile (1609.34m) in ~482.8s
    expect(parsed.bestEfforts?.oneK).toBeCloseTo(300, 0);
    expect(parsed.bestEfforts?.mile).toBeCloseTo(482.8, 0);
  });

  it('transparently unzips Garmin Connect .zip archives containing a .fit file', () => {
    const fit = sampleRunFit();
    const zipped = zipSync({ '123456789_ACTIVITY.fit': fit });
    const extracted = extractFitBytes(zipped);
    expect(isFitBinary(extracted)).toBe(true);

    const parsed = parseFitFile(zipped, { source: 'import', maxHr: 190 });
    expect(parsed.detail.laps).toHaveLength(2);
  });

  it('rejects non-FIT bytes cleanly', () => {
    expect(() => parseFitFile(new Uint8Array([1, 2, 3, 4]), { source: 'import' })).toThrow('not a valid Garmin FIT');
  });
});
