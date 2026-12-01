'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useMotionValue, useSpring, useTransform, type MotionValue } from 'motion/react';

interface Pointer {
  /** Smoothed pointer position, -1 (left/top) … 1 (right/bottom). */
  x: MotionValue<number>;
  y: MotionValue<number>;
}

const PointerContext = createContext<Pointer | null>(null);

export function ParallaxProvider({ children }: { children: ReactNode }) {
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 38, damping: 18, mass: 1 });
  const y = useSpring(rawY, { stiffness: 38, damping: 18, mass: 1 });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      rawX.set((e.clientX / window.innerWidth) * 2 - 1);
      rawY.set((e.clientY / window.innerHeight) * 2 - 1);
    };
    const reset = () => {
      rawX.set(0);
      rawY.set(0);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', reset);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('mouseleave', reset);
    };
  }, [rawX, rawY]);

  return <PointerContext.Provider value={{ x, y }}>{children}</PointerContext.Provider>;
}

export function usePointer(): Pointer {
  const ctx = useContext(PointerContext);
  if (!ctx) throw new Error('usePointer must be used inside <ParallaxProvider>');
  return ctx;
}

/** Offset (px) for an element at the given depth. Closer layers drift further, against the cursor. */
export function useParallax(depth: number, strength = 18) {
  const { x, y } = usePointer();
  return {
    x: useTransform(x, (v) => v * -strength * depth),
    y: useTransform(y, (v) => v * -strength * depth * 0.8),
  };
}
