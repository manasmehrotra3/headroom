/**
 * Native UI-thread confetti particle shower built on React Native Reanimated.
 * Uses a single shared progress driver for smooth 60/120fps physics, palette-matched
 * Headroom colors, and automatic Reduced Motion opt-out.
 */
import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { ConfettiBurst } from '@/stores/celebrations';
import { colors } from './theme';

interface ParticleSpec {
  id: number;
  startX: number;
  startY: number;
  vx: number;
  vy: number;
  gravity: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  spinSpeed: number;
  initialRot: number;
  flutterFreq: number;
  flutterPhase: number;
  delayFrac: number;
  width: number;
  height: number;
  borderRadius: number;
  color: string;
}

/** Deterministic PRNG so each burst id yields a lively, balanced distribution. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildParticles(
  seed: number,
  intensity: 'micro' | 'milestone',
  screenW: number,
  screenH: number,
): ParticleSpec[] {
  const rand = mulberry32(seed * 7919 + 17);
  const count = intensity === 'milestone' ? 54 : 30;
  const palette = [
    colors.primary,
    colors.success,
    colors.tertiary,
    colors.warning,
    colors.sportRun,
    colors.onPrimaryContainer,
  ];

  const shapes = [
    { w: 11, h: 5, r: 99 }, // pill
    { w: 9, h: 6, r: 2 },   // rect
    { w: 7, h: 7, r: 99 },  // circle
    { w: 13, h: 4, r: 2 },  // ribbon
  ];

  const list: ParticleSpec[] = [];
  for (let i = 0; i < count; i++) {
    const shape = shapes[i % shapes.length];
    const color = palette[i % palette.length];
    const scale = 0.85 + rand() * 0.45;

    if (intensity === 'micro') {
      const angle = (Math.PI * 2 * i) / count + (rand() - 0.5) * 0.42;
      const speed = 130 + rand() * 210;
      list.push({
        id: i,
        startX: screenW * 0.5 + (rand() - 0.5) * 32,
        startY: screenH * 0.34 + (rand() - 0.5) * 20,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 170,
        gravity: 540 + rand() * 190,
        swayAmp: 12 + rand() * 20,
        swayFreq: 5 + rand() * 4,
        swayPhase: rand() * Math.PI * 2,
        spinSpeed: (rand() - 0.5) * 720,
        initialRot: rand() * 360,
        flutterFreq: 8 + rand() * 8,
        flutterPhase: rand() * Math.PI * 2,
        delayFrac: rand() * 0.08,
        width: shape.w * scale,
        height: shape.h * scale,
        borderRadius: shape.r,
        color,
      });
    } else {
      // Three-point canopy launch for full milestone celebration.
      const emitter = i % 3;
      const originX = emitter === 0 ? screenW * 0.22 : emitter === 1 ? screenW * 0.78 : screenW * 0.5;
      const originY = emitter === 2 ? screenH * 0.14 : screenH * 0.22;
      const spreadAngle = -Math.PI / 2 + (rand() - 0.5) * Math.PI * 1.15;
      const speed = 170 + rand() * 310;
      list.push({
        id: i,
        startX: originX + (rand() - 0.5) * 44,
        startY: originY + (rand() - 0.5) * 18,
        vx: Math.cos(spreadAngle) * speed,
        vy: Math.sin(spreadAngle) * speed - 90,
        gravity: 480 + rand() * 220,
        swayAmp: 16 + rand() * 28,
        swayFreq: 5 + rand() * 5,
        swayPhase: rand() * Math.PI * 2,
        spinSpeed: (rand() - 0.5) * 860,
        initialRot: rand() * 360,
        flutterFreq: 10 + rand() * 8,
        flutterPhase: rand() * Math.PI * 2,
        delayFrac: (emitter === 2 ? 0 : 0.06) + rand() * 0.14,
        width: shape.w * scale,
        height: shape.h * scale,
        borderRadius: shape.r,
        color,
      });
    }
  }
  return list;
}

function ConfettiPiece({
  spec,
  progress,
}: {
  spec: ParticleSpec;
  progress: SharedValue<number>;
}) {
  const style = useAnimatedStyle(() => {
    const raw = (progress.value - spec.delayFrac) / (1 - spec.delayFrac);
    if (raw <= 0 || raw >= 1) {
      return { opacity: 0 };
    }
    const t = raw;
    // Ease horizontal velocity slightly for air drag.
    const dragT = t * (1 - 0.22 * t);
    const x = spec.startX + spec.vx * dragT + Math.sin(t * spec.swayFreq + spec.swayPhase) * spec.swayAmp;
    const y = spec.startY + spec.vy * t + 0.5 * spec.gravity * t * t;
    const rot = spec.initialRot + spec.spinSpeed * t;
    const scaleY = 0.35 + 0.65 * Math.abs(Math.cos(t * spec.flutterFreq + spec.flutterPhase));
    const opacity = t < 0.08 ? t / 0.08 : t > 0.72 ? Math.max(0, (1 - t) / 0.28) : 1;

    return {
      opacity,
      transform: [
        { translateX: x },
        { translateY: y },
        { rotate: `${rot}deg` },
        { scaleY },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.piece,
        {
          width: spec.width,
          height: spec.height,
          borderRadius: spec.borderRadius,
          backgroundColor: spec.color,
        },
        style,
      ]}
    />
  );
}

export function ConfettiOverlay({
  burst,
  onDone,
}: {
  burst: ConfettiBurst | null;
  onDone?: (id: number) => void;
}) {
  const reducedMotion = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const progress = useSharedValue(0);

  const particles = useMemo(() => {
    if (!burst || reducedMotion) return [];
    return buildParticles(burst.id, burst.intensity, width, height);
  }, [burst?.id, burst?.intensity, reducedMotion, width, height]);

  useEffect(() => {
    if (!burst || reducedMotion) return;
    const burstId = burst.id;
    const duration = burst.intensity === 'milestone' ? 2700 : 2000;
    cancelAnimation(progress);
    progress.value = 0;
    progress.value = withTiming(
      1,
      { duration, easing: Easing.linear },
      (finished) => {
        if (finished && onDone) {
          scheduleOnRN(onDone, burstId);
        }
      },
    );
    return () => cancelAnimation(progress);
  }, [burst?.id, burst?.intensity, reducedMotion, progress, onDone]);

  if (!burst || reducedMotion || particles.length === 0) return null;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root]}>
      {particles.map((spec) => (
        <ConfettiPiece key={`${burst.id}-${spec.id}`} spec={spec} progress={progress} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    zIndex: 300,
    overflow: 'hidden',
  },
  piece: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
});
