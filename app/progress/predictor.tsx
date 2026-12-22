import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { activitiesBetween } from '@/db/repos/activityRepo';
import { currentVdot } from '@/db/repos/planRepo';
import { recentRides, recentSwims } from '@/db/repos/raceRepo';
import { vo2PointsBetween } from '@/db/repos/recoveryRepo';
import { RACE_DISTANCES, type BestEfforts } from '@/domain/bestTimes';
import { averageSpeedKmh } from '@/domain/cycling/workouts';
import { addDays, todayKey } from '@/domain/dates';
import {
  averageSwimPaceSecPer100m,
  evenRaceCheckpoints,
  predictRunRaces,
  predictTriRaces,
  vdotFromBestEfforts,
} from '@/domain/racePredictor';
import { trainingPaces } from '@/domain/running/vdot';
import { formatDuration, formatPace, metersToMiles } from '@/domain/units';
import { Chip } from '@/ui/cards';
import { Body, Button, Card, Screen, SectionLabel, Stepper } from '@/ui/components';
import { ConnectedButtonGroup, ScallopBadge, segmentedCorners } from '@/ui/expressive';
import { M3Enter, M3Pressable } from '@/ui/motion';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const MODES = [
  { id: 'run', label: 'Running' },
  { id: 'tri', label: 'Triathlon' },
] as const;

function formatKmPace(secPerKm: number): string {
  const rounded = Math.round(secPerKm);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, '0')} /km`;
}

/** Deterministic race time predictor for 5K through Marathon and Sprint through Ironman 70.3. */
export default function RacePredictorScreen() {
  const today = todayKey();
  const [mode, setMode] = useState<(typeof MODES)[number]['id']>('run');
  const [expandedRun, setExpandedRun] = useState<string | null>('half_marathon');

  const snapshot = useMemo(() => {
    const savedVdot = currentVdot();
    const recentRuns = activitiesBetween(addDays(today, -27), today).filter(
      (a) => a.type === 'run' && a.duplicateOf === null,
    );
    const weeklyRunMiles = recentRuns.reduce((sum, r) => sum + metersToMiles(r.distanceM ?? 0), 0) / 4;

    // Best recorded splits across the past year for comparison and VDOT fallback.
    const yearRuns = activitiesBetween(addDays(today, -365), today).filter((a) => a.type === 'run');
    const bestEfforts: BestEfforts = {};
    for (const d of RACE_DISTANCES) {
      for (const r of yearRuns) {
        const sec = r.bestEfforts?.[d.id];
        if (sec && sec > 0 && (!bestEfforts[d.id] || sec < bestEfforts[d.id]!)) {
          bestEfforts[d.id] = sec;
        }
      }
    }

    const inferredVdot = vdotFromBestEfforts(bestEfforts);
    const baseVdot = savedVdot ?? inferredVdot;
    const bikeSpeedKmh = averageSpeedKmh(recentRides());
    const swimPaceSecPer100m = averageSwimPaceSecPer100m(recentSwims());
    const latestVo2 = vo2PointsBetween(addDays(today, -90), today).at(-1)?.vo2Max ?? null;

    return {
      savedVdot,
      inferredVdot,
      baseVdot,
      weeklyRunMiles,
      bestEfforts,
      bikeSpeedKmh,
      swimPaceSecPer100m,
      latestVo2,
    };
  }, [today]);

  const [vdotOverride, setVdotOverride] = useState<number | null>(null);
  const activeVdot = vdotOverride ?? snapshot.baseVdot;
  const isWhatIf = vdotOverride !== null && snapshot.baseVdot !== null && Math.abs(vdotOverride - snapshot.baseVdot) >= 0.05;

  const runPredictions = useMemo(
    () =>
      predictRunRaces({
        vdot: activeVdot,
        weeklyRunMiles: snapshot.weeklyRunMiles,
        bestEfforts: snapshot.bestEfforts,
      }),
    [activeVdot, snapshot.weeklyRunMiles, snapshot.bestEfforts],
  );

  const triPredictions = useMemo(
    () =>
      predictTriRaces({
        vdot: activeVdot,
        bikeSpeedKmh: snapshot.bikeSpeedKmh,
        swimPaceSecPer100m: snapshot.swimPaceSecPer100m,
      }),
    [activeVdot, snapshot.bikeSpeedKmh, snapshot.swimPaceSecPer100m],
  );

  const paces = useMemo(() => (activeVdot ? trainingPaces(activeVdot) : null), [activeVdot]);

  return (
    <>
      <Stack.Screen options={{ title: 'Race predictor' }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <View style={styles.heroCard}>
            <ScallopBadge
              label={activeVdot !== null ? activeVdot.toFixed(1) : '—'}
              size={84}
              backgroundColor={isWhatIf ? colors.tertiaryContainer : colors.primaryContainer}
              textColor={isWhatIf ? colors.onTertiaryContainer : colors.onPrimaryContainer}
            />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={styles.chipRow}>
                <Chip label={isWhatIf ? 'What-if VDOT' : 'Current VDOT'} tone={isWhatIf ? 'tertiary' : 'accent'} />
                {snapshot.latestVo2 ? <Chip label={`VO2 ${snapshot.latestVo2.toFixed(1)}`} tone="neutral" /> : null}
              </View>
              <Text style={styles.heroSub}>
                {activeVdot !== null
                  ? `Running volume ~${snapshot.weeklyRunMiles.toFixed(1)} mi/wk over the last 4 weeks.${
                      snapshot.bikeSpeedKmh ? ` Bike avg ${snapshot.bikeSpeedKmh.toFixed(1)} km/h.` : ''
                    }${snapshot.swimPaceSecPer100m ? ` Swim ${formatDuration(snapshot.swimPaceSecPer100m)} /100m.` : ''}`
                  : 'Add a recent 5K time or sync runs with heart rate to calculate VDOT.'}
              </Text>
            </View>
          </View>
        </M3Enter>

        {activeVdot === null ? (
          <M3Enter index={1}>
            <Card tone="low">
              <Body dim>No VDOT estimate yet. Enter a recent 5K time or easy pace in Running settings to unlock race predictions.</Body>
              <Button label="Set running paces" onPress={() => router.push('/edit/running')} />
            </Card>
          </M3Enter>
        ) : (
          <>
            <M3Enter index={1}>
              <View style={{ marginBottom: space.md }}>
                <ConnectedButtonGroup options={MODES} value={mode} onChange={setMode} size="large" />
              </View>
            </M3Enter>

            {mode === 'run' ? (
              <M3Enter index={2}>
                <SectionLabel>Predicted finish times</SectionLabel>
                <View style={styles.segStack}>
                  {runPredictions.map((p, idx) => {
                    const open = expandedRun === p.id;
                    const checkpoints = open ? evenRaceCheckpoints(p.meters, p.predictedSec) : [];
                    const diffVsBest = p.bestRecordedSec !== null ? Math.round(p.predictedSec - p.bestRecordedSec) : null;
                    return (
                      <M3Pressable
                        key={p.id}
                        accessibilityRole="button"
                        onPress={() => setExpandedRun(open ? null : p.id)}
                        haptic="tap"
                        scaleTo={0.985}
                        style={[styles.predTile, segmentedCorners(idx === 0, idx === runPredictions.length - 1)]}
                      >
                        <View style={styles.predTop}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.predLabel}>{p.label}</Text>
                            <Text style={styles.predPace}>
                              {formatPace(p.paceSecPerMile)} · {formatKmPace(p.paceSecPerKm)}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={styles.predTime}>{formatDuration(p.predictedSec)}</Text>
                            {p.realisticSec ? (
                              <Text style={styles.predRange}>realistic ~{formatDuration(p.realisticSec)}</Text>
                            ) : null}
                          </View>
                        </View>

                        {p.bestRecordedSec !== null ? (
                          <View style={styles.bestRow}>
                            <Text style={styles.bestText}>
                              Recorded best: {formatDuration(p.bestRecordedSec)}
                              {diffVsBest !== null && Math.abs(diffVsBest) >= 5
                                ? ` (${formatDuration(Math.abs(diffVsBest))} ${diffVsBest < 0 ? 'faster than best' : 'slower than best'})`
                                : ''}
                            </Text>
                          </View>
                        ) : null}

                        {p.mileageNote ? <Text style={styles.mileageNote}>{p.mileageNote}</Text> : null}

                        {open ? (
                          <View style={styles.checkpointBox}>
                            <Text style={styles.checkpointHeading}>EVEN-PACE CHECKPOINTS</Text>
                            {checkpoints.map((cp) => (
                              <View key={cp.label} style={styles.checkpointRow}>
                                <Text style={styles.checkpointLabel}>{cp.label}</Text>
                                <Text style={styles.checkpointVal}>{formatDuration(cp.elapsedSec)}</Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                      </M3Pressable>
                    );
                  })}
                </View>
                <Body dim>Tap any distance to view even-pace checkpoints. Predictions follow Daniels VDOT.</Body>
              </M3Enter>
            ) : (
              <M3Enter index={2}>
                <SectionLabel>Triathlon finish estimates</SectionLabel>
                {triPredictions.map((tri) => (
                  <Card key={tri.type}>
                    <View style={styles.triHeader}>
                      <Text style={styles.predLabel}>{tri.label}</Text>
                      <Text style={styles.predTime}>
                        {tri.estimate.totalSec === null ? 'Partial' : formatDuration(tri.estimate.totalSec)}
                      </Text>
                    </View>
                    <View style={styles.segStack}>
                      {tri.estimate.splits.map((sp, i) => (
                        <View
                          key={sp.label}
                          style={[styles.triSplitRow, segmentedCorners(i === 0, i === tri.estimate.splits.length - 1)]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={styles.triSplitLabel}>{sp.label}</Text>
                            <Text style={styles.triSplitNote}>{sp.note}</Text>
                          </View>
                          <Text style={styles.triSplitVal}>{sp.sec === null ? '—' : formatDuration(sp.sec)}</Text>
                        </View>
                      ))}
                    </View>
                    {tri.estimate.caveats.map((c) => (
                      <Body key={c} dim>
                        • {c}
                      </Body>
                    ))}
                  </Card>
                ))}
              </M3Enter>
            )}

            <M3Enter index={3}>
              <SectionLabel>What-if fitness explorer</SectionLabel>
              <Card tone="low">
                <Stepper
                  label="Simulated VDOT"
                  value={Math.round(activeVdot * 2) / 2}
                  step={0.5}
                  min={25}
                  max={75}
                  format={(v) => v.toFixed(1)}
                  onChange={(v) => setVdotOverride(Math.round(v * 2) / 2)}
                />
                {isWhatIf ? (
                  <Button variant="secondary" label={`Reset to current (${snapshot.baseVdot!.toFixed(1)})`} onPress={() => setVdotOverride(null)} />
                ) : (
                  <Body dim>Step VDOT up or down to see how fitness gains shift your race times and training paces.</Body>
                )}
              </Card>
            </M3Enter>

            {paces ? (
              <M3Enter index={4}>
                <SectionLabel>Training paces at VDOT {activeVdot.toFixed(1)}</SectionLabel>
                <View style={styles.paceGrid}>
                  {[
                    { label: 'Easy', pace: paces.easy },
                    { label: 'Marathon', pace: paces.marathon },
                    { label: 'Tempo', pace: paces.tempo },
                    { label: 'Interval', pace: paces.interval },
                  ].map((item) => (
                    <View key={item.label} style={styles.paceBox}>
                      <Text style={styles.paceBoxLabel}>{item.label}</Text>
                      <Text style={styles.paceBoxVal}>{formatPace(item.pace)}</Text>
                    </View>
                  ))}
                </View>
              </M3Enter>
            ) : null}

            <View style={{ height: space.sm }} />
            <Button variant="secondary" label="Open race plan" onPress={() => router.push('/insights/race')} />
          </>
        )}
      </Screen>
    </>
  );
}

const styles = themedStyles(() => ({
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.lg,
    marginBottom: space.md,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  heroSub: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), lineHeight: 19 },
  segStack: { gap: 3, marginBottom: space.sm },
  predTile: {
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.xs,
  },
  predTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  predLabel: { color: colors.onSurface, fontSize: font.body + 1, ...typeface('heading') },
  predPace: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), marginTop: 2, fontVariant: ['tabular-nums'] },
  predTime: { color: colors.primary, fontSize: font.title - 2, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  predRange: { color: colors.warning, fontSize: font.caption + 1, ...typeface('bodyMedium'), marginTop: 1, fontVariant: ['tabular-nums'] },
  bestRow: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    paddingHorizontal: space.sm + 2,
    paddingVertical: 5,
    marginTop: 2,
  },
  bestText: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('bodyMedium'), fontVariant: ['tabular-nums'] },
  mileageNote: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('body'), lineHeight: 17 },
  checkpointBox: {
    marginTop: space.xs,
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    padding: space.md,
    gap: 6,
  },
  checkpointHeading: { color: colors.primary, fontSize: font.caption, ...typeface('label'), letterSpacing: 0.9 },
  checkpointRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  checkpointLabel: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('bodyMedium') },
  checkpointVal: { color: colors.onSurface, fontSize: font.small + 1, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  triHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  triSplitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
  },
  triSplitLabel: { color: colors.onSurface, fontSize: font.body, ...typeface('bodyMedium') },
  triSplitNote: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('body') },
  triSplitVal: { color: colors.onSurface, fontSize: font.body, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  paceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md },
  paceBox: {
    width: '48.4%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
  },
  paceBoxLabel: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('bodyMedium') },
  paceBoxVal: { color: colors.onSurface, fontSize: font.large, ...typeface('metric'), fontVariant: ['tabular-nums'] },
}));
