import { useEffect, useRef, type ReactNode } from 'react';
import type { TextProps } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

/** Animate only a changed reading. The final formatted value is available to accessibility immediately. */
export function MetricValue({ value, children, ...rest }: TextProps & { value: string; children?: ReactNode }) {
  const reduced = useReducedMotion();
  const prior = useRef(value);
  const changed = prior.current !== value;
  useEffect(() => { prior.current = value; }, [value]);
  return (
    <Animated.Text key={value} {...rest} entering={!reduced && changed ? FadeInDown.duration(240) : undefined}>
      {value}{children}
    </Animated.Text>
  );
}
