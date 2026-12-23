import { router } from 'expo-router';

import type { ProgressData } from '@/db/repos/progressRepo';
import type { NutrientProgress } from '@/domain/progress';
import { DetailScreen, FactCard } from '@/features/progress/DetailScreen';
import { formatPeriod } from '@/features/progress/format';
import { Body, RowLink } from '@/ui/components';
import { formatMonthDay } from '@/ui/format';
import { ScrubChart } from '@/ui/progressCharts';
import { colors } from '@/ui/theme';

/** Calories and protein against target. */
export default function FoodProgressScreen() {
  return (
    <DetailScreen title="Calories and protein">
      {(data) => (
        <>
          <NutrientChart title="Calories" unit="kcal" nutrient={data.food.kcal} data={data} color={colors.primary} />
          <NutrientChart title="Protein" unit="g" nutrient={data.food.protein} data={data} color={colors.tertiary} />
          <FactCard
            title="In this range"
            facts={[
              ['Days logged', `${data.food.daysLogged} of ${data.food.days}`],
              ['Calories on target', data.food.daysLogged ? `${data.food.kcal.daysOnTarget} days` : null],
              ['Protein on target', data.food.daysLogged ? `${data.food.protein.daysOnTarget} days` : null],
            ]}
          />
          <Body dim>Days with nothing logged show as a gap and are left out of averages. {data.window.range === 'YTD' ? 'Year to date includes today’s entries.' : 'Today joins once it is over.'}</Body>
          <RowLink label="Past days" onPress={() => router.push({ pathname: '/food/history', params: { range: data.window.range } })} />
        </>
      )}
    </DetailScreen>
  );
}

function NutrientChart({ title, unit, nutrient, data, color }: { title: string; unit: string; nutrient: NutrientProgress; data: ProgressData; color: string }) {
  const { slots } = data.food;
  const show = (v: number) => `${Math.round(v).toLocaleString('en-US')} ${unit}`;
  const daily = slots[0].from === slots[0].to;
  return (
    <ScrubChart
      title={`${title} per day`}
      headline={nutrient.average === null ? '—' : show(nutrient.average)}
      caption={nutrient.target === null ? 'Average of logged days' : `Average of logged days. Target ${show(nutrient.target)}`}
      kind="bars"
      series={[{ label: title, color, values: nutrient.values }]}
      goal={nutrient.target === null ? undefined : { value: nutrient.target, label: 'Target' }}
      labels={slots.map((s) => formatMonthDay(s.from))}
      formatAxis={(v) => v.toLocaleString('en-US')}
      describe={(i) => {
        const value = nutrient.values[i];
        return { headline: value === null ? 'Not logged' : show(value), caption: `${formatPeriod(slots[i])}${daily ? '' : ', daily average'}` };
      }}
      emptyText="No food logged in this range yet."
    />
  );
}
