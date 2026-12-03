'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/shirt/api';
import { useIntro } from '@/lib/intro';
import { useShirts } from './shirts/ShirtsHub';
import styles from './FloatingNote.module.css';

type Note =
  | { kind: 'signed'; key: string; author: string; shirt: string; photo: string }
  | { kind: 'total'; key: string; n: number }
  | { kind: 'attendance'; key: string }
  | { kind: 'ticket'; key: string }
  | { kind: 'signoff'; key: string };

const EVERY_MS = 5200;
const first = (name: string) => name.split(' ')[0];

/**
 * One small card floating at the top of the wall while it is at rest. It takes turns between
 * the latest shirt signings, the running total, and a few lines every student here knows.
 */
export function FloatingNote({ hidden }: { hidden: boolean }) {
  const intro = useIntro();
  const { people, session } = useShirts();
  const [live, setLive] = useState<{ total: number; recent: { author: string; shirt: string }[] } | null>(null);
  const [i, setI] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = () =>
      api
        .activity()
        .then((a) => alive && setLive(a))
        // no API yet (local dev, or before the database is set up): the student-life lines still show
        .catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const notes = useMemo<Note[]>(() => {
    const byReg = new Map(people.map((p) => [p.reg, p]));
    const list: Note[] = [{ kind: 'signoff', key: 'signoff' }];
    for (const r of live?.recent.slice(0, 4) ?? []) {
      const a = byReg.get(r.author);
      const s = byReg.get(r.shirt);
      if (a && s) list.push({ kind: 'signed', key: `${r.author}>${r.shirt}`, author: first(a.name), shirt: r.shirt === session?.reg ? 'your' : `${first(s.name)}'s`, photo: a.small });
    }
    if (live && live.total > 0) list.push({ kind: 'total', key: 'total', n: live.total });
    list.push({ kind: 'attendance', key: 'attendance' }, { kind: 'ticket', key: 'ticket' });
    return list;
  }, [live, people, session?.reg]);

  const show = !hidden && intro.done;
  useEffect(() => {
    if (!show) return;
    const t = setInterval(() => setI((n) => n + 1), EVERY_MS);
    return () => clearInterval(t);
  }, [show]);

  const note = notes[i % notes.length];

  return (
    <div className={styles.slot} aria-live="polite">
      <AnimatePresence mode="wait">
        {show && note && (
          <motion.div
            key={note.key}
            className={styles.note}
            initial={{ opacity: 0, y: -8, rotate: -2 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.45 }}
          >
            {note.kind === 'signed' && (
              <span className={styles.toast}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={note.photo} alt="" />
                <span>
                  <b>✓</b> {note.author} signed {note.shirt} shirt
                </span>
              </span>
            )}
            {note.kind === 'total' && (
              <span className={styles.pill}>
                {note.n} {note.n === 1 ? 'signature' : 'signatures'} so far ✍
              </span>
            )}
            {note.kind === 'attendance' && (
              <span className={styles.meter}>
                Attendance
                <i aria-hidden />
                <small>75% · eligible to sign off!</small>
              </span>
            )}
            {note.kind === 'ticket' && (
              <span className={styles.ticket}>
                <span>
                  HALL
                  <br />
                  TICKET
                </span>
                <span>
                  <b>CSE-D{session ? ` · ${session.reg}` : ''}</b>2023 → 2027
                </span>
              </span>
            )}
            {note.kind === 'signoff' && <span className={styles.pill}>( signing off ) 2027</span>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
