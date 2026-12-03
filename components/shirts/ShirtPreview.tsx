'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, type ShirtData, type ShirtEntry } from '@/lib/shirt/api';
import { SHIRT_FONTS } from '@/lib/shirt/fonts';
import type { Side } from '@/lib/shirt/geometry';
import { EntryGlyph, PRINT_AT, PrintBase, SHIRT_OUTLINE, SHIRT_VIEW, toDrawn, type ShirtPerson } from './ShirtArt';
import { Confirm } from './Confirm';
import styles from './admin.module.css';

interface Props {
  owner: ShirtPerson;
  people: ShirtPerson[];
  adminKey: string;
  /** Downloads the print file for one side. */
  onDownload: (side: Side) => Promise<void>;
  /** Something was erased, so the dashboard counts need reloading. */
  onChanged: () => void;
  onClose: () => void;
}

/** One classmate's shirt shown inside the dashboard, with tools to erase what is on it. */
export function ShirtPreview({ owner, people, adminKey, onDownload, onChanged, onClose }: Props) {
  const [side, setSide] = useState<Side>('front');
  const [data, setData] = useState<ShirtData | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const name = (reg: string | null) => people.find((p) => p.reg === reg)?.name ?? reg ?? '';

  const load = useCallback(async () => {
    try {
      setData(await api.admin.shirt(adminKey, owner.reg));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load this shirt.');
    }
  }, [adminKey, owner.reg]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const erase = async (action: 'entry-delete' | 'clear-shirt', body: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      await api.admin.post(adminKey, action, body);
      setPicked(null);
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  };

  const entries = data?.entries ?? [];
  const here = entries.filter((e) => e.side === side);
  const describe = (e: ShirtEntry) => e.text || 'signature only';

  return (
    <div className={styles.modal} role="dialog" aria-modal="true" aria-label={`${owner.name}'s shirt`} onClick={onClose}>
      <div className={styles.sheet} onClick={(e) => e.stopPropagation()}>
        <header className={styles.sheetHead}>
          <h2>
            {owner.name} · {owner.reg}
          </h2>
          <div className={styles.row} role="group" aria-label="Side">
            {(['front', 'back'] as Side[]).map((s) => (
              <button
                key={s}
                type="button"
                className={side === s ? styles.on : undefined}
                aria-pressed={side === s}
                onClick={() => {
                  setSide(s);
                  setPicked(null);
                }}
              >
                {s === 'front' ? 'Front' : 'Back'} ({entries.filter((e) => e.side === s).length})
              </button>
            ))}
            <button type="button" autoFocus onClick={onClose}>
              Close
            </button>
          </div>
        </header>

        <div className={styles.sheetBody}>
          <svg viewBox={`0 0 ${SHIRT_VIEW.w} ${SHIRT_VIEW.h}`} className={styles.shirt} role="img" aria-label={`${side} of the shirt`}>
            <path d={SHIRT_OUTLINE} fill="#f6f4ef" stroke="#d9d5ca" strokeWidth={2} />
            <path d="M200 26 Q250 74 300 26" fill="none" stroke="#1580a8" strokeWidth={8} />
            <g transform={`translate(${PRINT_AT.x} ${PRINT_AT.y})`}>
              <PrintBase side={side} owner={owner} people={people} idPrefix={`admin-${side}`} />
              {here.map((e) => {
                const d = toDrawn(e);
                return (
                  d && (
                    <g key={e.id} style={{ cursor: 'pointer' }} onClick={() => setPicked(e.id)}>
                      <EntryGlyph e={d} outline={picked === e.id ? 'picked' : e.hidden ? 'hidden' : undefined} />
                    </g>
                  )
                );
              })}
            </g>
          </svg>

          <aside className={styles.side}>
            {!data && !error && <p>Loading…</p>}
            {error && <p className={styles.err}>{error}</p>}
            {data && (
              <p>
                {here.length ? 'Click a message on the shirt or in this list to pick it.' : `Nothing written on the ${side} yet.`}
              </p>
            )}
            <ul className={styles.list}>
              {here.map((e) => (
                <li key={e.id} data-on={picked === e.id || undefined}>
                  <button type="button" className={styles.pickRow} onClick={() => setPicked(e.id)}>
                    <b>{name(e.author)}</b>
                    <span style={{ fontFamily: e.font ? SHIRT_FONTS[e.font].family : undefined }}>{describe(e)}</span>
                    {e.hidden && <em>hidden by owner, not printed</em>}
                  </button>
                  {picked === e.id && (
                    <button type="button" className={styles.danger} disabled={busy} onClick={() => erase('entry-delete', { id: e.id })}>
                      Erase this message
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <div className={styles.row}>
              {entries.length > 0 && (
                <Confirm label="Erase everything on this shirt" confirm="Yes, erase both sides" disabled={busy} onConfirm={() => erase('clear-shirt', { reg: owner.reg })} />
              )}
              <button
                type="button"
                disabled={busy || !data}
                onClick={async () => {
                  setBusy(true);
                  setError('');
                  try {
                    await onDownload(side);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Export failed.');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Download {side} print file
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
