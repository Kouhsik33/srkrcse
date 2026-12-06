'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useIntro } from '@/lib/intro';
import type { Signature } from '@/lib/shirt/geometry';
import { loadSignatures } from '@/lib/shirt/signatures';
import styles from './SkySignatures.module.css';

/*
 * Every signature the class has drawn, floating in the sky behind the cards.
 * When the wall opens they write themselves in one after another; then they drift across
 * in three layers of depth (far: small, faint and slow; near: bigger, brighter, quicker).
 * Anyone who signs while the page is open writes in gold.
 */

/** Far, middle and near: height in px, opacity, seconds to cross the screen. */
const LAYERS = [
  { h: 22, op: 0.5, s: 80 },
  { h: 31, op: 0.72, s: 56 },
  { h: 41, op: 0.92, s: 38 },
] as const;
/** Phones show a share of the class at a time, so the sky stays light. */
const PHONE_MAX = 30;
const WRITE_GAP = 0.12;
const REFRESH_MS = 60_000;

const hash = (s: string, salt = 0) => {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  // mix the bits well, so near-identical register numbers (M2, M3) land far apart
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

interface Floater {
  reg: string;
  sig: Signature;
  layer: number;
  /** Height on screen, 4–90% from the top. */
  y: number;
  /** Where in its crossing it starts, 0–1, so the sky is full from the first frame. */
  phase: number;
  /** Order it is written in when the wall opens. */
  order: number;
  fresh: boolean;
}

export function SkySignatures() {
  const intro = useIntro();
  const [sigs, setSigs] = useState<Record<string, Signature>>({});
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [phone, setPhone] = useState(false);
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    const check = () => setPhone(window.innerWidth < 640);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  // load once the intro ends, then check for new signatures every minute
  useEffect(() => {
    if (!intro.done) return;
    let alive = true;
    const pull = () =>
      loadSignatures().then((m) => {
        if (!alive) return;
        if (seen.current) {
          const added = Object.keys(m).filter((r) => !seen.current!.has(r));
          if (added.length) setFresh((f) => new Set([...f, ...added]));
        }
        seen.current = new Set(Object.keys(m));
        setSigs(m);
      });
    pull();
    const t = setInterval(pull, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [intro.done]);

  const floaters = useMemo<Floater[]>(() => {
    let regs = Object.keys(sigs).sort((a, b) => hash(a, 3) - hash(b, 3));
    if (phone && regs.length > PHONE_MAX) regs = [...regs.filter((r) => fresh.has(r)), ...regs.filter((r) => !fresh.has(r))].slice(0, PHONE_MAX);
    return regs.map((reg, i) => ({
      reg,
      sig: sigs[reg],
      layer: i % 3,
      y: 4 + hash(reg, 1) * 86,
      phase: hash(reg, 2),
      order: i,
      fresh: fresh.has(reg),
    }));
  }, [sigs, fresh, phone]);

  if (!floaters.length) return null;

  return (
    <div className={styles.sky} aria-hidden>
      {floaters.map((f) => {
        const L = LAYERS[f.layer];
        const w = (L.h * f.sig.w) / 100;
        return (
          <div
            key={f.reg}
            className={styles.drift}
            data-fresh={f.fresh || undefined}
            style={{
              top: `${f.y}%`,
              width: w,
              height: L.h,
              opacity: L.op,
              animationDuration: `${L.s}s`,
              animationDelay: `-${(f.phase * L.s).toFixed(1)}s`,
              // where it rests for people who turn animations off
              ['--x' as string]: `${(f.phase * 92).toFixed(1)}%`,
            }}
          >
            <svg viewBox={`0 0 ${f.sig.w} 100`} preserveAspectRatio="xMidYMid meet">
              <path
                d={f.sig.d}
                pathLength={1}
                strokeWidth={f.layer === 0 ? 5 : 4}
                style={{ animationDelay: f.fresh ? '0s' : `${(f.order * WRITE_GAP).toFixed(2)}s` }}
              />
            </svg>
          </div>
        );
      })}
    </div>
  );
}
