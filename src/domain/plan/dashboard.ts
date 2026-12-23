import { addDays, daysBetween, type DateKey } from '../dates';
import { paceAtSimilarHr, typicalRunHr } from '../review';
import { formatDuration, metersToMiles, paceSecPerMile } from '../units';
import { RACE_TYPES, type RaceContext } from './race';

interface Activity {
  date: DateKey;
  type: string;
  durationSec: number;
  distanceM: number | null;
  avgHr: number | null;
  duplicateOf: number | null;
}

interface Indicator {
  name: string;
  state: 'On track' | 'Building' | 'No data' | 'Recorded';
  detail: string;
  action: string;
}

/** Recent training evidence, never an overall clearance to race. */
export function raceDashboard(context: RaceContext, today: DateKey, activities: Activity[], predicted: number | null, fuelDate?: DateKey) {
  const { race, phase } = context;
  const spec = RACE_TYPES[race.type];
  const recent = activities.filter((a) => a.duplicateOf === null && a.date <= today && a.date >= addDays(today, -41) && a.durationSec > 0);
  const runs = recent.filter((a) => a.type === 'run');
  const weeks = new Set(runs.filter((a) => a.date >= addDays(today, -27)).map((a) => Math.floor(daysBetween(a.date, today) / 7))).size;
  const last = runs.filter((a) => a.date >= addDays(today, -13));
  const prior = runs.filter((a) => a.date < addDays(today, -13) && a.date >= addDays(today, -27));
  const minutes = (rows: Activity[]) => Math.round(rows.reduce((n, a) => n + a.durationSec, 0) / 120);
  const miles = metersToMiles([...last, ...prior].reduce((n, a) => n + (a.distanceM ?? 0), 0));
  const taper = phase === 'taper' || phase === 'race_week';
  const rows: Indicator[] = [];
  const reference = taper ? spec.peakLongRunMin : context.longRunMin;
  const longest = Math.round(Math.max(0, ...runs.map((r) => r.durationSec / 60)));
  rows.push({
    name: 'Long-run endurance',
    state: !longest ? 'No data' : longest >= reference * 0.75 ? 'On track' : 'Building',
    detail: longest + ' min longest run in six weeks · ' + reference + ' min ' + (taper ? 'peak' : 'phase') + ' reference. On track starts at 75%.',
    action: 'Review your next scheduled long run in Train.',
  }, {
    name: 'Consistency', state: !weeks ? 'No data' : weeks === 4 ? 'On track' : 'Building',
    detail: 'Runs in ' + weeks + ' of the last four 7-day periods.',
    action: 'Choose a regular run slot that fits your schedule.',
  }, {
    name: 'Weekly running volume', state: last.length + prior.length ? 'Recorded' : 'No data',
    detail: minutes(last) + ' min/week over two weeks, previously ' + minutes(prior) + ' min/week.' +
      (miles ? ' Four-week average ' + (miles / 4).toFixed(1) + ' mi/week with distance recorded.' : ''),
    action: 'Log your runs to track weekly volume.',
  });
  const timed = runs.filter((r) => r.avgHr && r.distanceM && r.distanceM > 400);
  const hr = typicalRunHr(timed);
  const delta = hr && paceAtSimilarHr(timed.map((a) => ({ date: a.date, avgHr: a.avgHr!, paceSecPerMile: paceSecPerMile(a.distanceM!, a.durationSec) })), hr).changeSecPerMile;
  rows.push({
    name: 'Aerobic trend', state: delta == null ? 'No data' : 'Recorded',
    detail: delta == null ? 'Needs two runs with distance and similar heart rates.' :
      Math.abs(Math.round(delta)) + ' s/mi ' + (delta <= 0 ? 'faster' : 'slower') + ' near ' + hr + ' bpm across recent runs.',
    action: 'Record heart rate and distance on comparable runs.',
  });
  if (spec.discipline === 'tri') {
    const ride = Math.round(Math.max(0, ...recent.filter((a) => a.type === 'cycling').map((a) => a.durationSec / 60)));
    const swim = Math.round(Math.max(0, ...recent.filter((a) => a.type === 'swim').map((a) => a.distanceM ?? 0)));
    rows.push({ name: 'Bike endurance', state: ride ? 'Recorded' : 'No data', detail: ride + ' min longest ride in six weeks · ' + spec.peakLongRideMin + ' min peak reference.', action: 'Check your long ride in Train.' },
      { name: 'Swim endurance', state: swim ? 'Recorded' : 'No data', detail: swim + ' m longest session in six weeks · ' + spec.swimM + ' m race swim.', action: 'Log swim distance for your next comparison.' });
  }
  if (race.goalTimeSec) {
    const gap = predicted == null || !last.length && !prior.length ? null : predicted - race.goalTimeSec;
    rows.push({ name: 'Goal time', state: gap == null ? 'No data' : gap <= 0 ? 'On track' : 'Building',
      detail: gap == null ? 'Needs recent runs and a finish estimate.' : 'Estimate ' + formatDuration(Math.abs(gap)) + (gap <= 0 ? ' inside' : ' over') + ' your goal. This is a model estimate.',
      action: 'Compare the prediction with your goal before changing your pace.' });
  }
  if (spec.runM >= 21000 || spec.discipline === 'tri') {
    const practiced = runs.some((a) => a.date === fuelDate);
    rows.push({ name: 'Fueling practice', state: practiced ? 'Recorded' : 'No data',
      detail: practiced ? 'Practice logged on ' + fuelDate : 'No rehearsal marked in the last six weeks.',
      action: 'Mark a recent run where you rehearsed your race fueling.' });
  }
  const focus = taper ? 'Keep the taper and race dates clear. Leave missed sessions behind.' :
    rows.find((row) => row.state === 'Building' || row.state === 'No data')?.action ?? 'Keep your scheduled sessions and check in after the next long run.';
  return { rows, focus, runDates: [...new Set(runs.map((a) => a.date))].sort().reverse() };
}
