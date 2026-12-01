'use client';

import Image from 'next/image';
import { AnimatePresence, motion, type Variants } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Photo } from '@/lib/types';
import { EASE_OUT, SOFT_SPRING, pad2 } from '@/lib/motion';
import { Placeholder } from './Placeholder';
import { IdCard } from './IdCard';
import { Chevron } from './Chevron';
import styles from './MemoryLightbox.module.css';

export interface FocusState {
  variant: 'group' | 'portrait';
  index: number;
}

interface Props {
  state: FocusState | null;
  group: Photo[];
  portraits: Photo[];
  onChange: (index: number) => void;
  onClose: () => void;
}

export function MemoryLightbox({ state, group, portraits, onChange, onClose }: Props) {
  return (
    <AnimatePresence>
      {state && (
        <Panel
          key="memory-lightbox"
          variant={state.variant}
          index={state.index}
          photos={state.variant === 'group' ? group : portraits}
          onChange={onChange}
          onClose={onClose}
        />
      )}
    </AnimatePresence>
  );
}

const LARGE_SIZES = '(max-width: 640px) 86vw, 640px';
const OPEN_CARD_PX = 320;

/** A classmate's ID card pulled out large; it swings in on its lanyard and flips on click. */
function HangingCard({ photo }: { photo: Photo }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <div className={styles.hang} onClick={(e) => e.stopPropagation()}>
      <span className={styles.hangRibbon} aria-hidden />
      <span className={styles.hangClip} aria-hidden />
      <button
        type="button"
        className={styles.hangCard}
        aria-pressed={flipped}
        aria-label={`${photo.name}, ${photo.reg}. Flip the card`}
        onClick={() => setFlipped((f) => !f)}
      >
        <IdCard photo={photo} widthPx={OPEN_CARD_PX} flipped={flipped} seen />
      </button>
      <p className={styles.hangHint}>Click the card to see the back</p>
    </div>
  );
}

const cardVariants: Variants = {
  enter: (dir: number) =>
    dir === 0
      ? { opacity: 0, scale: 0.62, y: 140, rotate: -9, filter: 'blur(6px)' }
      : { opacity: 0, x: dir * 260, rotate: dir * 9, scale: 0.9, filter: 'blur(0px)' },
  center: (dir: number) => ({
    opacity: 1,
    x: 0,
    y: 0,
    scale: 1,
    filter: 'blur(0px)',
    rotate: 0,
    transition: dir === 0 ? { ...SOFT_SPRING, stiffness: 110, damping: 18 } : SOFT_SPRING,
  }),
  exit: (dir: number) => ({
    opacity: 0,
    x: dir * -260,
    rotate: dir * -9,
    scale: 0.9,
    transition: { duration: 0.45, ease: EASE_OUT },
  }),
};

interface PanelProps {
  variant: FocusState['variant'];
  index: number;
  photos: Photo[];
  onChange: (index: number) => void;
  onClose: () => void;
}

function Panel({ variant, index, photos, onChange, onClose }: PanelProps) {
  const [dir, setDir] = useState(0);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const closeRef = useRef<HTMLButtonElement>(null);
  const total = photos.length;
  const photo = photos[index] ?? photos[0];

  const go = useCallback(
    (d: number) => {
      if (total < 2) return;
      setDir(d);
      onChange((index + d + total) % total);
    },
    [index, total, onChange],
  );

  // Fetch the neighbouring portraits ahead of time so stepping through feels instant.
  useEffect(() => {
    if (variant !== 'portrait') return;
    for (const d of [1, -1]) {
      const next = photos[(index + d + total) % total];
      if (!next?.src) continue;
      const img = new window.Image();
      img.sizes = LARGE_SIZES;
      if (next.srcSet) img.srcset = next.srcSet;
      img.src = next.src;
    }
  }, [variant, index, photos, total]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, onClose]);

  const ratio = ratios[photo.id] ?? 3 / 2;
  const label = variant === 'portrait' ? photo.name ?? photo.placeholderLabel : photo.caption ?? photo.placeholderLabel;

  return (
    <motion.div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={label ? `Memory: ${label}` : 'Memory'}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.5, ease: EASE_OUT } }}
      transition={{ duration: 0.6, ease: EASE_OUT }}
      onClick={onClose}
    >
      <div className={styles.backdrop} />

      <motion.div
        className={styles.stage}
        exit={{ scale: 0.92, y: 40, transition: { duration: 0.5, ease: EASE_OUT } }}
      >
        <AnimatePresence initial custom={dir}>
          <motion.div
            key={photo.id}
            custom={dir}
            variants={cardVariants}
            initial="enter"
            animate="center"
            exit="exit"
            className={styles.slide}
            drag={total > 1 ? 'x' : false}
            dragSnapToOrigin
            dragElastic={0.55}
            onDragEnd={(_, info) => {
              if (info.offset.x < -80 || info.velocity.x < -600) go(1);
              else if (info.offset.x > 80 || info.velocity.x > 600) go(-1);
            }}
          >
            {variant === 'portrait' ? (
              <HangingCard photo={photo} />
            ) : (
              <figure className={styles.frameWrap} onClick={(e) => e.stopPropagation()}>
                <span className={styles.frame} style={{ '--ar': ratio } as CSSProperties}>
                  {photo.src ? (
                    <Image
                      src={photo.src}
                      alt={photo.caption ?? 'CSE class group photograph'}
                      fill
                      sizes="92vw"
                      quality={86}
                      draggable={false}
                      style={{ objectFit: 'contain' }}
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        if (img.naturalWidth && img.naturalHeight) {
                          const r = img.naturalWidth / img.naturalHeight;
                          setRatios((prev) => (prev[photo.id] === r ? prev : { ...prev, [photo.id]: r }));
                        }
                      }}
                    />
                  ) : (
                    <Placeholder variant="group" label={photo.placeholderLabel ?? 'Group photo'} />
                  )}
                </span>
                {photo.caption && <figcaption className={styles.caption}>{photo.caption}</figcaption>}
              </figure>
            )}
          </motion.div>
        </AnimatePresence>
      </motion.div>

      <motion.div
        className={styles.controls}
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.6, ease: EASE_OUT }}
      >
        <button type="button" className={styles.arrow} onClick={() => go(-1)} aria-label="Previous memory" disabled={total < 2}>
          <Chevron dir="left" />
        </button>
        <span className={styles.counter}>
          <b>{pad2(index + 1)}</b> / {pad2(total)}
        </span>
        <button type="button" className={styles.arrow} onClick={() => go(1)} aria-label="Next memory" disabled={total < 2}>
          <Chevron dir="right" />
        </button>
      </motion.div>

      <button
        ref={closeRef}
        type="button"
        className={styles.close}
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label="Close"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
        </svg>
      </button>
    </motion.div>
  );
}
