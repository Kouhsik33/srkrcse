'use client';

import { motion } from 'motion/react';
import { useId, useState } from 'react';
import type { Photo } from '@/lib/types';
import { EASE_OUT } from '@/lib/motion';
import { beatAt, useIntro } from '@/lib/intro';
import styles from './FindClassmate.module.css';

interface Props {
  photos: Photo[];
  hidden: boolean;
  /** Returns false when that classmate can't be shown. */
  onFind: (reg: string) => boolean;
}

/** "Find a classmate": type a name or registration number and the wall glides to their card. */
export function FindClassmate({ photos, hidden, onFind }: Props) {
  const id = useId();
  const intro = useIntro();
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim().toLowerCase();
    setMessage('');
    if (!q) return;
    const reg = q.split('·').pop()!.trim();
    const name = q.split('·')[0].trim();
    const match =
      photos.find((p) => p.reg?.toLowerCase() === reg) ??
      photos.find((p) => p.name?.toLowerCase() === name) ??
      photos.find((p) => p.name?.toLowerCase().startsWith(q)) ??
      photos.find((p) => p.name?.toLowerCase().includes(q));
    if (!match?.reg || !onFind(match.reg)) setMessage('No classmate matches that name.');
  };

  return (
    <motion.form
      role="search"
      className={styles.find}
      autoComplete="off"
      onSubmit={submit}
      onPointerDown={(e) => e.stopPropagation()}
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: hidden ? 0 : 1, y: hidden ? -10 : 0 }}
      transition={{ delay: hidden ? 0 : beatAt('tray', intro), duration: 0.6, ease: EASE_OUT }}
      style={{ pointerEvents: hidden ? 'none' : undefined }}
      inert={hidden}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <label className="sr-only" htmlFor={`${id}-q`}>
        Find a classmate
      </label>
      <input
        id={`${id}-q`}
        list={`${id}-names`}
        value={query}
        placeholder="Find a classmate"
        onChange={(e) => setQuery(e.target.value)}
      />
      <datalist id={`${id}-names`}>
        {photos.filter((p) => p.name).map((p) => (
          <option key={p.id} value={`${p.name} · ${p.reg}`} />
        ))}
      </datalist>
      <button type="submit">Find</button>
      {message && (
        <span className={styles.msg} role="status">
          {message}
        </span>
      )}
    </motion.form>
  );
}
