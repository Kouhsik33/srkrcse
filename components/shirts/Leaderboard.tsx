'use client';

import { useEffect, useRef, useState } from 'react';
import { ApiError, api, type BoardRow } from '@/lib/shirt/api';
import { useShirts } from './ShirtsHub';
import styles from './shirts.module.css';

type Board = 'received' | 'given';

/** Two boards: signatures received on your shirt, and signatures you have given. */
export default function Leaderboard() {
  const { people, session, openShirt, close } = useShirts();
  const [board, setBoard] = useState<Board>('received');
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  const [error, setError] = useState('');
  const closeBtn = useRef<HTMLButtonElement>(null);
  const total = people.length - 1;

  useEffect(() => {
    api
      .leaderboard()
      .then((r) => setRows(r.rows))
      .catch((e) => setError(e instanceof ApiError && e.code !== 'offline' ? 'The leaderboards open when signing starts.' : 'Could not load the leaderboards.'));
  }, []);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      prev?.focus?.({ preventScroll: true });
    };
  }, [close]);

  const byReg = new Map((rows ?? []).map((r) => [r.reg, r]));
  const ranked = people
    .map((p) => {
      const r = byReg.get(p.reg);
      return { p, n: r ? r[board] : 0, at: r ? (board === 'received' ? r.receivedAt : r.givenAt) : 0 };
    })
    // more first; on a tie, whoever got there first; nobody yet: by name
    .sort((a, b) => b.n - a.n || (a.n ? a.at - b.at : 0) || a.p.name.localeCompare(b.p.name));

  let rank = 0;
  let prevN = -1;

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Leaderboards">
      <header className={styles.head}>
        <div className={styles.titles}>
          <h2>Leaderboards</h2>
          <p>Out of {total} classmates. Tap anyone to open their shirt.</p>
        </div>
        <div className={styles.tools}>
          <div className={styles.seg} role="tablist" aria-label="Leaderboard">
            <button type="button" role="tab" aria-selected={board === 'received'} aria-pressed={board === 'received'} onClick={() => setBoard('received')}>
              Received
            </button>
            <button type="button" role="tab" aria-selected={board === 'given'} aria-pressed={board === 'given'} onClick={() => setBoard('given')}>
              Given
            </button>
          </div>
        </div>
        <button ref={closeBtn} type="button" className={styles.close} onClick={close} aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      <div className={styles.board}>
        <p className={styles.boardIntro}>
          {board === 'received' ? 'Most signatures on their shirt.' : 'Signed the most classmates’ shirts.'} Messages the owner hid don&apos;t count.
        </p>
        {error && <p className={styles.err}>{error}</p>}
        {!rows && !error && <p className={styles.small}>Loading…</p>}
        <ol className={styles.ranks}>
          {ranked.map(({ p, n }) => {
            if (n !== prevN) {
              rank += 1;
              prevN = n;
            }
            const full = n >= total;
            return (
              <li key={p.reg} data-me={session?.reg === p.reg || undefined} data-top={(n > 0 && rank <= 3) || undefined}>
                <button type="button" onClick={() => openShirt(p.reg)}>
                  <span className={styles.rank}>{n ? rank : '–'}</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.small} alt="" loading="lazy" decoding="async" />
                  <span className={styles.who}>
                    <b>
                      {p.name}
                      {session?.reg === p.reg ? ' (you)' : ''}
                    </b>
                    <small>{p.reg}</small>
                    <i className={styles.meter} aria-hidden>
                      <i style={{ width: `${(n / total) * 100}%` }} />
                    </i>
                  </span>
                  <span className={styles.num}>
                    {full && <em>{board === 'received' ? 'Signed by everyone' : 'Signed everyone'}</em>}
                    {n}/{total}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
