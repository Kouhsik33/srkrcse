'use client';

import { motion } from 'motion/react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { beatAt, useIntro } from '@/lib/intro';
import type { ClearZone } from '@/lib/types';
import { Barcode, COLLEGE, Logo } from './IdCard';
import styles from './CentralTitle.module.css';

const TITLE = 'SRKR - CSE-D';
const BATCH = { from: '2023', to: '2027' };
const SIGN_OFF = 'signing off';
/** How long writing "signing off" takes on a first visit. */
const WRITE_SECONDS = 1.3;

interface Props {
  /** Reports the area the badge covers, so the wall can arrange itself around it. */
  onMeasure: (zone: ClearZone) => void;
  members: number;
}

/**
 * The class ID badge. In the opening scene it is held up to the gate reader, scanned,
 * and grows into the middle of the screen as the gates open; it then stays at the centre
 * of the wall and signs off.
 */
export function CentralTitle({ onMeasure, members }: Props) {
  const intro = useIntro();
  const badgeRef = useRef<HTMLDivElement>(null);
  /** Held on the first frame until the page is ready, like the gate, so both share one clock. */
  const [running, setRunning] = useState(false);
  useEffect(() => setRunning(true), []);
  const playing = intro.mode !== 'reduced' && !intro.skipped;
  const signDelay = beatAt('signOff', intro);
  const writeFor = playing ? WRITE_SECONDS * Math.max(intro.rate, 0.6) : 0;

  // offset sizes ignore the scene's transform, so the resting area is known straight away
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      const badge = badgeRef.current;
      if (!badge) return;
      onMeasure({ halfWidth: badge.offsetWidth / 2, top: -badge.offsetHeight / 2, bottom: badge.offsetHeight / 2 });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
    };
  }, [onMeasure, intro.mode]);

  return (
    // above the gate during the scene; behind the wall of cards once it ends
    <div className={styles.anchor} data-grounded={intro.done}>
      <div
        key={intro.mode}
        className={`${styles.hold} ${playing ? styles.atGate : ''}`}
        data-running={running}
        style={{ '--rate': intro.rate } as CSSProperties}
      >
        <span className={styles.spotlight} aria-hidden />
        <div ref={badgeRef} className={styles.badge} data-badge="">
          <i className={`${styles.rib} ${styles.ribL}`} aria-hidden />
          <i className={`${styles.rib} ${styles.ribR}`} aria-hidden />
          <header>
            <Logo />
            <div>
              <b>{COLLEGE}</b>
              <span>CLASS IDENTITY CARD</span>
            </div>
          </header>
          <div className={styles.strip}>
            <h1 className={styles.badgeTitle}>{TITLE}</h1>
          </div>
          <p className={styles.badgeYears} aria-label={`B.Tech CSE, Section D, batch ${BATCH.from} to ${BATCH.to}`}>
            <span>B.Tech CSE</span>+<span>Section D</span>+<span>
              {BATCH.from} → {BATCH.to}
            </span>
          </p>
          {/* written on from left to right after the gates open, then a blinking cursor */}
          <p className={styles.badgeSign}>
            <motion.span
              // restarted once the scene is running, so the delay uses this visit's real pace
              key={playing ? `write-${intro.mode}-${running}` : 'written'}
              className={styles.ink}
              initial={playing ? { clipPath: 'inset(-20% 100% -20% -5%)' } : false}
              animate={{ clipPath: playing && !running ? 'inset(-20% 100% -20% -5%)' : 'inset(-20% -5% -20% -5%)' }}
              transition={{ delay: signDelay, duration: writeFor, ease: [0.45, 0.05, 0.35, 1] }}
            >
              {SIGN_OFF}
            </motion.span>
            <span key={`cursor-${running}`} className={styles.cursor} style={{ animationDelay: `${signDelay + writeFor}s` }} aria-hidden />
          </p>
          <footer>
            <span>{members} MEMBERS · B.TECH CSE</span>
            <Barcode seed="class-of-2027" className={styles.badgeBar} />
          </footer>
        </div>
      </div>
    </div>
  );
}
