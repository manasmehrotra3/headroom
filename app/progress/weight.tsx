import { and, gte, lte, desc, isNotNull } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useState } from 'react';
import { Alert } from 'react-native';

import { db } from '@/db/client';
import { addWeighIn, deleteMeasurement } from '@/db/repos/bodyRepo';
import type { ProgressData } from '@/db/repos/progressRepo';
import { bodyMeasurements } from '@/db/schema';
import { CM_PER_INCH, kgToLb, lbToKg } from '@/domain/units';
import { dayIndex } from '@/domain/trends';
import { changeText } from '@/features/progress/format';
import { DetailScreen, FactCard } from '@/features/progress/DetailScreen';
import { Body, Button, Card, RowGroup, RowLink, SectionLabel } from '@/ui/components';
import { NumberField } from '@/ui/fields';
import { formatLb, formatMonthDay, formatShortDate } from '@/ui/format';
import { hapticSuccess } from '@/ui/motion';
import { ScrubChart } from '@/ui/progressCharts';
import { colors } from '@/ui/theme';

/** Weight trend, pace toward the goal, and weigh-in logging. */
export default function WeightScreen() {
  return (
    <DetailScreen title="Weight">
      {(data) => (
        <>
          <WeightTrendChart data={data} />
          <GoalCard data={data} />
          <LogWeighIn />
          <RecentWeighIns from={data.window.from} to={data.window.to} />
        </>
      )}
    </DetailScreen>
  );
}

function WeightTrendChart({ data }: { data: ProgressData }) {
  const { weight, goalWeightKg, window } = data;
  const { points } = weight;
  const averages = points.map((p) => kgToLb(p.averageKg));
  const raw = points.map((p) => kgToLb(p.weightKg));
  // A goal far below the data would squash the trend into a flat line, so it only joins once close.
  const goal = goalWeightKg === null ? null : kgToLb(goalWeightKg);
  const low = Math.min(...raw);
  const high = Math.max(...raw);
  const goalFits = goal !== null && raw.length > 1 && goal > low - (high - low) * 1.5 && goal < high + (high - low) * 1.5;

  return (
    <ScrubChart
      title="7-day average"
      headline={weight.latestKg === null ? '—' : formatLb(weight.latestKg)}
      caption={weight.changeKg === null ? 'Weigh in a few times to see a trend.' : `${changeText(weight.changeKg, formatLb(Math.abs(weight.changeKg)))} over this range. Dots are single weigh-ins.`}
      kind="line"
      series={[{ label: 'Weight', color: colors.primary, values: averages }]}
      dots={raw}
      xs={points.map((p) => dayIndex(window.from, p.date))}
      goal={goalFits ? { value: goal, label: `Goal ${goal.toFixed(0)} lb` } : undefined}
      labels={points.map((p) => formatMonthDay(p.date))}
      formatAxis={(v) => String(Number(v.toFixed(2)))}
      describe={(i) => ({ headline: formatLb(points[i].averageKg), caption: `${formatShortDate(points[i].date)} · weighed ${formatLb(points[i].weightKg)}` })}
      height={210}
    />
  );
}

function GoalCard({ data }: { data: ProgressData }) {
  const { weight, goalWeightKg } = data;
  const rate = weight.kgPerWeek;
  return (
    <FactCard
      title="Toward your goal"
      facts={[
        ['Goal', goalWeightKg === null ? null : formatLb(goalWeightKg)],
        ['Left to go', goalWeightKg === null || weight.latestKg === null ? null : formatLb(Math.abs(goalWeightKg - weight.latestKg))],
        ['Current rate', rate === null ? null : `${rate > 0 ? '+' : ''}${formatLb(rate)} a week`],
        ['At this rate', weight.weeksToGoal === null ? null : `About ${Math.max(1, Math.round(weight.weeksToGoal))} weeks`],
      ]}
    />
  );
}

function LogWeighIn() {
  const [weightLb, setWeightLb] = useState<number | null>(null);
  const [waistIn, setWaistIn] = useState<number | null>(null);
  const [inputKey, setInputKey] = useState(0);

  const logWeight = () => {
    if (weightLb === null || weightLb < 70 || weightLb > 550) {
      Alert.alert('Check the weight', 'Enter your weight in pounds.');
      return;
    }
    addWeighIn(lbToKg(weightLb), new Date(), waistIn === null ? null : waistIn * CM_PER_INCH);
    hapticSuccess();
    setWeightLb(null);
    setWaistIn(null);
    setInputKey((key) => key + 1);
  };

  return (
    <Card>
      <NumberField key={inputKey} decimal label="Today's weight (lb)" value={weightLb} onChange={setWeightLb} />
      <NumberField key={`w${inputKey}`} decimal label="Waist (inches, optional)" value={waistIn} onChange={setWaistIn} />
      <Button label="Log weigh-in" onPress={logWeight} />
    </Card>
  );
}

function RecentWeighIns({ from, to }: { from: string; to: string }) {
  const { data: rows } = useLiveQuery(db.select().from(bodyMeasurements).where(and(isNotNull(bodyMeasurements.weightKg), gte(bodyMeasurements.date, from), lte(bodyMeasurements.date, to))).orderBy(desc(bodyMeasurements.measuredAt)).limit(10), [from, to]);
  if (rows.length === 0) return null;

  const confirmDelete = (id: number) =>
    Alert.alert('Delete this weigh-in?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteMeasurement(id) },
    ]);

  return (
    <>
      <SectionLabel>Recent weigh-ins</SectionLabel>
      <RowGroup>
        {rows.map((row) => (
          <RowLink
            key={row.id}
            label={formatShortDate(row.date)}
            value={`${formatLb(row.weightKg!)}${row.waistCm ? ` · ${(row.waistCm / CM_PER_INCH).toFixed(1)} in` : ''}${row.source === 'manual' ? '' : ' · watch'}`}
            onPress={() => confirmDelete(row.id)}
          />
        ))}
      </RowGroup>
      <Body dim>Tap a weigh-in to delete it.</Body>
    </>
  );
}
