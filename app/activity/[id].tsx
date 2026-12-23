import * as DocumentPicker from 'expo-document-picker';
import { eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';

import { getExercise } from '@/data/exercises';
import { db } from '@/db/client';
import { setActivityRpe } from '@/db/repos/activityRepo';
import { activities, setLogs } from '@/db/schema';
import { RACE_DISTANCES } from '@/domain/bestTimes';
import { todayKey } from '@/domain/dates';
import type { ActivityFitDetail } from '@/domain/fit/types';
import { formatDuration, formatPace, metersToMiles, METERS_PER_MILE } from '@/domain/units';
import { garminActivityIdFromExternal } from '@/sources/garminApi';
import { fetchFitForActivity, importFitFromUri } from '@/sync/fitSync';
import { recomputeRange } from '@/sync/syncService';
import { Chip } from '@/ui/cards';
import { Body, Button, Card, Screen, SectionLabel, Title } from '@/ui/components';
import { AnimatedLinearBar, ConnectedButtonGroup, segmentedCorners } from '@/ui/expressive';
import { formatClock, formatLb, formatLongDate } from '@/ui/format';
import { M3Enter, M3Expand, hapticSuccess } from '@/ui/motion';
import { ScrubChart } from '@/ui/progressCharts';
import { SkeletonChartCard, SkeletonRowGroup } from '@/ui/Skeleton';
import { showSnackbar } from '@/ui/Snackbar';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

const RPE_OPTIONS = [3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ id: String(n), label: String(n) }));

const ZONE_COLORS = () => [colors.secondary, colors.sportRun, colors.success, colors.warning, colors.danger];

function speedToPaceSecPerMile(mps: number): number | null {
  if (!Number.isFinite(mps) || mps < 0.5) return null;
  return METERS_PER_MILE / mps;
}

function speedToSwimSecPer100m(mps: number): number | null {
  if (!Number.isFinite(mps) || mps < 0.15) return null;
  return 100 / mps;
}

function formatSwimPace(secPer100m: number): string {
  return `${formatDuration(secPer100m)} /100m`;
}

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function teRating(score: number): string {
  if (score < 1) return 'No benefit';
  if (score < 2) return 'Minor';
  if (score < 3) return 'Maintaining';
  if (score < 4) return 'Improving';
  if (score < 5) return 'Highly improving';
  return 'Overreaching';
}

function formatTeLabel(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return raw
    .toLowerCase()
    .split('_')
    .map((w) => (w === 'vo2max' ? 'VO2 max' : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

/**
 * Full activity breakdown: HR zones, elevation, cadence, power, training effect, best splits,
 * scrubbable FIT charts, per-lap splits, and logged gym sets.
 */
export default function ActivityDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const activityId = Number(id);
  const { data: rows } = useLiveQuery(db.select().from(activities).where(eq(activities.id, activityId)), [activityId]);
  const activity = rows[0];

  const workoutLogId = activity?.workoutLogId ?? -1;
  const { data: loggedSets } = useLiveQuery(
    db.select().from(setLogs).where(eq(setLogs.workoutId, workoutLogId)),
    [workoutLogId],
  );

  const [busy, setBusy] = useState(false);
  const [autoFetching, setAutoFetching] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const autoTriedRef = useRef<number | null>(null);

  const fit: ActivityFitDetail | null = activity?.fitDetail ?? null;
  const isGarminDirect = garminActivityIdFromExternal(activity?.externalId) !== null;
  const hasFullFitFile = fit?.source === 'garmin_api' || fit?.source === 'import' || fit?.source === 'mock';

  // Auto-load full Garmin FIT telemetry (laps + charts) once per visit when opening a Garmin direct activity.
  useEffect(() => {
    if (!activity || !isGarminDirect || hasFullFitFile || autoTriedRef.current === activity.id) return;
    autoTriedRef.current = activity.id;
    let cancelled = false;
    setAutoFetching(true);
    void fetchFitForActivity(activity.id).then((res) => {
      if (cancelled) return;
      setAutoFetching(false);
      if (!res.ok) setStatus(res.message);
    });
    return () => {
      cancelled = true;
    };
  }, [activity?.id, isGarminDirect, hasFullFitFile]);

  if (!activity) {
    return (
      <>
        <Stack.Screen options={{ title: 'Activity' }} />
        <Screen edges={['bottom']}>
          <Body dim>That activity is no longer in your history.</Body>
        </Screen>
      </>
    );
  }

  const isRun = activity.type === 'run';
  const isRide = activity.type === 'cycling';
  const isSwim = activity.type === 'swim';

  const avgPace =
    isRun && activity.distanceM && activity.distanceM > 200
      ? formatPace(activity.durationSec / metersToMiles(activity.distanceM))
      : null;
  const avgSwimPace =
    isSwim && activity.distanceM && activity.distanceM > 25
      ? formatSwimPace((activity.durationSec / activity.distanceM) * 100)
      : null;
  const avgSpeedKmh =
    isRide && activity.distanceM && activity.durationSec > 0
      ? `${((activity.distanceM / 1000 / activity.durationSec) * 3600).toFixed(1)} km/h`
      : null;
  const cadenceUnit = isRun ? 'spm' : isRide ? 'rpm' : isSwim ? 'strokes/min' : 'spm';

  const onRate = (rpeStr: string) => {
    const rpe = Number(rpeStr);
    setActivityRpe(activity.id, rpe);
    recomputeRange(activity.date, todayKey());
    hapticSuccess();
    showSnackbar({ message: `Saved session effort: RPE ${rpe}.`, tone: 'accent' });
  };

  const onDownloadFit = async () => {
    setBusy(true);
    setStatus(null);
    const res = await fetchFitForActivity(activity.id);
    setBusy(false);
    setStatus(res.message);
    if (res.ok) {
      hapticSuccess();
      showSnackbar({ message: res.message, tone: 'accent' });
    }
  };

  const onAttachFit = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, type: '*/*' });
    if (picked.canceled || !picked.assets[0]) return;
    setBusy(true);
    setStatus(null);
    const res = await importFitFromUri(picked.assets[0].uri, activity.id);
    setBusy(false);
    if (res.ok) {
      hapticSuccess();
      setStatus(res.message);
      showSnackbar({ message: res.message, tone: 'accent' });
    } else {
      Alert.alert('Could not read FIT file', res.message);
    }
  };

  const hrSamples = fit?.samples.filter((s) => s.hr !== null) ?? [];
  const paceSamples =
    fit?.samples
      .map((s) => ({
        t: s.t,
        pace: s.spd !== null ? speedToPaceSecPerMile(s.spd) : null,
        swimPace: s.spd !== null ? speedToSwimSecPer100m(s.spd) : null,
        spdKmh: s.spd !== null ? s.spd * 3.6 : null,
      }))
      .filter((s) =>
        isRun ? s.pace !== null && s.pace < 1500 : isSwim ? s.swimPace !== null && s.swimPace < 600 : s.spdKmh !== null && s.spdKmh > 1,
      ) ?? [];
  const altSamples = fit?.samples.filter((s) => s.alt !== null) ?? [];
  const zoneColors = ZONE_COLORS();

  const elevationValue =
    fit?.ascentM !== null && fit?.ascentM !== undefined
      ? fit.descentM !== null && fit.descentM !== undefined
        ? `+${fit.ascentM} / -${fit.descentM} m`
        : `+${fit.ascentM} m`
      : fit?.descentM !== null && fit?.descentM !== undefined
        ? `-${fit.descentM} m`
        : null;

  const cadenceValue =
    fit?.avgCadence !== null && fit?.avgCadence !== undefined
      ? fit.maxCadence
        ? `${fit.avgCadence} ${cadenceUnit} (max ${fit.maxCadence})`
        : `${fit.avgCadence} ${cadenceUnit}`
      : null;

  const summaryStats: { label: string; value: string }[] = [
    { label: 'Duration', value: formatDuration(activity.durationSec) },
    ...(activity.distanceM
      ? [
          {
            label: 'Distance',
            value: isSwim ? `${Math.round(activity.distanceM).toLocaleString('en-US')} m` : `${metersToMiles(activity.distanceM).toFixed(2)} mi`,
          },
        ]
      : []),
    ...(avgPace ? [{ label: 'Avg pace', value: avgPace }] : []),
    ...(avgSwimPace ? [{ label: 'Avg pace', value: avgSwimPace }] : []),
    ...(avgSpeedKmh ? [{ label: 'Avg speed', value: avgSpeedKmh }] : []),
    ...(activity.avgHr ? [{ label: 'Avg HR', value: `${activity.avgHr} bpm` }] : []),
    ...(activity.maxHr ? [{ label: 'Max HR', value: `${activity.maxHr} bpm` }] : []),
    ...(activity.activeKcal ? [{ label: 'Active kcal', value: String(Math.round(activity.activeKcal)) }] : []),
    ...(activity.trimp ? [{ label: 'TRIMP', value: String(Math.round(activity.trimp)) }] : []),
    ...(elevationValue ? [{ label: 'Elevation', value: elevationValue }] : []),
    ...(cadenceValue ? [{ label: 'Cadence', value: cadenceValue }] : []),
    ...(fit?.avgPowerW ? [{ label: 'Avg power', value: `${fit.avgPowerW} W` }] : []),
    ...(fit?.normalizedPowerW ? [{ label: 'Norm power', value: `${fit.normalizedPowerW} W` }] : []),
    ...(fit?.maxPowerW ? [{ label: 'Max power', value: `${fit.maxPowerW} W` }] : []),
  ];

  const hasTe =
    (fit?.trainingEffectAerobic !== null && fit?.trainingEffectAerobic !== undefined) ||
    (fit?.trainingEffectAnaerobic !== null && fit?.trainingEffectAnaerobic !== undefined);
  const teChip = formatTeLabel(fit?.trainingEffectLabel);

  const bestSplitRows = RACE_DISTANCES.flatMap((d) => {
    const sec = activity.bestEfforts?.[d.id];
    if (!sec || sec <= 0) return [];
    const paceSec = (sec / d.meters) * METERS_PER_MILE;
    return [{ id: d.id, label: d.label, time: formatDuration(sec), pace: formatPace(paceSec) }];
  });

  const setsByExercise = new Map<string, typeof loggedSets>();
  for (const s of [...loggedSets].sort((a, b) => a.loggedAt.getTime() - b.loggedAt.getTime())) {
    setsByExercise.set(s.exerciseId, [...(setsByExercise.get(s.exerciseId) ?? []), s]);
  }
  const strengthEntries = [...setsByExercise.entries()];

  return (
    <>
      <Stack.Screen options={{ title: activity.title }} />
      <Screen edges={['bottom']}>
        <M3Enter index={0}>
          <Title subtitle={`${formatLongDate(activity.date)} · ${formatClock(activity.startedAt)}`}>{activity.title}</Title>
          <View style={styles.chipRow}>
            <Chip label={activity.type} tone="accent" />
            <Chip label={`Load ${Math.round(activity.srpeLoad)}`} tone="neutral" />
            {activity.tennisFormat ? <Chip label={activity.tennisFormat} tone="tertiary" /> : null}
            {fit && fit.laps.length > 0 ? <Chip label={`${fit.laps.length} laps`} tone="tertiary" /> : null}
            {teChip ? <Chip label={teChip} tone="tertiary" /> : null}
          </View>
          {activity.note ? (
            <Card tone="low">
              <Body dim>{activity.note}</Body>
            </Card>
          ) : null}
          {autoFetching || (busy && !hasFullFitFile) ? (
            <M3Expand>
              <Text style={styles.loadingText}>Loading Garmin FIT telemetry and lap splits…</Text>
              <SkeletonChartCard />
              <SkeletonRowGroup count={3} />
            </M3Expand>
          ) : null}
        </M3Enter>

        <M3Enter index={1}>
          <View style={styles.statGrid}>
            {summaryStats.map((item) => (
              <View key={item.label} style={styles.statBox}>
                <Text style={styles.statLabel}>{item.label}</Text>
                <Text style={styles.statValue} numberOfLines={2}>
                  {item.value}
                </Text>
              </View>
            ))}
          </View>
        </M3Enter>

        {hasTe && fit ? (
          <M3Enter index={2}>
            <SectionLabel>Training effect</SectionLabel>
            <View style={styles.segStack}>
              {fit.trainingEffectAerobic !== null && fit.trainingEffectAerobic !== undefined ? (
                <View
                  style={[
                    styles.zoneRow,
                    segmentedCorners(true, fit.trainingEffectAnaerobic === null || fit.trainingEffectAnaerobic === undefined),
                  ]}
                >
                  <View style={styles.zoneTop}>
                    <Text style={styles.zoneLabel}>Aerobic</Text>
                    <Text style={styles.zoneMeta}>
                      {fit.trainingEffectAerobic.toFixed(1)} / 5.0 · {teRating(fit.trainingEffectAerobic)}
                    </Text>
                  </View>
                  <AnimatedLinearBar progress={Math.min(1, fit.trainingEffectAerobic / 5)} color={colors.primary} height={7} />
                </View>
              ) : null}
              {fit.trainingEffectAnaerobic !== null && fit.trainingEffectAnaerobic !== undefined ? (
                <View
                  style={[
                    styles.zoneRow,
                    segmentedCorners(fit.trainingEffectAerobic === null || fit.trainingEffectAerobic === undefined, true),
                  ]}
                >
                  <View style={styles.zoneTop}>
                    <Text style={styles.zoneLabel}>Anaerobic</Text>
                    <Text style={styles.zoneMeta}>
                      {fit.trainingEffectAnaerobic.toFixed(1)} / 5.0 · {teRating(fit.trainingEffectAnaerobic)}
                    </Text>
                  </View>
                  <AnimatedLinearBar progress={Math.min(1, fit.trainingEffectAnaerobic / 5)} color={colors.tertiary} height={7} />
                </View>
              ) : null}
            </View>
          </M3Enter>
        ) : null}

        {fit && fit.hrZones.length > 0 ? (
          <M3Enter index={2}>
            <SectionLabel>Time in heart-rate zones</SectionLabel>
            <View style={styles.segStack}>
              {fit.hrZones.map((z, idx) => (
                <View key={z.zone} style={[styles.zoneRow, segmentedCorners(idx === 0, idx === fit.hrZones.length - 1)]}>
                  <View style={styles.zoneTop}>
                    <Text style={styles.zoneLabel}>{z.label}</Text>
                    <Text style={styles.zoneMeta}>
                      {formatDuration(z.seconds)} · {Math.round(z.fraction * 100)}%
                    </Text>
                  </View>
                  <AnimatedLinearBar progress={z.fraction} color={zoneColors[idx] ?? colors.primary} height={7} />
                </View>
              ))}
            </View>
          </M3Enter>
        ) : null}

        {bestSplitRows.length > 0 ? (
          <M3Enter index={3}>
            <SectionLabel>Best splits</SectionLabel>
            <View style={styles.segStack}>
              {bestSplitRows.map((split, idx) => (
                <View key={split.id} style={[styles.splitRow, segmentedCorners(idx === 0, idx === bestSplitRows.length - 1)]}>
                  <Text style={styles.splitLabel}>{split.label}</Text>
                  <View style={styles.splitRight}>
                    <Text style={styles.splitTime}>{split.time}</Text>
                    <Text style={styles.splitPace}>{split.pace}</Text>
                  </View>
                </View>
              ))}
            </View>
          </M3Enter>
        ) : null}

        {strengthEntries.length > 0 ? (
          <M3Enter index={3}>
            <SectionLabel>Logged sets ({loggedSets.length})</SectionLabel>
            <View style={styles.segStack}>
              {strengthEntries.map(([exerciseId, exSets], idx) => {
                const ex = getExercise(exerciseId);
                return (
                  <View key={exerciseId} style={[styles.zoneRow, segmentedCorners(idx === 0, idx === strengthEntries.length - 1)]}>
                    <Text style={styles.zoneLabel}>{ex.name}</Text>
                    <Text style={styles.lapMeta}>
                      {exSets
                        .map((s) =>
                          ex.loadType === 'weight'
                            ? `${formatLb(s.weightKg, 1).replace('.0 lb', ' lb')} × ${s.reps} (RPE ${s.rpe})`
                            : `${s.reps}${ex.loadType === 'time' ? ' s' : ''} (RPE ${s.rpe})`,
                        )
                        .join('  ·  ')}
                    </Text>
                  </View>
                );
              })}
            </View>
          </M3Enter>
        ) : null}

        {hrSamples.length > 2 ? (
          <M3Enter index={4}>
            <ScrubChart
              title="Heart rate"
              headline={activity.avgHr ? `${activity.avgHr} bpm avg` : `${hrSamples[0].hr} bpm`}
              caption={activity.maxHr ? `Peak ${activity.maxHr} bpm · drag across to inspect` : 'Drag across to inspect'}
              kind="line"
              series={[{ label: 'HR', color: colors.danger, values: hrSamples.map((s) => s.hr) }]}
              xs={hrSamples.map((s) => s.t)}
              labels={hrSamples.map((s) => formatElapsed(s.t))}
              formatAxis={(v) => `${Math.round(v)}`}
              describe={(i) => ({
                headline: `${hrSamples[i].hr} bpm`,
                caption: `at ${formatElapsed(hrSamples[i].t)}${
                  hrSamples[i].d !== null
                    ? isSwim
                      ? ` · ${Math.round(hrSamples[i].d!)} m`
                      : ` · ${metersToMiles(hrSamples[i].d!).toFixed(2)} mi`
                    : ''
                }`,
              })}
            />
          </M3Enter>
        ) : null}

        {paceSamples.length > 2 && (isRun || isRide || isSwim) ? (
          <M3Enter index={4}>
            <ScrubChart
              title={isRide ? 'Speed' : 'Pace'}
              headline={isRun ? (avgPace ?? '—') : isSwim ? (avgSwimPace ?? '—') : (avgSpeedKmh ?? '—')}
              caption={isRide ? 'km/h across the ride' : 'Higher on the chart is faster'}
              kind="line"
              invert={!isRide}
              series={[
                {
                  label: isRide ? 'Speed' : 'Pace',
                  color: isRun ? colors.sportRun : isSwim ? colors.sportSwim : colors.sportCycling,
                  values: paceSamples.map((s) => (isRun ? s.pace : isSwim ? s.swimPace : s.spdKmh)),
                },
              ]}
              xs={paceSamples.map((s) => s.t)}
              labels={paceSamples.map((s) => formatElapsed(s.t))}
              formatAxis={(v) => (isRide ? `${v.toFixed(0)}` : formatDuration(v))}
              describe={(i) => ({
                headline: isRun
                  ? formatPace(paceSamples[i].pace!)
                  : isSwim
                    ? formatSwimPace(paceSamples[i].swimPace!)
                    : `${paceSamples[i].spdKmh!.toFixed(1)} km/h`,
                caption: `at ${formatElapsed(paceSamples[i].t)}`,
              })}
            />
          </M3Enter>
        ) : null}

        {altSamples.length > 2 ? (
          <M3Enter index={5}>
            <ScrubChart
              title="Elevation"
              headline={elevationValue ?? `${altSamples[0].alt} m`}
              caption="Elevation profile across the session"
              kind="line"
              series={[{ label: 'Altitude', color: colors.tertiary, values: altSamples.map((s) => s.alt) }]}
              xs={altSamples.map((s) => s.t)}
              labels={altSamples.map((s) => formatElapsed(s.t))}
              formatAxis={(v) => `${Math.round(v)} m`}
              describe={(i) => ({ headline: `${Math.round(altSamples[i].alt!)} m`, caption: `at ${formatElapsed(altSamples[i].t)}` })}
            />
          </M3Enter>
        ) : null}

        {fit && fit.laps.length > 0 ? (() => {
          const lapSpeeds = fit.laps
            .map((l) => l.avgSpeedMps)
            .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
          const minLapSpeed = lapSpeeds.length > 0 ? Math.min(...lapSpeeds) : 0;
          const maxLapSpeed = lapSpeeds.length > 0 ? Math.max(...lapSpeeds) : 0;
          const hasSpeedSpread = lapSpeeds.length > 1 && maxLapSpeed > minLapSpeed * 1.015;
          const fastestIdx = hasSpeedSpread
            ? fit.laps.findIndex((l) => l.avgSpeedMps === maxLapSpeed)
            : -1;
          const lapBarColor = isRun ? colors.sportRun : isSwim ? colors.sportSwim : isRide ? colors.sportCycling : colors.primary;

          return (
            <M3Enter index={5}>
              <SectionLabel>Laps & splits ({fit.laps.length})</SectionLabel>
              <View style={styles.segStack}>
                {fit.laps.map((lap, idx) => {
                  const pace = isRun && lap.avgSpeedMps ? speedToPaceSecPerMile(lap.avgSpeedMps) : null;
                  const swimPace = isSwim && lap.avgSpeedMps ? speedToSwimSecPer100m(lap.avgSpeedMps) : null;
                  const speed = isRide && lap.avgSpeedMps ? `${(lap.avgSpeedMps * 3.6).toFixed(1)} km/h` : null;
                  const distLabel = lap.distanceM
                    ? isSwim
                      ? `${Math.round(lap.distanceM)} m`
                      : `${metersToMiles(lap.distanceM).toFixed(2)} mi`
                    : formatDuration(lap.durationSec);
                  const speedRatio =
                    lap.avgSpeedMps && maxLapSpeed > 0
                      ? hasSpeedSpread
                        ? 0.24 + ((lap.avgSpeedMps - minLapSpeed) / (maxLapSpeed - minLapSpeed)) * 0.76
                        : Math.min(1, lap.avgSpeedMps / maxLapSpeed)
                      : null;
                  const isFastest = idx === fastestIdx;
                  return (
                    <View key={lap.index} style={[styles.lapRow, segmentedCorners(idx === 0, idx === fit.laps.length - 1)]}>
                      <View style={[styles.lapNum, isFastest && styles.lapNumFastest]}>
                        <Text style={[styles.lapNumText, isFastest && styles.lapNumTextFastest]}>{lap.index}</Text>
                      </View>
                      <View style={{ flex: 1, gap: 4 }}>
                        <View style={styles.lapTopLine}>
                          <Text style={styles.lapTitle}>
                            {distLabel}
                            {pace ? ` · ${formatPace(pace)}` : swimPace ? ` · ${formatSwimPace(swimPace)}` : speed ? ` · ${speed}` : ''}
                          </Text>
                          {isFastest ? (
                            <View style={styles.fastestPill}>
                              <Text style={styles.fastestPillText}>Fastest</Text>
                            </View>
                          ) : null}
                        </View>
                        {speedRatio !== null ? (
                          <AnimatedLinearBar
                            progress={speedRatio}
                            color={isFastest ? colors.primary : lapBarColor}
                            height={5}
                          />
                        ) : null}
                        <Text style={styles.lapMeta}>
                          {formatDuration(lap.durationSec)}
                          {lap.avgHr ? ` · ${lap.avgHr} bpm` : ''}
                          {lap.avgCadence ? ` · ${lap.avgCadence} ${cadenceUnit}` : ''}
                          {lap.avgPowerW ? ` · ${lap.avgPowerW} W` : ''}
                          {lap.ascentM ? ` · +${lap.ascentM} m` : ''}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </M3Enter>
          );
        })() : null}

        <M3Enter index={6}>
          <SectionLabel>Session effort (RPE)</SectionLabel>
          <Card>
            <ConnectedButtonGroup
              options={RPE_OPTIONS}
              value={activity.rpe !== null ? String(Math.round(activity.rpe)) : null}
              onChange={onRate}
              size="compact"
            />
            <Body dim>
              {activity.rpeEstimated
                ? 'Currently estimated from heart rate. Tap a number to record how hard it actually felt.'
                : 'Your saved RPE drives training load and ACWR.'}
            </Body>
          </Card>
        </M3Enter>

        <M3Enter index={6}>
          <SectionLabel>FIT file data</SectionLabel>
          <Card tone="low">
            <Body dim>
              {fit?.source === 'garmin_api'
                ? `Full FIT telemetry loaded from Garmin direct (${fit.samples.length} samples, ${fit.laps.length} laps).`
                : fit?.source === 'import'
                  ? `Full FIT telemetry imported from file (${fit.samples.length} samples, ${fit.laps.length} laps).`
                  : fit?.source === 'garmin_summary'
                    ? 'Summary telemetry (HR zones, elevation, cadence, power, TE) synced from Garmin. Download the FIT file for lap splits and charts.'
                    : fit?.source === 'mock'
                      ? `Demo FIT telemetry (${fit.samples.length} samples, ${fit.laps.length} laps).`
                      : 'Load a Garmin FIT file to unlock HR zones, elevation, cadence, power, training effect, lap splits, and charts.'}
            </Body>
            {status ? <Body>{status}</Body> : null}
            <View style={styles.fitActions}>
              {isGarminDirect ? (
                <Button
                  label={busy ? 'Downloading FIT…' : hasFullFitFile ? 'Re-download FIT from Garmin' : 'Download FIT from Garmin'}
                  disabled={busy || autoFetching}
                  onPress={() => void onDownloadFit()}
                />
              ) : null}
              <Button
                variant="secondary"
                label={busy ? 'Reading file…' : hasFullFitFile ? 'Replace with .fit / .zip file' : 'Attach a .fit or .zip file'}
                disabled={busy}
                onPress={() => void onAttachFit()}
              />
            </View>
          </Card>
        </M3Enter>

        {activity.plannedSessionId ? (
          <Button
            variant="secondary"
            label="View linked planned session"
            onPress={() =>
              router.push(
                isRun
                  ? `/run/${activity.plannedSessionId}`
                  : isRide
                    ? `/ride/${activity.plannedSessionId}`
                    : `/plan/${activity.plannedSessionId}`,
              )
            }
          />
        ) : null}
      </Screen>
    </>
  );
}

const styles = themedStyles(() => ({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md },
  loadingText: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('bodyMedium'), marginBottom: space.sm },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md },
  statBox: {
    width: '48.4%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
  },
  statLabel: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('bodyMedium') },
  statValue: { color: colors.onSurface, fontSize: font.large, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  segStack: { gap: 3, marginBottom: space.md },
  zoneRow: { backgroundColor: colors.surface, paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.xs },
  zoneTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm },
  zoneLabel: { color: colors.onSurface, fontSize: font.small + 1, ...typeface('heading') },
  zoneMeta: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('bodyMedium'), fontVariant: ['tabular-nums'] },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  splitLabel: { color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  splitRight: { alignItems: 'flex-end' },
  splitTime: { color: colors.primary, fontSize: font.body + 1, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  splitPace: { color: colors.onSurfaceVariant, fontSize: font.caption + 1, ...typeface('bodyMedium'), fontVariant: ['tabular-nums'] },
  lapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  lapNum: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lapNumFastest: {
    backgroundColor: colors.primary,
  },
  lapNumText: { color: colors.onPrimaryContainer, fontSize: font.small, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  lapNumTextFastest: { color: colors.onPrimary },
  lapTopLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  fastestPill: {
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  fastestPillText: { color: colors.onPrimaryContainer, fontSize: font.caption, ...typeface('label') },
  lapTitle: { color: colors.onSurface, fontSize: font.body, ...typeface('heading'), fontVariant: ['tabular-nums'], flexShrink: 1 },
  lapMeta: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), fontVariant: ['tabular-nums'] },
  fitActions: { gap: space.sm, marginTop: space.xs },
}));
