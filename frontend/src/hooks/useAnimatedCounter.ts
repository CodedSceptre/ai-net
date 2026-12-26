// src/hooks/useAnimatedCounter.ts
import { useEffect, useState } from 'react';
import { useReducedMotion, useSpring, useMotionValueEvent } from 'framer-motion';

export interface UseAnimatedCounterOptions {
  /** Spring stiffness (default 80). */
  stiffness?: number;
  /** Spring damping (default 18). */
  damping?: number;
  /** Decimal precision to preserve while animating (default 0). */
  decimals?: number;
}

/**
 * Animates a numeric value using a framer-motion spring, returning a
 * plain React state number so it can be safely rendered as text.
 * Starts from the previous value on updates, avoiding layout shift,
 * and respects `prefers-reduced-motion`.
 */
export function useAnimatedCounter(
  target: number,
  options: UseAnimatedCounterOptions = {},
): number {
  const { stiffness = 80, damping = 18, decimals = 0 } = options;
  const prefersReducedMotion = useReducedMotion();

  const spring = useSpring(target, { stiffness, damping });
  const [display, setDisplay] = useState(target);

  useEffect(() => {
    if (prefersReducedMotion) {
      setDisplay(target);
      return;
    }
    spring.set(target);
  }, [target, spring, prefersReducedMotion]);

  useMotionValueEvent(spring, 'change', (v) => {
    if (decimals > 0) {
      const precision = 10 ** decimals;
      setDisplay(Math.round(v * precision) / precision);
    } else {
      setDisplay(Math.round(v));
    }
  });

  return prefersReducedMotion ? target : display;
}
