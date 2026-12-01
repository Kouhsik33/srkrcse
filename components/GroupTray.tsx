'use client';

import Image from 'next/image';
import { motion } from 'motion/react';
import { useEffect, useState, type CSSProperties } from 'react';
import type { Photo } from '@/lib/types';
import { EASE_OUT, SOFT_SPRING } from '@/lib/motion';
import { beatAt, useIntro } from '@/lib/intro';
import { useParallax } from './Parallax';
import { Placeholder } from './Placeholder';
import styles from './GroupTray.module.css';

/** Most prints laid out at once; any further photos are reachable in the full-size view. */
const MAX_SHOWN = 5;
/** Quiet time after the last input before the prints shrink back and fade. */
const REST_AFTER_MS = 2500;
const WAKE_EVENTS = ['pointermove', 'pointerdown', 'wheel', 'keydown', 'touchstart'] as const;

interface Props {
  photos: Photo[];
  /** Hidden while the wall is being scrolled. */
  visible: boolean;
  onOpen: (index: number) => void;
}

/** The group photographs, laid out like a handful of prints along the bottom of the screen. */
export function GroupTray({ photos, visible, onOpen }: Props) {
  const { x, y } = useParallax(0.5);
  const intro = useIntro();
  const [opening, setOpening] = useState(true);
  const [resting, setResting] = useState(false);
  /** When the prints arrive: after the opening scene, or at once if it was skipped. */
  const arriveAt = beatAt('tray', intro);
  const shown = photos.slice(0, MAX_SHOWN);
  const middle = (shown.length - 1) / 2;

  useEffect(() => {
    const timer = setTimeout(() => setOpening(false), (arriveAt + 1.5) * 1000);
    return () => clearTimeout(timer);
  }, [arriveAt]);

  // Any input wakes the prints; when input stops, they settle back into a quiet row.
  // A print that is hovered keeps its zoom (whileHover takes precedence while hovered).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wake = () => {
      setResting(false);
      clearTimeout(timer);
      timer = setTimeout(() => setResting(true), REST_AFTER_MS);
    };
    // the first rest waits until the prints have arrived and been seen
    timer = setTimeout(() => setResting(true), (beatAt('tray') + 3) * 1000);
    for (const type of WAKE_EVENTS) window.addEventListener(type, wake, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const type of WAKE_EVENTS) window.removeEventListener(type, wake);
    };
  }, []);

  const quiet = resting && visible && !opening;

  return (
    <div className={styles.tray} data-visible={visible} inert={!visible}>
      <motion.div
        className={styles.shade}
        aria-hidden
        initial={{ opacity: 0 }}
        animate={{ opacity: visible ? 1 : 0 }}
        transition={{ duration: 0.6, delay: opening && visible ? arriveAt : 0 }}
      />
      <motion.ul className={styles.row} style={{ x, y, '--n': shown.length } as unknown as CSSProperties}>
        {shown.map((photo, i) => {
          const offset = i - middle;
          const label = photo.caption ?? photo.placeholderLabel ?? 'Class photograph';
          return (
            <motion.li
              key={photo.id}
              className={styles.item}
              style={{ zIndex: shown.length - Math.round(Math.abs(offset)) }}
              initial={{ opacity: 0, y: 90, rotate: offset * 9, scale: 0.9 }}
              animate={
                visible
                  ? quiet
                    ? { opacity: 0.45, y: Math.abs(offset) * 8, rotate: offset * 3.5 || -1.5, scale: 0.7 }
                    : { opacity: 1, y: Math.abs(offset) * 8, rotate: offset * 3.5 || -1.5, scale: 1 }
                  : { opacity: 0, y: 120, rotate: offset * 8, scale: 0.92 }
              }
              transition={
                visible
                  ? opening
                    ? { ...SOFT_SPRING, delay: arriveAt + i * 0.07 }
                    : { ...SOFT_SPRING, delay: 0 }
                  : { duration: 0.35, ease: EASE_OUT }
              }
              whileHover={{ y: -14, rotate: 0, scale: 1.14, opacity: 1, zIndex: 20, transition: SOFT_SPRING }}
            >
              <button
                type="button"
                className={`${styles.card} ${quiet ? styles.quiet : ''}`}
                aria-label={`${label}. Open`}
                onClick={() => onOpen(i)}
              >
                {photo.src ? (
                  <Image
                    src={photo.src}
                    alt={photo.caption ?? 'CSE class group photograph'}
                    fill
                    sizes="(max-width: 640px) 60vw, 360px"
                    quality={82}
                    priority
                    draggable={false}
                    style={{ objectFit: 'cover', objectPosition: photo.focus ?? '50% 40%' }}
                  />
                ) : (
                  <Placeholder variant="group" label={photo.placeholderLabel ?? 'Group photo'} />
                )}
                {photo.caption && <span className={styles.caption}>{photo.caption}</span>}
              </button>
            </motion.li>
          );
        })}
      </motion.ul>
    </div>
  );
}
