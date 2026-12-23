import { and, desc, eq, gte, isNull, lte } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { db } from '@/db/client';
import type { ProgressData } from '@/db/repos/progressRepo';
import { activities } from '@/db/schema';
import { SPORTS, type Sport } from '@/domain/progress';
import { formatDuration, formatPace } from '@/domain/units';
import { BestTimes } from '@/features/progress/BestTimes';
import { DetailScreen, FactCard } from '@/features/progress/DetailScreen';
import { formatPeriod, previousLabel, SPORT_STYLES, sportChange } from '@/features/progress/format';
import { RowGroup, RowLink, SectionLabel } from '@/ui/components';
import { formatHoursMinutes, formatMonthDay, formatShortDate } from '@/ui/format';
import { ScrubChart } from '@/ui/progressCharts';

/** Running, cycling or swimming: how far, how fast, best times, and every session in the range. */
export default function SportScreen() {
  const { sport } = useLocalSearchParams<{ sport: string }>();
  const known = SPORTS.find((s) => s === sport);
  if (!known) return <Redirect href="/(tabs)/progress" />;
  return <DetailScreen title={SPORT_STYLES[known].title}>{(data) => <SportDetail sport={known} data={data} />}</DetailScreen>;
}

function SportDetail({ sport, data }: { sport: Sport; data: ProgressData }) {
  const s = SPORT_STYLES[sport];
  const p = data[sport];
  const { buckets, from, to } = data.window;
  const change = sportChange(p);
  const labels = buckets.map((b) => formatMonthDay(b.from));
  const speeds = p.speed.map((mps) => (mps === null ? null : s.speedValue(mps)));
  const distance = (meters: number) => (meters > 0 ? `${s.distance(meters)} ${s.unit}` : null);

  const { data: sessions } = useLiveQuery(
    db
      .select()
      .from(activities)
      .where(
        and(
          eq(activities.type, sport),
          isNull(activities.duplicateOf),
          gte(activities.date, from),
          lte(activities.date, to),
        ),
      )
      .orderBy(desc(activities.startedAt))
      .limit(25),
    [sport, from, to],
  );

  return (
    <>
      <ScrubChart
        title="Distance per week"
        headline={`${s.distance(p.metersPerWeek)} ${s.unit}`}
        caption={p.isNew ? 'Average. New in this range.' : change ? `Average. ${change} vs ${previousLabel(data.window)}` : 'Average over this range'}
        kind="bars"
        series={[{ label: s.title, color: s.color(), values: p.weeklyMeters.map(s.axis) }]}
        labels={labels}
        formatAxis={(v) => v.toLocaleString('en-US')}
        describe={(i) => ({ headline: `${s.distance(p.weeklyMeters[i])} ${s.unit}`, caption: `${formatPeriod(buckets[i])}${data.window.weeksPerBucket > 1 ? ', average per week' : ''}` })}
      />

      {sport === 'run' ? <BestTimes data={data} /> : null}
      {sport === 'run' ? <PaceAtSameEffort data={data} /> : null}

      <ScrubChart
        title={s.speedTitle}
        headline={p.averageSpeed === null ? '—' : s.formatSpeed(s.speedValue(p.averageSpeed))}
        caption={s.speedIsPace ? 'Over this range. Higher on the chart is faster.' : 'Over this range'}
        kind="line"
        series={[{ label: s.speedTitle, color: s.color(), values: speeds }]}
        labels={labels}
        invert={s.speedIsPace}
        formatAxis={s.formatSpeedAxis}
        describe={(i) => ({ headline: speeds[i] === null ? 'No sessions' : s.formatSpeed(speeds[i]), caption: formatPeriod(buckets[i]) })}
      />

      <FactCard
        title="In this range"
        facts={[
          ['Sessions', String(p.sessions)],
          ['Total time', p.totalSec > 0 ? formatHoursMinutes(Math.round(p.totalSec / 60)) : null],
          ['Longest', distance(p.longestM)],
          ['Biggest week', distance(p.bestWeekM)],
          ['Average heart rate', p.averageHr === null ? null : `${p.averageHr} bpm`],
        ]}
      />

      {sessions.length > 0 ? (
        <>
          <SectionLabel>{sport === 'run' ? 'Recent runs' : sport === 'cycling' ? 'Recent rides' : 'Recent swims'}</SectionLabel>
          <RowGroup>
            {sessions.map((a) => {
              const distText = a.distanceM ? `${s.distance(a.distanceM)} ${s.unit}` : null;
              const meta = [distText, formatDuration(a.durationSec), a.avgHr ? `${a.avgHr} bpm` : null].filter(Boolean).join(' · ');
              return (
                <RowLink
                  key={a.id}
                  label={`${formatShortDate(a.date)} · ${a.title}`}
                  value={meta}
                  onPress={() => router.push(`/activity/${a.id}`)}
                />
              );
            })}
          </RowGroup>
        </>
      ) : null}

      <RowLink label="Full workout history" onPress={() => router.push({ pathname: '/insights/runs', params: { sport, range: data.window.range } })} />
    </>
  );
}

function PaceAtSameEffort({ data }: { data: ProgressData }) {
  const { pace } = data;
  const points = pace?.points ?? [];
  const change = pace?.changeSecPerMile ?? null;
  const seconds = change === null ? 0 : Math.abs(Math.round(change));

  return (
    <ScrubChart
      title="Pace at the same heart rate"
      headline={points.length ? formatPace(points.at(-1)!.paceSecPerMile) : '—'}
      caption={
        change === null
          ? 'Compares runs near your usual heart rate, so faster means fitter.'
          : `Latest run near ${pace!.refHr} bpm. ${seconds === 0 ? 'No change' : `${seconds} s/mi ${change < 0 ? 'faster' : 'slower'}`} over this range.`
      }
      kind="line"
      series={[{ label: 'Pace', color: SPORT_STYLES.run.color(), values: points.length > 1 ? points.map((p) => p.paceSecPerMile) : [] }]}
      labels={points.map((p) => formatMonthDay(p.date))}
      invert
      formatAxis={formatDuration}
      describe={(i) => ({ headline: formatPace(points[i].paceSecPerMile), caption: `${formatShortDate(points[i].date)} · ${points[i].avgHr} bpm` })}
      emptyText="Needs a few runs with heart rate at a similar effort."
    />
  );
}
