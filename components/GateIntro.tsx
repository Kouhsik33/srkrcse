'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { BEATS, beatAt, finishIntro, getIntro, skipIntro, useIntro } from '@/lib/intro';
import { Logo } from './IdCard';
import styles from './GateIntro.module.css';

/** Any of these during the scene skips straight to the final frame. */
const SKIP_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/**
 * The campus gate, shut. The class badge (drawn by CentralTitle, above this layer) is held to
 * the reader, a laser scans it, the reader turns green and the gates swing open onto the wall.
 */
export function GateIntro() {
  const intro = useIntro();
  /** The scene waits, frozen on its first frame, until the page is ready, so every beat shares one clock. */
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(false);
  /** Size of the badge, so the laser and reader line up with it at any screen size. */
  const [badge, setBadge] = useState({ w: 0, h: 0 });

  // the beats of the scene
  useEffect(() => {
    if (intro.mode === 'reduced' || intro.skipped) {
      // reduced motion: a short fade; skipped: the gate is already out of the way
      const t = setTimeout(() => setGone(true), intro.mode === 'reduced' ? 450 : 320);
      return () => clearTimeout(t);
    }
    setOpen(false);
    setGone(false);
    setRunning(true);
    const s = getIntro();
    const timers = [
      setTimeout(() => setOpen(true), beatAt('open', s) * 1000),
      setTimeout(() => setGone(true), (BEATS.open + 1) * s.rate * 1000),
      setTimeout(finishIntro, beatAt('end', s) * 1000),
    ];
    return () => timers.forEach(clearTimeout);
  }, [intro.mode, intro.skipped]);

  // R1: any input skips
  useEffect(() => {
    if (intro.done) return;
    const skip = () => skipIntro();
    for (const type of SKIP_EVENTS) window.addEventListener(type, skip, { capture: true, passive: true });
    return () => {
      for (const type of SKIP_EVENTS) window.removeEventListener(type, skip, { capture: true });
    };
  }, [intro.done]);

  useEffect(() => {
    const measure = () => {
      const el = document.querySelector('[data-badge]') as HTMLElement | null;
      if (el) setBadge({ w: el.offsetWidth, h: el.offsetHeight });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  if (gone) return null;

  if (intro.mode === 'reduced') return <div className={styles.fade} aria-hidden />;

  const style = { '--rate': intro.rate, '--bw': `${badge.w}px`, '--bh': `${badge.h}px` } as CSSProperties;

  return (
    <>
      <div
        key={intro.mode}
        className={styles.gate}
        data-open={open}
        data-running={running}
        data-skipped={intro.skipped}
        style={style}
        aria-hidden
      >
        <div className={`${styles.leaf} ${styles.left}`} />
        <div className={`${styles.leaf} ${styles.right}`} />
        <div className={styles.arch}>
          <Logo />
          SRKR ENGINEERING COLLEGE
          <small>MAIN GATE · STUDENTS ONLY</small>
        </div>
        <div className={styles.reader}>
          <i className={styles.led} />
          <span className={styles.screen}>
            <span className={styles.waiting}>HOLD YOUR CARD TO THE READER</span>
            <span className={styles.granted}>ACCESS GRANTED · CLASS OF 2027</span>
          </span>
        </div>
      </div>
      {!intro.skipped && <i key={`laser-${intro.mode}`} className={styles.laser} data-running={running} style={style} aria-hidden />}
      {!intro.skipped && !open && (
        <button type="button" className={styles.skip} onClick={skipIntro}>
          Skip intro
        </button>
      )}
    </>
  );
}
