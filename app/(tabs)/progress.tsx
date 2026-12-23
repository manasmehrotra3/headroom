import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import type { ProgressData } from '@/db/repos/progressRepo';
import { todayKey } from '@/domain/dates';
import { highlights } from '@/domain/milestones';
import { PROGRESS_RANGES, progressHeadline, SPORTS, type NutrientProgress, type ProgressRange } from '@/domain/progress';
import { kgToLb } from '@/domain/units';
import { TabHeader } from '@/features/navigation/TabHeader';
import { BestTimes } from '@/features/progress/BestTimes';
import { changeText, formatPeriod, previousLabel, SPORT_STYLES, sportChange } from '@/features/progress/format';
import { MilestoneRow } from '@/features/progress/MilestoneRow';
import { ProgressTile } from '@/features/progress/ProgressTile';
import { useMilestones, useProgress } from '@/features/progress/useProgress';
import { eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { db } from '@/db/client';
import { syncState, settings } from '@/db/schema';
import { SNAPSHOT } from '@/sync/weeklyReview';
import { ListGroup, SectionHeader, SegmentedControl } from '@/ui/cards';
import { Body, Button, Card, RowGroup, RowLink, Screen, SectionLabel } from '@/ui/components';
import { ScallopBadge } from '@/ui/expressive';
import { formatHoursMinutes, formatMonthDay } from '@/ui/format';
import { M3Enter, M3Pressable } from '@/ui/motion';
import { ScrubChart, Sparkline } from '@/ui/progressCharts';
import { colors, font, radius, space, themedStyles, typeface } from '@/ui/theme';

/** How everything is moving over one range: training, body and food. Each tile opens its own screen. */
export default function ProgressTab() {
  const today = todayKey();
  const [range, setRange] = useState<ProgressRange>('12W');
  const { data: snapshots } = useLiveQuery(db.select().from(syncState).where(eq(syncState.key, SNAPSHOT)));
  const { data: preferences } = useLiveQuery(db.select().from(settings));
  const saved = snapshots[0]?.value && preferences[0]?.weeklyReviewEnabled ? JSON.parse(snapshots[0].value) : null;
  const data = useProgress(range, today);

  return (
    <Screen scrollKey="progress" bottomInset>
      <TabHeader
        title="Progress"
        calendar={{ label: 'Training calendar', onPress: () => router.push({ pathname: '/progress/calendar', params: { range } }) }}
      />

      <View style={{ marginBottom: space.md }}>
        <SegmentedControl options={PROGRESS_RANGES} value={range} onChange={setRange} />
      </View>

      <M3Enter index={0}>
        <SectionLabel>Weekly review</SectionLabel>
        <View style={{ gap: space.lg }}>
          {saved ? (
            <Card style={{ marginBottom: 0 }}>
              <Body>{saved.observation}</Body>
              <Body dim>{saved.focus}</Body>
              <Button label={'Review · ' + formatMonthDay(saved.end)} onPress={() => router.push({ pathname: '/progress/review', params: { scheduled: 'yes' } })} />
            </Card>
          ) : (
            <Button variant="secondary" label="Review the past seven days" onPress={() => router.push('/progress/review')} />
          )}
          <Banner data={data} />
        </View>
      </M3Enter>
      <M3Enter index={1}>
        <TrainingChart data={data} />
      </M3Enter>
      <M3Enter index={2}>
        <Tiles data={data} />
      </M3Enter>
      <M3Enter index={3}>
        <BestTimes data={data} onPress={() => router.push({ pathname: '/progress/[sport]', params: { sport: 'run', range } })} />
        <FoodCard data={data} />
        <Text style={styles.footnote}>
          {range === 'YTD' ? 'January 1 through today, including food logged today. Weekly averages use elapsed days after the first week.' :
            `Distance and food are compared with ${previousLabel(data.window)}. Weight, VO2 max and strength are measured from the start of the range.`}
        </Text>
      </M3Enter>

      <M3Enter index={4}>
        <Milestones ytd={range === 'YTD'} />
      </M3Enter>

      <SectionLabel>More</SectionLabel>
      <RowGroup>
        {saved ? <RowLink label="Review the past seven days" onPress={() => router.push('/progress/review')} /> : null}
        <RowLink label="Training calendar" onPress={() => router.push({ pathname: '/progress/calendar', params: { range } })} />
        <RowLink label="Race predictor" onPress={() => router.push('/progress/predictor')} />
        <RowLink label="Log a weigh-in" onPress={() => router.push('/progress/weight')} />
        <RowLink label="All workout history" onPress={() => router.push({ pathname: '/insights/runs', params: { range } })} />
        <RowLink label="Progress photos" onPress={() => router.push('/edit/photos')} />
      </RowGroup>
    </Screen>
  );
}

/** The latest few. Opens the full list with what is coming up. */
function Milestones({ ytd }: { ytd: boolean }) {
  const today = todayKey();
  const { reached } = useMilestones(today, ytd);
  const open = () => router.push({ pathname: '/progress/milestones', params: { range: ytd ? 'YTD' : 'all' } });
  return (
    <>
      <SectionHeader title="Milestones" action={{ label: 'See all', onPress: open }} />
      {reached.length > 0 ? (
        <ListGroup>
          {highlights(reached).map((m) => (
            <MilestoneRow key={m.id} milestone={m} today={today} onPress={open} />
          ))}
        </ListGroup>
      ) : (
        <Card>
          <Body dim>Your records show up here after a few sessions.</Body>
        </Card>
      )}
    </>
  );
}

function Banner({ data }: { data: ProgressData }) {
  const headline = progressHeadline([
    ...SPORTS.map((sport) => ({ label: SPORT_STYLES[sport].title.toLowerCase(), status: data[sport].status })),
    { label: 'VO2 max', status: data.vo2.status },
    { label: 'weight', status: data.weight.status },
    { label: 'strength', status: data.strength.status },
    { label: 'calories', status: data.food.kcal.status },
    { label: 'protein', status: data.food.protein.status },
  ]);
  return (
    <Card tone="primary" style={styles.banner}>
      {headline.known > 0 ? <ScallopBadge label={String(headline.improving)} size={58} backgroundColor={colors.primary} textColor={colors.onPrimary} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={styles.bannerTitle}>{headline.title}</Text>
        <Text style={styles.bannerDetail}>{headline.detail}</Text>
      </View>
    </Card>
  );
}

function TrainingChart({ data }: { data: ProgressData }) {
  const { buckets, minutesPerWeek, previousMinutesPerWeek } = data.training;
  const duration = (minutes: number) => formatHoursMinutes(Math.round(minutes));
  const change = previousMinutesPerWeek ? Math.round((minutesPerWeek / previousMinutesPerWeek - 1) * 100) : null;
  const layers = [
    { key: 'run', label: 'Run', color: colors.sportRun },
    { key: 'cycling', label: 'Ride', color: colors.sportCycling },
    { key: 'swim', label: 'Swim', color: colors.sportSwim },
    { key: 'other', label: 'Gym and other', color: colors.outline },
  ] as const;

  return (
    <ScrubChart
      title="Training per week"
      headline={duration(minutesPerWeek)}
      caption={change === null ? 'Average over this range' : `Average, ${change === 0 ? 'the same as' : `${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% on`} ${previousLabel(data.window)}`}
      kind="bars"
      series={layers.map((l) => ({ label: l.label, color: l.color, values: buckets.map((b) => b[l.key] / 60) }))}
      labels={data.window.buckets.map((b) => formatMonthDay(b.from))}
      formatAxis={(h) => `${Number(h.toFixed(1))} h`}
      describe={(i) => {
        const parts = layers.filter((l) => buckets[i][l.key] >= 1).map((l) => `${l.label} ${duration(buckets[i][l.key])}`);
        const total = layers.reduce((sum, l) => sum + buckets[i][l.key], 0);
        return { headline: duration(total), caption: [formatPeriod(data.window.buckets[i]), ...parts].join(' · ') };
      }}
    />
  );
}

function Tiles({ data }: { data: ProgressData }) {
  const { range } = data.window;
  const { vo2, weight, strength } = data;

  const sports = SPORTS.map((sport) => {
    const s = SPORT_STYLES[sport];
    const p = data[sport];
    return (
      <ProgressTile
        key={sport}
        label={s.title}
        value={p.sessions ? s.distance(p.metersPerWeek) : '—'}
        unit={p.sessions ? `${s.unit}/wk` : undefined}
        change={range === 'YTD' ? p.sessions + ' sessions this year' : sportChange(p) ?? (p.sessions ? 'No earlier data' : 'None in this range')}
        status={p.status}
        onPress={() => router.push({ pathname: '/progress/[sport]', params: { sport, range } })}
      >
        <Sparkline kind="bars" values={p.weeklyMeters} color={s.color()} />
      </ProgressTile>
    );
  });

  const tiles = [
    ...sports,
    <ProgressTile
      key="vo2"
      label="VO2 max"
      value={vo2.latest === null ? '—' : vo2.latest.toFixed(1)}
      change={vo2.change === null ? 'Not enough readings' : changeText(vo2.change, Math.abs(vo2.change).toFixed(1))}
      status={vo2.status}
      onPress={() => router.push({ pathname: '/insights/vo2', params: { range: data.window.range } })}
    >
      <Sparkline values={vo2.points.map((p) => p.vo2Max)} color={colors.tertiary} />
    </ProgressTile>,
    <ProgressTile
      key="weight"
      label="Weight"
      value={weight.latestKg === null ? '—' : kgToLb(weight.latestKg).toFixed(1)}
      unit={weight.latestKg === null ? undefined : 'lb'}
      change={weight.changeKg === null ? 'Not enough weigh-ins' : changeText(weight.changeKg, `${kgToLb(Math.abs(weight.changeKg)).toFixed(1)} lb`)}
      status={weight.status}
      onPress={() => router.push({ pathname: '/progress/weight', params: { range } })}
    >
      <Sparkline values={weight.points.map((p) => p.averageKg)} color={colors.primary} />
    </ProgressTile>,
    <ProgressTile
      key="strength"
      label="Strength"
      value={strength.changePercent === null ? '—' : `${strength.changePercent > 0 ? '+' : ''}${strength.changePercent.toFixed(1)}`}
      unit={strength.changePercent === null ? undefined : '%'}
      change={strength.changePercent === null ? 'Repeat a lift to compare' : 'Est. one-rep max'}
      status={strength.status}
      onPress={() => router.push({ pathname: '/progress/strength', params: { range } })}
    >
      <Sparkline values={strength.index} color={colors.primary} />
    </ProgressTile>,
  ];

  return (
    <View style={styles.tiles}>
      {[0, 2, 4].map((i) => (
        <View key={i} style={styles.tileRow}>
          {tiles.slice(i, i + 2)}
        </View>
      ))}
    </View>
  );
}

function FoodCard({ data }: { data: ProgressData }) {
  const { food } = data;
  return (
    <M3Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/progress/food', params: { range: data.window.range } })} scaleTo={0.98} style={styles.food}>
      <Nutrient label="Calories" unit="kcal" nutrient={food.kcal} color={colors.primary} />
      <Nutrient label="Protein" unit="g" nutrient={food.protein} color={colors.tertiary} />
      <Body dim>{food.daysLogged === 0 ? 'No food logged in this range.' : `Logged ${food.daysLogged} of ${food.days} days. Dashed line is your target.`}</Body>
    </M3Pressable>
  );
}

function Nutrient({ label, unit, nutrient, color }: { label: string; unit: string; nutrient: NutrientProgress; color: string }) {
  const number = (v: number) => Math.round(v).toLocaleString('en-US');
  return (
    <View style={{ gap: space.xs }}>
      <View style={styles.nutrientHeader}>
        <Text style={styles.nutrientLabel}>{label}</Text>
        <Text style={styles.nutrientValue}>
          {nutrient.average === null ? '—' : number(nutrient.average)}
          <Text style={styles.nutrientUnit}>
            {' '}
            {nutrient.target === null ? unit : `/ ${number(nutrient.target)} ${unit}`}
          </Text>
        </Text>
      </View>
      <Sparkline kind="bars" values={nutrient.values} color={color} goal={nutrient.target} height={48} />
    </View>
  );
}

const styles = themedStyles(() => ({
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  bannerTitle: { color: colors.onPrimaryContainer, fontSize: font.title - 2, ...typeface('title'), letterSpacing: -0.3 },
  bannerDetail: { color: colors.onPrimaryContainer, fontSize: font.small, ...typeface('body'), lineHeight: 19, marginTop: 2 },
  tiles: { gap: space.md, marginBottom: space.md },
  tileRow: { flexDirection: 'row', gap: space.md },
  food: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: space.lg, gap: space.lg, marginBottom: space.sm },
  nutrientHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  nutrientLabel: { color: colors.onSurfaceVariant, fontSize: font.small + 1, ...typeface('bodyMedium') },
  nutrientValue: { color: colors.onSurface, fontSize: font.large, ...typeface('metric'), fontVariant: ['tabular-nums'] },
  nutrientUnit: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body') },
  footnote: { color: colors.onSurfaceVariant, fontSize: font.small - 1, ...typeface('body'), lineHeight: 17, paddingHorizontal: space.xs },
}));
