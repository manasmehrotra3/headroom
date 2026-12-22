import {
  averageSwimPaceSecPer100m,
  evenRaceCheckpoints,
  predictRunRaces,
  predictTriRaces,
  vdotFromBestEfforts,
} from './racePredictor';

describe('averageSwimPaceSecPer100m', () => {
  it('computes median pace per 100m and ignores tiny or invalid swims', () => {
    const pace = averageSwimPaceSecPer100m([
      { distanceM: 100, durationSec: 120 }, // too short
      { distanceM: 1000, durationSec: 1400 }, // 140s / 100m
      { distanceM: 1500, durationSec: 1950 }, // 130s / 100m
      { distanceM: 1200, durationSec: 1800 }, // 150s / 100m
    ]);
    expect(pace).toBe(140);
  });

  it('returns null when no valid swims exist', () => {
    expect(averageSwimPaceSecPer100m([])).toBeNull();
  });
});

describe('predictRunRaces', () => {
  it('predicts 5K through marathon times from VDOT and adjusts long distances for low mileage', () => {
    const preds = predictRunRaces({
      vdot: 45,
      weeklyRunMiles: 12,
      bestEfforts: { fiveK: 1380 },
    });

    expect(preds.map((p) => p.id)).toEqual(['five_k', 'ten_k', 'half_marathon', 'marathon']);
    expect(preds[0].predictedSec).toBeGreaterThan(1250);
    expect(preds[0].predictedSec).toBeLessThan(1400);
    expect(preds[0].realisticSec).toBeNull();
    expect(preds[0].bestRecordedSec).toBe(1380);

    // Marathon with 12 mi/wk gets an honest endurance-adjusted range.
    const marathon = preds[3];
    expect(marathon.realisticSec).not.toBeNull();
    expect(marathon.realisticSec!).toBeGreaterThan(marathon.predictedSec);
    expect(marathon.mileageNote).toContain('12 mi/wk');
  });

  it('omits endurance penalty when weekly mileage meets the target base', () => {
    const preds = predictRunRaces({ vdot: 48, weeklyRunMiles: 42 });
    expect(preds.every((p) => p.realisticSec === null)).toBe(true);
  });

  it('returns empty list when VDOT is null', () => {
    expect(predictRunRaces({ vdot: null, weeklyRunMiles: 20 })).toEqual([]);
  });
});

describe('predictTriRaces & helpers', () => {
  it('builds Sprint, Olympic and 70.3 predictions with all legs when swim, bike and run data exist', () => {
    const tris = predictTriRaces({ vdot: 45, bikeSpeedKmh: 28, swimPaceSecPer100m: 145 });
    expect(tris.map((t) => t.type)).toEqual(['sprint_tri', 'olympic_tri', 'ironman_70_3']);
    expect(tris[2].estimate.totalSec).not.toBeNull();
    expect(tris[2].estimate.splits).toHaveLength(4);
  });

  it('infers VDOT from recorded best efforts and builds even checkpoints', () => {
    const vdot = vdotFromBestEfforts({ fiveK: 1320 }); // 22:00 5K ~ VDOT 44.3
    expect(vdot).toBeGreaterThan(43);
    expect(vdot).toBeLessThan(46);

    const splits = evenRaceCheckpoints(21097.5, 6000);
    expect(splits).toHaveLength(4);
    expect(splits.at(-1)?.elapsedSec).toBeCloseTo(6000, 1);
  });
});
