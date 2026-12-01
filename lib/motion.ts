'use client';

export const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export const SOFT_SPRING = { type: 'spring', stiffness: 160, damping: 22, mass: 0.9 } as const;

/** Stable pseudo-random number in [0, 1) for a string, so rotations don't change between renders. */
export function seeded(id: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export const pad2 = (n: number) => String(n).padStart(2, '0');
