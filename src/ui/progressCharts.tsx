/**
 * Charts for the Progress tab: a big one you can drag a finger across to read any point, and a
 * small one for tiles. Bars grow and lines draw in on the UI thread when their data changes.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { areaPath, labelIndexesByX, makeScale, nearestIndex, niceTicks, smoothPath, type Point } from './chartGeometry';
import { Card } from './components';
import { hapticSelect, M3_EASING_DECELERATE } from './motion';
import { colors, font, space, themedStyles, typeface } from './theme';

const AXIS_WIDTH = 38;
const TOP = 12;
const LABEL_HEIGHT = 20;
const SPARK_TOP = 5;
/** How long a reading stays up after the finger lifts. */
const HOLD_MS = 2500;

export interface ChartSeries {
  label: string;
  color: string;
  /** Null draws a gap, never a zero. */
  values: readonly (number | null)[];
}

export interface ScrubChartProps {
  title: string;
  headline: string;
  caption: string;
  kind: 'bars' | 'line';
  /** Several series stack as bars; a line uses the first. */
  series: readonly ChartSeries[];
  /** One per point, along the bottom. Only the ones that fit are drawn. */
  labels: readonly string[];
  /** What the headline and caption read while a finger is on point `i`. */
  describe: (i: number) => { headline: string; caption: string };
  formatAxis: (value: number) => string;
  /** Position of each point, for readings that aren't evenly spaced in time. */
  xs?: readonly number[];
  /** Raw readings drawn as faint dots behind a smoothed line. */
  dots?: readonly number[];
  goal?: { value: number; label: string };
  /** Draw small values at the top, e.g. pace, where lower is better. */
  invert?: boolean;
  height?: number;
  emptyText?: string;
}

export function ScrubChart(props: ScrubChartProps) {
  const { title, headline, caption, series, describe, emptyText = 'Nothing recorded in this range yet.' } = props;
  const [selected, setSelected] = useState<number | null>(null);
  const count = series[0]?.values.length ?? 0;
  const hasData = series.some((s) => s.values.some((v) => v !== null && v !== 0));
  // The range can shrink while a point is still held.
  const active = selected !== null && selected < count ? selected : null;
  const shown = active === null ? { headline, caption } : describe(active);

  return (
    <Card>
      <View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.headline} numberOfLines={1} adjustsFontSizeToFit>
          {shown.headline}
        </Text>
        <Text style={styles.caption} numberOfLines={2}>
          {shown.caption}
        </Text>
      </View>
      {series.length > 1 ? <Legend series={series} /> : null}
      {hasData ? (
        <View accessible accessibilityRole="image" accessibilityLabel={`${title} chart. ${headline}. ${caption}`}>
          <Plot {...props} selected={active} onSelect={setSelected} />
        </View>
      ) : (
        <Text style={[styles.caption, { paddingVertical: space.lg }]}>{emptyText}</Text>
      )}
    </Card>
  );
}

function Legend({ series }: { series: readonly ChartSeries[] }) {
  return (
    <View style={styles.legend}>
      {series.map((s) => (
        <View key={s.label} style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: s.color }]} />
          <Text style={styles.legendText}>{s.label}</Text>
        </View>
      ))}
    </View>
  );
}

function Plot({
  kind,
  series,
  labels,
  formatAxis,
  xs,
  dots,
  goal,
  invert = false,
  height = 170,
  selected,
  onSelect,
}: ScrubChartProps & { selected: number | null; onSelect: (i: number | null) => void }) {
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const count = series[0].values.length;
  const totals = Array.from({ length: count }, (_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  const known = kind === 'bars' ? [0, ...totals] : series[0].values.filter((v): v is number => v !== null);
  const domain = [...known, ...(dots ?? []), ...(goal ? [goal.value] : [])];
  const ticks = niceTicks(Math.min(...domain), Math.max(...domain), 4);

  const bottom = height - LABEL_HEIGHT;
  const right = Math.max(1, width - AXIS_WIDTH);
  const y = makeScale(ticks[0], ticks.at(-1)!, invert ? TOP : bottom, invert ? bottom : TOP);
  const slot = right / Math.max(1, count);
  const place = xs && xs.length > 1 ? makeScale(xs[0], xs.at(-1)!, 6, right - 6) : null;
  const centers = Array.from({ length: count }, (_, i) =>
    kind === 'bars' ? (i + 0.5) * slot : place ? place(xs![i]) : count === 1 ? right / 2 : 6 + (i / (count - 1)) * (right - 12),
  );
  const labelled = labelIndexesByX(centers, 5, 48);
  const pan = useScrub(centers, onSelect);

  return (
    <View onLayout={onLayout} style={{ height }} {...pan}>
      {width > 0 ? (
        // Touches must land on the wrapper, so positions are always measured from its left edge.
        <View pointerEvents="none" style={{ width, height }}>
          <Svg width={width} height={height} style={styles.layer}>
            {ticks.map((t) => (
              <G key={t}>
                <Line x1={0} x2={right} y1={y(t)} y2={y(t)} stroke={colors.outlineVariant} strokeWidth={1} opacity={0.5} />
                <SvgText x={width} y={y(t) + 4} fill={colors.onSurfaceVariant} fontSize={font.caption} textAnchor="end">
                  {formatAxis(t)}
                </SvgText>
              </G>
            ))}
            {labelled.map((i) => (
              <SvgText
                key={i}
                x={centers[i]}
                y={height - 4}
                fill={colors.onSurfaceVariant}
                fontSize={font.caption}
                textAnchor={centers[i] < 24 ? 'start' : centers[i] > right - 24 ? 'end' : 'middle'}
              >
                {labels[i]}
              </SvgText>
            ))}
          </Svg>

          <Reveal kind={kind} width={right} height={bottom} dataKey={series.map((s) => s.values.join()).join('|')}>
            <Svg width={right} height={bottom}>
              {kind === 'bars' ? (
                <Bars series={series} centers={centers} slot={slot} y={y} bottom={bottom} selected={selected} />
              ) : (
                <>
                  {(dots ?? []).map((v, i) => (
                    <Circle key={i} cx={centers[i]} cy={y(v)} r={2.2} fill={colors.outline} opacity={0.7} />
                  ))}
                  <TrendLine values={series[0].values} color={series[0].color} centers={centers} y={y} top={TOP} bottom={bottom} />
                </>
              )}
            </Svg>
          </Reveal>

          <Svg width={width} height={height} style={styles.layer}>
            {goal ? (
              <>
                <Line x1={0} x2={right} y1={y(goal.value)} y2={y(goal.value)} stroke={colors.onSurfaceVariant} strokeWidth={1.5} strokeDasharray="6 4" />
                <SvgText x={2} y={y(goal.value) - 5} fill={colors.onSurface} fontSize={font.caption} fontWeight="700">
                  {goal.label}
                </SvgText>
              </>
            ) : null}
            {selected !== null ? (
              <>
                <Line x1={centers[selected]} x2={centers[selected]} y1={TOP - 6} y2={bottom} stroke={colors.onSurface} strokeWidth={1} opacity={0.7} />
                {kind === 'line' && series[0].values[selected] !== null ? (
                  <Circle cx={centers[selected]} cy={y(series[0].values[selected]!)} r={6} fill={series[0].color} stroke={colors.surface} strokeWidth={2} />
                ) : null}
              </>
            ) : null}
          </Svg>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Touch handling. A sideways drag reads the chart; a vertical one is handed back to the page so
 * scrolling still works when it starts on a chart.
 */
function useScrub(centers: readonly number[], onSelect: (i: number | null) => void) {
  const latest = useRef({ centers, onSelect });
  useEffect(() => {
    latest.current = { centers, onSelect };
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const [responder] = useState(() => {
    let current = -1;
    let left = 0;
    const read = (x: number) => {
      const next = nearestIndex(latest.current.centers, x);
      if (next === current) return;
      // Quiet on first touch, which may just be the start of a scroll.
      if (current !== -1) hapticSelect();
      current = next;
      latest.current.onSelect(next);
    };
    const release = (delay: number) => {
      current = -1;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => latest.current.onSelect(null), delay);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: (e) => {
        if (timer.current) clearTimeout(timer.current);
        left = e.nativeEvent.pageX - e.nativeEvent.locationX;
        read(e.nativeEvent.locationX);
      },
      // locationX jumps when the finger leaves the view it started on, so measure from the page.
      onPanResponderMove: (e) => read(e.nativeEvent.pageX - left),
      onPanResponderTerminationRequest: (_, g) => Math.abs(g.dy) >= Math.abs(g.dx),
      onPanResponderRelease: () => release(HOLD_MS),
      onPanResponderTerminate: () => release(0),
    });
  });
  return responder.panHandlers;
}

/** Bars rise from the baseline; lines are uncovered left to right. Skipped when the phone asks for less motion. */
function Reveal({ kind, width, height, dataKey, children }: { kind: 'bars' | 'line'; width: number; height: number; dataKey: string; children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(reducedMotion ? 1 : 0);
  useEffect(() => {
    if (reducedMotion) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: 480, easing: M3_EASING_DECELERATE });
  }, [dataKey, reducedMotion, progress]);

  const style = useAnimatedStyle(() =>
    kind === 'bars' ? { width, transform: [{ scaleY: Math.max(0.001, progress.value) }] } : { width: width * progress.value, transform: [{ scaleY: 1 }] },
  );
  return <Animated.View style={[styles.layer, { height, overflow: 'hidden', transformOrigin: 'bottom' }, style]}>{children}</Animated.View>;
}

function Bars({
  series,
  centers,
  slot,
  y,
  bottom,
  selected,
}: {
  series: readonly ChartSeries[];
  centers: readonly number[];
  slot: number;
  y: (v: number) => number;
  bottom: number;
  selected: number | null;
}) {
  const barWidth = Math.max(3, Math.min(24, slot - Math.max(2, slot * 0.25)));
  return (
    <>
      {centers.map((cx, i) => {
        const x = cx - barWidth / 2;
        const parts = series.filter((s) => (s.values[i] ?? 0) > 0);
        const opacity = selected === null || selected === i ? 1 : 0.45;
        if (series.every((s) => s.values[i] === null)) {
          return <Rect key={i} x={x} y={bottom - 2} width={barWidth} height={2} rx={1} fill={colors.outline} opacity={0.6} />;
        }
        let base = 0;
        return (
          <G key={i} opacity={opacity}>
            {parts.map((s, p) => {
              const from = y(base);
              base += s.values[i]!;
              // A 2px gap keeps stacked segments apart without outlines.
              const height = Math.max(1, from - y(base) - (p > 0 ? 2 : 0));
              const top = y(base);
              return p === parts.length - 1 ? (
                <Path key={s.label} d={roundedTop(x, top, barWidth, height)} fill={s.color} />
              ) : (
                <Rect key={s.label} x={x} y={top} width={barWidth} height={height} fill={s.color} />
              );
            })}
          </G>
        );
      })}
    </>
  );
}

function roundedTop(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x} ${y + h} V${y + r} Q${x} ${y} ${x + r} ${y} H${x + w - r} Q${x + w} ${y} ${x + w} ${y + r} V${y + h} Z`;
}

function TrendLine({ values, color, centers, y, top, bottom }: { values: readonly (number | null)[]; color: string; centers: readonly number[]; y: (v: number) => number; top: number; bottom: number }) {
  // A missing reading is joined across: these are slow trends, and a break would hide the direction.
  const points: Point[] = values.flatMap((v, i) => (v === null ? [] : [{ x: centers[i], y: y(v) }]));
  const last = points.at(-1);
  return (
    <>
      <Path d={areaPath(points, top, bottom)} fill={color} opacity={0.12} />
      <Path d={smoothPath(points, top, bottom)} stroke={color} strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      {last ? <Circle cx={last.x} cy={last.y} r={5} fill={color} stroke={colors.surface} strokeWidth={2} /> : null}
    </>
  );
}

/** A tile-sized trend with no axes. The tile's own text carries the numbers. */
export function Sparkline({ values, color, kind = 'line', goal, height = 38 }: { values: readonly (number | null)[]; color: string; kind?: 'bars' | 'line'; goal?: number | null; height?: number }) {
  const [width, setWidth] = useState(0);
  const known = values.filter((v): v is number => v !== null);
  const bars = kind === 'bars';
  const domain = [...known, ...(bars ? [0] : []), ...(goal ? [goal] : [])];
  const y = makeScale(Math.min(...domain), Math.max(...domain), height - (bars ? 0 : 5), SPARK_TOP);
  const slot = width / Math.max(1, values.length);
  const centers = values.map((_, i) => (bars ? (i + 0.5) * slot : values.length === 1 ? width / 2 : 5 + (i / (values.length - 1)) * (width - 10)));

  return (
    <View style={{ height }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && known.some((v) => v !== 0) ? (
        <Reveal kind={kind} width={width} height={height} dataKey={values.join()}>
          <Svg width={width} height={height}>
            {bars ? (
              <Bars series={[{ label: '', color, values }]} centers={centers} slot={slot} y={y} bottom={height} selected={null} />
            ) : (
              <TrendLine values={values} color={color} centers={centers} y={y} top={SPARK_TOP} bottom={height} />
            )}
            {goal ? <Line x1={0} x2={width} y1={y(goal)} y2={y(goal)} stroke={colors.onSurfaceVariant} strokeWidth={1.5} strokeDasharray="6 4" /> : null}
          </Svg>
        </Reveal>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() => ({
  layer: { position: 'absolute', left: 0, top: 0 },
  title: { color: colors.onSurfaceVariant, fontSize: font.small + 1, ...typeface('bodyMedium') },
  headline: { color: colors.onSurface, fontSize: font.display, ...typeface('metric'), letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  caption: { color: colors.onSurfaceVariant, fontSize: font.small, ...typeface('body'), lineHeight: 18 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  legendText: { color: colors.onSurfaceVariant, fontSize: font.small - 1, ...typeface('bodyMedium') },
}));
