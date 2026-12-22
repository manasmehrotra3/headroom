import { getExercise } from '@/data/exercises';
import type { ProgressData } from '@/db/repos/progressRepo';
import { DetailScreen, FactCard } from '@/features/progress/DetailScreen';
import { formatPeriod } from '@/features/progress/format';
import { Body } from '@/ui/components';
import { formatLb, formatMonthDay } from '@/ui/format';
import { ScrubChart } from '@/ui/progressCharts';
import { colors } from '@/ui/theme';

/** One line for overall strength, and the lifts that set new bests. */
export default function StrengthScreen() {
  return <DetailScreen title="Strength">{(data) => <StrengthDetail data={data} />}</DetailScreen>;
}

const percent = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;

function StrengthDetail({ data }: { data: ProgressData }) {
  const { strength, strengthPrs, window } = data;
  // Trained buckets only; before there is anything to compare, the line would be a flat zero.
  const comparable = strength.changePercent !== null;
  // A lift's first ever session is a best by default, which isn't news.
  const prs = strengthPrs.filter((pr) => pr.previousE1rmKg !== null).sort((a, b) => (a.date < b.date ? 1 : -1));

  return (
    <>
      <ScrubChart
        title="Estimated one-rep max"
        headline={strength.changePercent === null ? '—' : percent(strength.changePercent)}
        caption="Change since the start of this range, averaged across the lifts you repeat."
        kind="line"
        series={[{ label: 'Strength', color: colors.primary, values: comparable ? strength.index : [] }]}
        labels={window.buckets.map((b) => formatMonthDay(b.from))}
        formatAxis={(v) => `${Number(v.toFixed(2))}%`}
        describe={(i) => {
          const value = strength.index[i];
          return { headline: value === null ? 'No lifting' : percent(value), caption: formatPeriod(window.buckets[i]) };
        }}
        emptyText="Log the same lift in two different weeks to see a trend."
      />
      <FactCard title="New bests" facts={prs.map((pr) => [getExercise(pr.exerciseId).name, `${formatLb(pr.weightKg, 0)} × ${pr.reps}`] as const)} />
      {prs.length === 0 ? <Body dim>No new bests in this range yet.</Body> : null}
    </>
  );
}
