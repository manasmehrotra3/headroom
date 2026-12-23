import { eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TUNABLES } from '@/config/tunables';
import { getExercise } from '@/data/exercises';
import { db } from '@/db/client';
import { loadAvailableEquipment, loadProfile, loadSettings } from '@/db/repos/profileRepo';
import { todaysPainAreas } from '@/db/repos/recoveryRepo';
import { abandonWorkout, deleteSet, exerciseHistory, finishWorkout, logSet, updatePlan, updateSet, type PlanEntry, type SetRow } from '@/db/repos/workoutRepo';
import { setLogs, workoutLogs } from '@/db/schema';
import { suggestWeight } from '@/domain/strength/progression';
import { estimateRemainingSec, secondsPerSet, suggestDrops, type RemainingWork } from '@/domain/strength/sessionTime';
import type { Exercise } from '@/domain/strength/types';
import { swapOptions } from '@/domain/strength/workoutBuilder';
import { formatDuration } from '@/domain/units';
import { ExerciseInfo } from '@/features/workout/ExerciseInfo';
import { RestTimer } from '@/features/workout/RestTimer';
import { SetLogger, type SetInput } from '@/features/workout/SetLogger';
import { WorkoutSummary } from '@/features/workout/WorkoutSummary';
import { useActiveWorkout } from '@/stores/activeWorkout';
import { checkPostSyncCelebrations } from '@/sync/celebrationEngine';
import { cancelRestNotification, scheduleRestNotification } from '@/sync/notifications';
import { Body, Button, Card } from '@/ui/components';
import { AnimatedLinearBar, segmentedCorners } from '@/ui/expressive';
import { formatLb } from '@/ui/format';
import { M3_ITEM_ENTER, M3_LAYOUT, M3Enter, M3Expand, M3Pressable, M3Sheet } from '@/ui/motion';
import { showSnackbar } from '@/ui/Snackbar';
import { colors, font, radius, space, TAP_MIN, themedStyles, typeface } from '@/ui/theme';

export default function WorkoutPlayer() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const workoutId = Number(id);

  const { data: workouts } = useLiveQuery(db.select().from(workoutLogs).where(eq(workoutLogs.id, workoutId)));
  const { data: sets } = useLiveQuery(db.select().from(setLogs).where(eq(setLogs.workoutId, workoutId)));
  const workout = workouts[0];

  const index = useActiveWorkout((s) => s.index);
  const setIndex = useActiveWorkout((s) => s.setIndex);
  const startRest = useActiveWorkout((s) => s.startRest);
  const resetStore = useActiveWorkout((s) => s.reset);
  const restEndsAt = useActiveWorkout((s) => s.restEndsAt);

  const [swapFor, setSwapFor] = useState<Exercise | null>(null);
  const [cachedSwap, setCachedSwap] = useState<Exercise | null>(null);
  const [editingSet, setEditingSet] = useState<{ set: SetRow; displayNum: number } | null>(null);
  const [cachedEditSet, setCachedEditSet] = useState<{ set: SetRow; displayNum: number } | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [settings] = useState(loadSettings);
  const [context] = useState(() => {
    const profile = loadProfile();
    return {
      availableEquipment: loadAvailableEquipment(),
      painAreas: [...new Set([...(profile?.injuries.map((i) => i.area) ?? []), ...todaysPainAreas()])],
    };
  });

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  useEffect(() => () => resetStore(), [resetStore]);

  const plan: PlanEntry[] = workout?.plan ?? [];
  const setsFor = (exerciseId: string) => sets.filter((s) => s.exerciseId === exerciseId).sort((a, b) => a.setIndex - b.setIndex);
  const firstUnfinished = plan.findIndex((p) => setsFor(p.exerciseId).length < p.sets);
  const current = index ?? (firstUnfinished === -1 ? plan.length : firstUnfinished);
  const entry = plan[current];
  const allDone = firstUnfinished === -1;

  const elapsedSec = workout ? (now - workout.startedAt.getTime()) / 1000 : 0;
  const capSec = TUNABLES.schedule.dailyCapMin * 60;

  const totalPlannedSets = plan.reduce((sum, p) => sum + p.sets, 0);
  const sessionProgress = totalPlannedSets > 0 ? Math.min(1, sets.length / totalPlannedSets) : 0;

  const remaining: RemainingWork[] = plan.map((p) => {
    const exercise = getExercise(p.exerciseId);
    return {
      exerciseId: p.exerciseId,
      name: exercise.name,
      tier: exercise.tier,
      setsLeft: Math.max(0, p.sets - setsFor(p.exerciseId).length),
      secPerSet: secondsPerSet({ exercise, reps: p.reps, restSec: p.restSec }),
    };
  });
  const remainingSec = estimateRemainingSec(remaining);
  const drops = useMemo(() => suggestDrops(remaining, elapsedSec, capSec), [remaining, elapsedSec, capSec]);

  const suggestion = useMemo(() => {
    if (!entry) return null;
    const exercise = getExercise(entry.exerciseId);
    const history = exerciseHistory(entry.exerciseId, workoutId).map((h) => ({ sets: h.sets }));
    return { exercise, history, ...suggestWeight(exercise, entry.reps, history) };
  }, [entry?.exerciseId, entry?.reps, workoutId, sets.length]);

  if (!workout || !suggestion) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.content}>
          <Body dim>Loading…</Body>
        </View>
      </SafeAreaView>
    );
  }

  const finish = (sessionRpe: number) => {
    void cancelRestNotification();
    finishWorkout(workoutId, sessionRpe);
    resetStore();
    router.back();
    checkPostSyncCelebrations();
  };

  if (showSummary || (allDone && plan.length > 0 && sets.length > 0)) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          <WorkoutSummary sets={sets} startedAt={workout.startedAt} onFinish={finish} />
          {!allDone ? <Button variant="secondary" label="Back to the workout" onPress={() => setShowSummary(false)} /> : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!entry) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.content}>
          <Body>Nothing left in this workout.</Body>
          <Button label="Finish" onPress={() => setShowSummary(true)} />
        </View>
      </SafeAreaView>
    );
  }

  const exercise = suggestion.exercise;
  const doneSets = setsFor(entry.exerciseId);
  const setNumber = doneSets.length + 1;
  const lastSessionSet = suggestion.history[0]?.sets[doneSets.length] ?? suggestion.history[0]?.sets.at(-1);
  const lastThisSession = doneSets.at(-1);
  const rpeCap = workout.variant === 'easy' ? TUNABLES.strength.easyVariant.rpeCap : null;
  const prefill: SetInput = {
    weightKg: lastThisSession?.weightKg ?? suggestion.weightKg ?? lastSessionSet?.weightKg ?? 0,
    reps: lastThisSession?.reps ?? lastSessionSet?.reps ?? entry.reps[1],
    rpe: Math.min(lastThisSession?.rpe ?? lastSessionSet?.rpe ?? 8, rpeCap ?? 10),
    note: '',
  };
  const nextEntry = plan[current + 1];
  const nextUp = setNumber < entry.sets ? `${exercise.name} set ${setNumber + 1}` : nextEntry ? getExercise(nextEntry.exerciseId).name : 'session summary';

  const onLog = (input: SetInput) => {
    logSet({ workoutId, exerciseId: entry.exerciseId, setIndex: doneSets.length, ...input });
    const isLastSet = setNumber >= entry.sets;
    if (isLastSet) {
      setIndex(null);
    }
    startRest(entry.restSec, nextUp);
    void scheduleRestNotification(entry.restSec, nextUp);
  };

  const openEditSet = (set: SetRow, displayNum: number) => {
    const payload = { set, displayNum };
    setCachedEditSet(payload);
    setEditingSet(payload);
  };

  const onSaveEditedSet = (input: SetInput) => {
    const target = editingSet ?? cachedEditSet;
    if (!target) return;
    updateSet(target.set.id, input);
    setEditingSet(null);
    showSnackbar({ message: `Updated set ${target.displayNum}.`, tone: 'accent' });
  };

  const onDeleteEditedSet = () => {
    const target = editingSet ?? cachedEditSet;
    if (!target) return;
    const removed = target.set;
    deleteSet(removed.id);
    setEditingSet(null);
    showSnackbar({
      message: `Removed set ${target.displayNum}.`,
      actionLabel: 'Undo',
      onAction: () => {
        logSet({
          workoutId: removed.workoutId,
          exerciseId: removed.exerciseId,
          setIndex: removed.setIndex,
          weightKg: removed.weightKg,
          reps: removed.reps,
          rpe: removed.rpe,
          note: removed.note ?? '',
          loggedAt: removed.loggedAt,
        });
      },
    });
  };

  const applySwap = (replacement: Exercise) => {
    const newPlan = plan.flatMap((p, i) => {
      if (i !== current) return [p];
      const logged = setsFor(p.exerciseId).length;
      const left = Math.max(0, p.sets - logged);
      const swapped = { exerciseId: replacement.id, sets: left, reps: replacement.reps, restSec: replacement.restSec };
      return logged > 0 ? [{ ...p, sets: logged }, swapped] : [swapped];
    });
    updatePlan(workoutId, newPlan);
    setSwapFor(null);
    setIndex(null);
  };

  const skipExercise = () => {
    const logged = doneSets.length;
    const newPlan = plan.flatMap((p, i) => (i !== current ? [p] : logged > 0 ? [{ ...p, sets: logged }] : []));
    updatePlan(workoutId, newPlan);
    setIndex(null);
  };

  const applyDrops = () => {
    const dropBy = new Map(drops.map((d) => [d.exerciseId, d.setsToDrop]));
    const newPlan = plan.map((p) => ({ ...p, sets: p.sets - (dropBy.get(p.exerciseId) ?? 0) })).filter((p) => p.sets > 0 || setsFor(p.exerciseId).length > 0);
    updatePlan(workoutId, newPlan);
    setIndex(null);
  };

  const confirmAbandon = () =>
    Alert.alert('Leave this workout?', 'Logged sets are kept. You can also finish now and rate the session.', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Finish now', onPress: () => setShowSummary(true) },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          void cancelRestNotification();
          abandonWorkout(workoutId);
          resetStore();
          router.back();
        },
      },
    ]);

  const projectedOver = elapsedSec + remainingSec - capSec;
  const activeSwap = swapFor ?? cachedSwap;
  const swapList = activeSwap ? swapOptions(activeSwap, context) : [];
  const activeEditSet = editingSet ?? cachedEditSet;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {/* M3 Top Bar with tabular timer pill & continuous animated progress bar */}
      <View style={styles.headerWrap}>
        <View style={styles.header}>
          <M3Pressable onPress={confirmAbandon} haptic="tap" style={styles.leavePill}>
            <Text style={styles.leaveText}>✕ Leave</Text>
          </M3Pressable>
          <View style={[styles.timerPill, projectedOver > 0 && { backgroundColor: colors.warningContainer }]}>
            <Text style={[styles.headerTime, projectedOver > 0 && { color: colors.onWarningContainer }]}>
              {formatDuration(elapsedSec)} <Text style={styles.headerCap}>/ {TUNABLES.schedule.dailyCapMin}:00</Text>
            </Text>
          </View>
          <Text style={styles.headerCount}>
            {current + 1} / {plan.length}
          </Text>
        </View>
        <AnimatedLinearBar progress={sessionProgress} color={colors.primary} trackColor={colors.surfaceHighest} height={5} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {restEndsAt !== null ? <RestTimer /> : null}

        {projectedOver > TUNABLES.strength.overCapWarnMin * 60 && drops.length > 0 && restEndsAt === null ? (
          <M3Expand>
            <Card style={{ backgroundColor: colors.warningContainer }}>
              <Text style={{ color: colors.onWarningContainer, fontSize: font.body, ...typeface('heading') }}>
                Running about {Math.ceil(projectedOver / 60)} min over the {TUNABLES.schedule.dailyCapMin}-min cap
              </Text>
              <Text style={{ color: colors.onWarningContainer, opacity: 0.85, fontSize: font.small, ...typeface('body') }}>
                Suggested: {drops.map((d) => `drop ${d.setsToDrop} set${d.setsToDrop > 1 ? 's' : ''} of ${d.name}`).join(', ')}.
              </Text>
              <Button variant="primary" label="Apply and keep going" onPress={applyDrops} />
            </Card>
          </M3Expand>
        ) : null}

        <M3Enter key={entry.exerciseId} index={0} direction="fade" layout>
          <Text style={styles.name}>{exercise.name}</Text>
          <Text style={styles.target}>
            {entry.sets} × {entry.reps[0]}–{entry.reps[1]}
            {exercise.loadType === 'time' ? ' s' : ''}
            {suggestion.weightKg !== null && exercise.loadType === 'weight' ? ` · suggested ${formatLb(suggestion.weightKg, 1).replace('.0 lb', ' lb')}` : ''}
            {' · rest '}
            {formatDuration(entry.restSec)}
          </Text>
          <Text style={styles.reason}>{suggestion.reason}</Text>

          <ExerciseInfo exercise={exercise} compact />

          {doneSets.length > 0 ? (
            <Animated.View layout={M3_LAYOUT} style={styles.doneStack}>
              {doneSets.map((s, idx) => (
                <Animated.View key={s.id} entering={M3_ITEM_ENTER} layout={M3_LAYOUT}>
                  <M3Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Edit set ${idx + 1}`}
                    onPress={() => openEditSet(s, idx + 1)}
                    haptic="tap"
                    scaleTo={0.98}
                    style={styles.donePill}
                  >
                    <Text style={styles.doneText}>
                      ✓ Set {idx + 1}: {exercise.loadType === 'weight' ? `${formatLb(s.weightKg, 1).replace('.0 lb', ' lb')} × ` : ''}
                      {s.reps}
                      {exercise.loadType === 'time' ? ' s' : ''} · RPE {s.rpe}
                      {s.note ? ` · ${s.note}` : ''}
                    </Text>
                    <Text style={styles.doneEdit}>Edit</Text>
                  </M3Pressable>
                </Animated.View>
              ))}
            </Animated.View>
          ) : null}

          {setNumber <= entry.sets ? (
            <SetLogger
              exercise={exercise}
              setNumber={setNumber}
              totalSets={entry.sets}
              reps={entry.reps}
              prefill={prefill}
              effortScale={settings.effortScale}
              rpeCap={rpeCap}
              onLog={onLog}
            />
          ) : (
            <Button label={nextEntry ? `Next: ${getExercise(nextEntry.exerciseId).name}` : 'Finish session'} onPress={() => setIndex(null)} />
          )}
        </M3Enter>

        <View style={styles.actions}>
          <M3Pressable
            onPress={() => {
              setCachedSwap(exercise);
              setSwapFor(exercise);
            }}
            haptic="tap"
            style={styles.action}
          >
            <Text style={styles.actionText}>Swap</Text>
          </M3Pressable>
          <M3Pressable onPress={skipExercise} haptic="tap" style={styles.action}>
            <Text style={styles.actionText}>Skip</Text>
          </M3Pressable>
          {current > 0 ? (
            <M3Pressable onPress={() => setIndex(current - 1)} haptic="select" style={styles.action}>
              <Text style={styles.actionText}>‹ Prev</Text>
            </M3Pressable>
          ) : null}
          {nextEntry ? (
            <M3Pressable onPress={() => setIndex(current + 1)} haptic="select" style={styles.action}>
              <Text style={styles.actionText}>Next ›</Text>
            </M3Pressable>
          ) : null}
        </View>

        <M3Pressable onPress={() => setShowSummary(true)} haptic="tap" style={{ alignSelf: 'center', paddingVertical: space.md }}>
          <Text style={styles.finishEarly}>Finish session early</Text>
        </M3Pressable>
      </ScrollView>

      <M3Sheet visible={swapFor !== null} onClose={() => setSwapFor(null)}>
        <Text style={styles.sheetTitle}>Swap {activeSwap?.name ?? exercise.name} for…</Text>
        <View style={{ gap: 3 }}>
          {swapList.map((option, i) => (
            <M3Pressable
              key={option.id}
              onPress={() => applySwap(option)}
              haptic="select"
              style={[styles.option, segmentedCorners(i === 0, i === swapList.length - 1)]}
            >
              <Text style={styles.optionName}>{option.name}</Text>
              <Text style={styles.optionSub}>{option.station}</Text>
            </M3Pressable>
          ))}
        </View>
        {swapList.length === 0 ? <Body dim>No alternative fits your equipment and today's pain areas.</Body> : null}
        <Button variant="secondary" label="Cancel" onPress={() => setSwapFor(null)} />
      </M3Sheet>

      <M3Sheet visible={editingSet !== null} onClose={() => setEditingSet(null)}>
        {activeEditSet ? (
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={{ maxHeight: 540 }}>
            <Text style={styles.sheetTitle}>Edit set {activeEditSet.displayNum}</Text>
            <SetLogger
              exercise={exercise}
              setNumber={activeEditSet.displayNum}
              totalSets={entry.sets}
              reps={entry.reps}
              prefill={{
                weightKg: activeEditSet.set.weightKg,
                reps: activeEditSet.set.reps,
                rpe: activeEditSet.set.rpe,
                note: activeEditSet.set.note ?? '',
              }}
              effortScale={settings.effortScale}
              rpeCap={rpeCap}
              onLog={onSaveEditedSet}
              submitLabel="Save changes"
              embedded
            />
            <View style={{ height: space.sm }} />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <View style={{ flex: 1 }}>
                <Button variant="danger" label="Delete set" onPress={onDeleteEditedSet} />
              </View>
              <View style={{ flex: 1 }}>
                <Button variant="secondary" label="Cancel" onPress={() => setEditingSet(null)} />
              </View>
            </View>
          </ScrollView>
        ) : null}
      </M3Sheet>
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, paddingBottom: space.xxl },
  headerWrap: {
    paddingHorizontal: space.lg,
    paddingTop: space.xs,
    paddingBottom: space.sm,
    gap: space.sm,
    backgroundColor: colors.background,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  leavePill: { backgroundColor: colors.surfaceHigh, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill },
  leaveText: { color: colors.onSurface, fontSize: font.small, ...typeface('bodyBold') },
  timerPill: { backgroundColor: colors.surfaceHigh, paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.pill },
  headerTime: { color: colors.onSurface, fontSize: font.body, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  headerCap: { color: colors.onSurfaceVariant, ...typeface('body') },
  headerCount: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('bodyBold'), fontVariant: ['tabular-nums'] },
  name: { color: colors.onSurface, fontSize: font.title + 2, ...typeface('display'), letterSpacing: -0.3 },
  target: { color: colors.primary, fontSize: font.body, ...typeface('bodyBold'), marginTop: space.xs },
  reason: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), marginTop: 4, marginBottom: space.md },
  doneStack: { marginTop: space.sm, marginBottom: space.md, gap: 6 },
  donePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: 10,
  },
  doneText: { flex: 1, color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('bodyMedium') },
  doneEdit: { color: colors.primary, fontSize: font.caption + 1, ...typeface('bodyBold') },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  action: {
    flexGrow: 1,
    minHeight: 46,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { color: colors.onSurface, fontSize: font.small + 1, ...typeface('bodyBold') },
  finishEarly: { color: colors.onSurfaceVariant, fontSize: font.body, ...typeface('bodyMedium') },
  sheetTitle: { color: colors.onSurface, fontSize: font.large, ...typeface('title'), marginBottom: space.xs },
  option: { minHeight: TAP_MIN, justifyContent: 'center', paddingHorizontal: space.lg, backgroundColor: colors.surface },
  optionName: { color: colors.onSurface, fontSize: font.body, ...typeface('heading') },
  optionSub: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body') },
}));
