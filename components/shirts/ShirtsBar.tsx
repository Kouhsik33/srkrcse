'use client';

import { motion } from 'motion/react';
import { EASE_OUT } from '@/lib/motion';
import { beatAt, useIntro } from '@/lib/intro';
import { useShirts } from './ShirtsHub';
import styles from './shirts.module.css';

/** Top-right buttons: the two leaderboards and your own shirt. */
export function ShirtsBar({ hidden }: { hidden: boolean }) {
  const intro = useIntro();
  const { session, openBoard, openShirt, isOpen } = useShirts();
  const away = hidden || isOpen;
  return (
    <motion.nav
      className={styles.bar}
      aria-label="Signature shirts"
      onPointerDown={(e) => e.stopPropagation()}
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: away ? 0 : 1, y: away ? -10 : 0 }}
      transition={{ delay: away ? 0 : beatAt('tray', intro), duration: 0.6, ease: EASE_OUT }}
      style={{ pointerEvents: away ? 'none' : undefined }}
      inert={away}
    >
      <button type="button" onClick={openBoard}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 6h3v1a3 3 0 0 1-3 3M7 6H4v1a3 3 0 0 0 3 3" />
        </svg>
        <span>Leaderboard</span>
      </button>
      <button type="button" className={styles.barMain} onClick={() => (session ? openShirt(session.reg) : openShirt('', true))}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M8 3 4 6l2 4 2-1v12h8V9l2 1 2-4-4-3c-1 1.5-2.3 2-4 2s-3-.5-4-2Z" />
        </svg>
        <span>{session ? 'My shirt' : 'Sign shirts'}</span>
      </button>
    </motion.nav>
  );
}
