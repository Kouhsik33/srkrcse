'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ApiError, api, type ShirtData, type ShirtEntry, type Status } from '@/lib/shirt/api';
import { SHIRT_FONTS, fontReady } from '@/lib/shirt/fonts';
import {
  ENTRY_MIN_SCALE,
  FONTS,
  INKS,
  MAX_CHARS,
  MAX_TILT,
  PRINT,
  PROTECTED,
  entrySize,
  findFreeSpot,
  placementProblem,
  type FontKey,
  type Placement,
  type Side,
} from '@/lib/shirt/geometry';
import { layoutText } from '@/lib/shirt/text';
import { EntryGlyph, PRINT_AT, PrintBase, SHIRT_OUTLINE, SHIRT_VIEW, toDrawn, type DrawnEntry } from './ShirtArt';
import { SignIn } from './SignIn';
import { useShirts } from './ShirtsHub';
import styles from './shirts.module.css';

interface View {
  x: number;
  y: number;
  w: number;
}
const FULL: View = { x: 0, y: 0, w: SHIRT_VIEW.w };
const ASPECT = SHIRT_VIEW.h / SHIRT_VIEW.w;
const MIN_W = 110;
const ZOOMED_W = 190;

interface Draft extends Placement {
  text: string;
  font: FontKey;
  ink: string;
}

const PROBLEM_TEXT = {
  outside: 'Part of it is off the print area. Move it inward.',
  protected: { front: 'It covers the class photos. Move it below them.', back: 'It covers the name and register number.' },
  overlap: 'It overlaps another message. Move it to a free spot.',
} as const;

const first = (name: string) => name.split(' ')[0];

export default function ShirtStudio({ reg, startSigning }: { reg: string; startSigning: boolean }) {
  const hub = useShirts();
  const { people, session, setSession, openShirt, close } = hub;
  const idPrefix = useId().replace(/:/g, '');
  const owner = people.find((p) => p.reg === reg) ?? null;

  const [status, setStatus] = useState<Status | null>(null);
  const [apiDown, setApiDown] = useState(false);
  const [data, setData] = useState<ShirtData | null>(null);
  const [side, setSide] = useState<Side>('front');
  const [view, setView] = useState<View>(FULL);
  const [mode, setMode] = useState<'view' | 'signin' | 'edit' | 'resign'>(startSigning || !reg ? 'signin' : 'view');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [note, setNote] = useState<{ text: string; tone: 'ok' | 'bad' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [fontsTick, setFontsTick] = useState(0);
  const svg = useRef<SVGSVGElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  // ---------- loading ----------
  const load = useCallback(async () => {
    if (!reg) return;
    try {
      setData(await api.shirt(reg, session?.token));
      setApiDown(false);
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'no_api' || err.code === 'no_database' || err.status === 404)) setApiDown(true);
      else setNote({ text: err instanceof ApiError ? err.message : 'Could not load this shirt.', tone: 'bad' });
    }
  }, [reg, session?.token]);

  useEffect(() => {
    load();
    api
      .status()
      .then(setStatus)
      .catch(() => setApiDown(true));
  }, [load]);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // only this panel closes, not the opened card underneath
      e.stopImmediatePropagation();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      prev?.focus?.({ preventScroll: true });
    };
  }, [close]);

  // fonts load lazily; re-measure messages once they arrive
  useEffect(() => {
    Promise.all(FONTS.map((f) => fontReady(f, 'Aa అ'))).then(() => setFontsTick((t) => t + 1));
  }, []);

  const mine = data?.entries.find((e) => e.author && e.author === session?.reg) ?? null;
  const others = useMemo(() => (data?.entries ?? []).filter((e) => e !== mine), [data, mine]);
  const isOwner = !!session && session.reg === reg;
  const visibleCount = (data?.entries ?? []).filter((e) => !e.hidden).length;
  const locked = !!(data?.locked ?? status?.locked);

  // ---------- the entry being written ----------
  const layout = useMemo(() => (draft ? layoutText(draft.text, draft.font, draft.scale) : null), [draft, fontsTick]);
  const problem = draft ? placementProblem(draft, others) : null;

  const zoomTo = (p: Placement) => {
    const { w, h } = entrySize(p.scale);
    const cx = PRINT_AT.x + p.x + w / 2;
    const cy = PRINT_AT.y + p.y + h / 2;
    setView(clampView({ x: cx - ZOOMED_W / 2, y: cy - (ZOOMED_W * ASPECT) / 2, w: ZOOMED_W }));
  };

  const startEditing = () => {
    setPicked(null);
    setNote(null);
    setConfirmDelete(false);
    let d: Draft;
    if (mine && mine.font && mine.ink) {
      d = { side: mine.side, x: mine.x, y: mine.y, scale: mine.scale, rot: mine.rot, text: mine.text ?? '', font: mine.font, ink: mine.ink };
    } else {
      const start: Placement = { side: 'back', x: (PRINT.w - 48) / 2, y: 150, scale: 1, rot: -4 };
      const spot = findFreeSpot(start, others) ?? start;
      d = { ...spot, text: '', font: 'caveat', ink: INKS[0] };
    }
    setDraft(d);
    setSide(d.side);
    zoomTo(d);
    setMode('edit');
  };

  // opened with "Sign this shirt": go straight to writing once signed in
  const wantsEdit = useRef(startSigning && !!reg);
  useEffect(() => {
    if (wantsEdit.current && mode === 'view' && data && session?.signature && !isOwner && !locked) {
      wantsEdit.current = false;
      startEditing();
    }
  });

  const onSignedIn = (s: { reg: string }) => {
    if (!reg) {
      openShirt(s.reg);
      return;
    }
    // redrawing in the middle of writing goes back to the message
    if (draft) {
      setMode('edit');
      setNote(null);
      return;
    }
    setMode('view');
    if (s.reg !== reg) wantsEdit.current = true;
  };

  const updateDraft = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const moveToFree = (near?: Placement) => {
    if (!draft) return;
    const spot = findFreeSpot(draft, others, near ?? draft);
    if (!spot) {
      setNote({ text: 'No free spot fits at this size. Make it smaller.', tone: 'bad' });
      return;
    }
    updateDraft(spot);
    setSide(spot.side);
    zoomTo(spot);
    setNote({ text: spot.side !== draft.side ? `That side is full, so it moved to the ${spot.side}.` : 'Moved to the nearest free spot.', tone: 'ok' });
  };

  const save = async () => {
    if (!draft || !layout || problem || !session) return;
    setBusy(true);
    setNote(null);
    try {
      await api.saveEntry(session.token, reg, { side: draft.side, x: draft.x, y: draft.y, scale: draft.scale, rot: draft.rot, font: draft.font, ink: draft.ink, ...layout });
      await load();
      setDraft(null);
      setMode('view');
      setView(FULL);
      setNote({ text: mine ? 'Your message is updated.' : `Signed! Your message is on ${first(owner?.name ?? '')}'s shirt.`, tone: 'ok' });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'taken') {
        await load();
        setNote({ text: 'Someone just signed in that spot. Pick another place, or use Find a free spot.', tone: 'bad' });
      } else if (err instanceof ApiError && err.code === 'signed_out') {
        setSession(null);
        setMode('signin');
      } else if (err instanceof ApiError && err.code === 'no_signature') {
        setSession({ ...session, signature: null });
        setMode('resign');
        setNote({ text: 'Your signature was removed. Draw it again to save your message.', tone: 'bad' });
      } else setNote({ text: err instanceof ApiError ? err.message : 'Could not save. Try again.', tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!session) return;
    setBusy(true);
    try {
      await api.deleteEntry(session.token, reg);
      await load();
      setDraft(null);
      setMode('view');
      setView(FULL);
      setNote({ text: 'Your message is deleted.', tone: 'ok' });
    } catch (err) {
      setNote({ text: err instanceof ApiError ? err.message : 'Could not delete. Try again.', tone: 'bad' });
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  const toggleHidden = async (e: ShirtEntry) => {
    if (!session) return;
    setBusy(true);
    try {
      await api.hide(session.token, reg, e.id, !e.hidden);
      await load();
      setNote({ text: e.hidden ? 'The message is visible again.' : 'Hidden. Only you can see it now, and it no longer counts on the leaderboards.', tone: 'ok' });
    } catch (err) {
      setNote({ text: err instanceof ApiError ? err.message : 'Could not change it. Try again.', tone: 'bad' });
    } finally {
      setBusy(false);
    }
  };

  // ---------- zoom and pan ----------
  const clampView = (v: View): View => {
    const w = Math.min(SHIRT_VIEW.w, Math.max(MIN_W, v.w));
    const h = w * ASPECT;
    return { w, x: Math.min(SHIRT_VIEW.w - w * 0.5, Math.max(-w * 0.5, v.x)), y: Math.min(SHIRT_VIEW.h - h * 0.5, Math.max(-h * 0.5, v.y)) };
  };
  const zoomBy = (k: number, at?: { x: number; y: number }) =>
    setView((v) => {
      const cx = at?.x ?? v.x + v.w / 2;
      const cy = at?.y ?? v.y + (v.w * ASPECT) / 2;
      const w = Math.min(SHIRT_VIEW.w, Math.max(MIN_W, v.w * k));
      return clampView({ w, x: cx - ((cx - v.x) * w) / v.w, y: cy - ((cy - v.y) * w) / v.w });
    });

  const toSvg = (clientX: number, clientY: number) => {
    const el = svg.current!;
    const p = el.createSVGPoint();
    p.x = clientX;
    p.y = clientY;
    return p.matrixTransform(el.getScreenCTM()!.inverse());
  };

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toSvg(e.clientX, e.clientY);
      zoomBy(Math.exp(e.deltaY * 0.0015), p);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    kind: 'pan' | 'drag' | 'pinch';
    moved: boolean;
    start: { x: number; y: number };
    /** What was under the finger when it went down (later events all go to the shirt, which holds the pointer). */
    target?: Element;
    grab?: { dx: number; dy: number };
    dist?: number;
  } | null>(null);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { kind: 'pinch', moved: true, start: { x: e.clientX, y: e.clientY }, dist: Math.hypot(a.x - b.x, a.y - b.y) };
      return;
    }
    const target = e.target as Element;
    if (mode === 'edit' && draft && target.closest('[data-draft]')) {
      const p = toSvg(e.clientX, e.clientY);
      gesture.current = { kind: 'drag', moved: false, start: { x: e.clientX, y: e.clientY }, grab: { dx: p.x - PRINT_AT.x - draft.x, dy: p.y - PRINT_AT.y - draft.y } };
    } else gesture.current = { kind: 'pan', moved: false, start: { x: e.clientX, y: e.clientY }, target };
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (Math.hypot(e.clientX - g.start.x, e.clientY - g.start.y) > 5) g.moved = true;
    if (g.kind === 'pinch' && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
      if (g.dist) zoomBy(g.dist / dist, mid);
      g.dist = dist;
    } else if (g.kind === 'drag' && draft && g.grab) {
      const p = toSvg(e.clientX, e.clientY);
      updateDraft({ x: p.x - PRINT_AT.x - g.grab.dx, y: p.y - PRINT_AT.y - g.grab.dy });
    } else if (g.kind === 'pan' && g.moved && view.w < SHIRT_VIEW.w) {
      const scale = view.w / svg.current!.getBoundingClientRect().width;
      setView((v) => clampView({ ...v, x: v.x - (e.clientX - prev.x) * scale, y: v.y - (e.clientY - prev.y) * scale }));
    }
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (pointers.current.size > 0) return;
    gesture.current = null;
    if (!g || g.moved || g.kind !== 'pan') return;
    const p = toSvg(e.clientX, e.clientY);
    const px = p.x - PRINT_AT.x;
    const py = p.y - PRINT_AT.y;
    if (mode === 'edit' && draft) {
      // tap a spot: the message moves there, and the shirt zooms in if it was zoomed out
      if (px < 0 || py < 0 || px > PRINT.w || py > PRINT.h) return;
      const { w, h } = entrySize(draft.scale);
      const next = { ...draft, side, x: px - w / 2, y: py - h / 2 };
      updateDraft(next);
      if (view.w > ZOOMED_W * 1.4) zoomTo(next);
      return;
    }
    const hit = g.target?.closest('[data-entry]');
    setPicked(hit ? Number(hit.getAttribute('data-entry')) : null);
  };

  // ---------- drawing ----------
  const drawn = useMemo(() => {
    const list: { e: ShirtEntry; d: DrawnEntry }[] = [];
    for (const e of data?.entries ?? []) {
      if (e.side !== side) continue;
      if (mode === 'edit' && e === mine) continue;
      const d = toDrawn(e);
      if (d) list.push({ e, d });
    }
    return list;
  }, [data, side, mode, mine]);

  const draftDrawn: DrawnEntry | null =
    draft && draft.side === side
      ? { key: 'draft', side: draft.side, x: draft.x, y: draft.y, scale: draft.scale, rot: draft.rot, font: draft.font, ink: draft.ink, lines: layout?.lines ?? [], size: layout?.size ?? 3, sig: session?.signature ?? null }
      : null;

  const pickedEntry = picked !== null ? data?.entries.find((e) => e.id === picked) ?? null : null;

  if (!reg || !owner) {
    return (
      <Shell title="Sign shirts" onClose={close} closeRef={closeBtn}>
        <SignIn needsCode={status?.needsCode ?? true} onDone={onSignedIn} />
      </Shell>
    );
  }

  const prot = PROTECTED[side];
  const editing = mode === 'edit' && draft;
  const textProblem = draft && !layout ? 'Too long to print clearly at this size. Make it bigger, or shorten the message.' : null;
  const problemText = problem ? (problem === 'protected' ? PROBLEM_TEXT.protected[side] : PROBLEM_TEXT[problem]) : null;

  return (
    <Shell
      title={`${owner.name}'s shirt`}
      sub={`${owner.reg} · ${visibleCount} of ${people.length - 1} classmates signed`}
      onClose={close}
      closeRef={closeBtn}
      tools={
        <>
          <div className={styles.seg} role="group" aria-label="Side of the shirt">
            {(['front', 'back'] as Side[]).map((s) => (
              <button key={s} type="button" aria-pressed={side === s} onClick={() => setSide(s)}>
                {s === 'front' ? 'Front' : 'Back'}
              </button>
            ))}
          </div>
          <div className={styles.seg} role="group" aria-label="Zoom">
            <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1.4)}>
              −
            </button>
            <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1 / 1.4)}>
              +
            </button>
            <button type="button" aria-label="Show the whole shirt" onClick={() => setView(FULL)}>
              Fit
            </button>
          </div>
        </>
      }
    >
      <div className={styles.studio}>
        <div className={styles.canvas}>
          <svg
            ref={svg}
            viewBox={`${view.x} ${view.y} ${view.w} ${view.w * ASPECT}`}
            className={styles.svg}
            data-mode={mode}
            role="img"
            aria-label={`${side === 'front' ? 'Front' : 'Back'} of ${owner.name}'s shirt with ${drawn.length} messages`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <path d={SHIRT_OUTLINE} fill="#f6f4ef" stroke="#d9d5ca" strokeWidth={2} />
            <path d="M200 26 Q250 74 300 26" fill="none" stroke="#1580a8" strokeWidth={8} />
            <g transform={`translate(${PRINT_AT.x} ${PRINT_AT.y})`}>
              {editing && (
                <>
                  <rect width={PRINT.w} height={PRINT.h} fill="rgba(21,128,168,0.06)" stroke="#1580a8" strokeWidth={0.6} strokeDasharray="3 2" />
                  <rect x={prot.x} y={prot.y} width={prot.w} height={prot.h} fill="rgba(140,47,57,0.06)" stroke="#8c2f39" strokeWidth={0.6} strokeDasharray="3 2" />
                </>
              )}
              <PrintBase side={side} owner={owner} people={people} idPrefix={`${idPrefix}-${side}`} />
              {drawn.map(({ e, d }) =>
                e.hidden && !isOwner ? null : (
                  <g key={d.key} data-entry={e.id} style={{ cursor: 'pointer' }}>
                    <EntryGlyph e={d} outline={picked === e.id ? 'picked' : e.hidden ? 'hidden' : undefined} />
                  </g>
                ),
              )}
              {editing && draftDrawn && (
                <g data-draft="" style={{ cursor: 'grab' }}>
                  <EntryGlyph e={draftDrawn} outline={problem || textProblem ? 'bad' : 'ok'} />
                </g>
              )}
            </g>
          </svg>
          {editing && draft.side !== side && (
            <p className={styles.float}>
              Your message is on the {draft.side}.{' '}
              <button type="button" onClick={() => setSide(draft.side)}>
                Show it
              </button>
            </p>
          )}
        </div>

        <aside className={styles.panel}>
          {mode === 'signin' || mode === 'resign' ? (
            <>
              <SignIn needsCode={status?.needsCode ?? true} redrawOnly={mode === 'resign'} onDone={onSignedIn} />
              <button type="button" className={styles.ghost} onClick={() => setMode('view')}>
                Cancel
              </button>
            </>
          ) : editing ? (
            <EditPanel
              draft={draft}
              ownerName={first(owner.name)}
              onChange={updateDraft}
              onSide={(s) => {
                setSide(s);
                const spot = findFreeSpot({ ...draft, side: s, x: PRINT.w / 2 - 24, y: s === 'front' ? 250 : 150 }, others);
                if (spot && spot.side === s) {
                  updateDraft(spot);
                  zoomTo(spot);
                } else setNote({ text: `The ${s} is full at this size. Make it smaller first.`, tone: 'bad' });
              }}
              problem={textProblem ?? problemText}
              busy={busy}
              existing={!!mine}
              confirmDelete={confirmDelete}
              onSave={save}
              onFree={() => moveToFree({ ...draft, x: PRINT.w / 2 - 24, y: draft.side === 'front' ? 250 : 150 })}
              onCancel={() => {
                setDraft(null);
                setMode('view');
                setView(FULL);
                setNote(null);
              }}
              onDelete={() => (confirmDelete ? remove() : setConfirmDelete(true))}
            />
          ) : (
            <ViewPanel
              ownerName={first(owner.name)}
              apiDown={apiDown}
              locked={locked}
              lockAt={data?.lockAt ?? status?.lockAt ?? null}
              signedInAs={session ? people.find((p) => p.reg === session.reg)?.name ?? session.reg : null}
              isOwner={isOwner}
              hasMine={!!mine}
              onSign={() => {
                if (!session) {
                  wantsEdit.current = true;
                  setMode('signin');
                } else if (!session.signature) setMode('resign');
                else startEditing();
              }}
              onRedraw={() => setMode('resign')}
              onSignOut={() => {
                if (session) api.logout(session.token).catch(() => {});
                setSession(null);
              }}
              onMine={() => session && openShirt(session.reg)}
              picked={pickedEntry}
              onHide={toggleHidden}
              onOpen={(r) => openShirt(r)}
              busy={busy}
            />
          )}
          {note && (
            <p className={note.tone === 'bad' ? styles.err : styles.ok} role="status">
              {note.text}
            </p>
          )}
        </aside>
      </div>
    </Shell>
  );
}

function Shell({
  title,
  sub,
  tools,
  onClose,
  closeRef,
  children,
}: {
  title: string;
  sub?: string;
  tools?: React.ReactNode;
  onClose: () => void;
  closeRef: React.RefObject<HTMLButtonElement | null>;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label={title}>
      <header className={styles.head}>
        <div className={styles.titles}>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        <div className={styles.tools}>{tools}</div>
        <button ref={closeRef} type="button" className={styles.close} onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      {children}
    </div>
  );
}

function ViewPanel(p: {
  ownerName: string;
  apiDown: boolean;
  locked: boolean;
  lockAt: string | null;
  signedInAs: string | null;
  isOwner: boolean;
  hasMine: boolean;
  onSign: () => void;
  onRedraw: () => void;
  onSignOut: () => void;
  onMine: () => void;
  picked: ShirtEntry | null;
  onHide: (e: ShirtEntry) => void;
  onOpen: (reg: string) => void;
  busy: boolean;
}) {
  return (
    <div className={styles.form}>
      {p.picked && (
        <div className={styles.picked}>
          {p.picked.author ? (
            <>
              <p>
                <b>{p.picked.name}</b> · {p.picked.author}
                {p.picked.hidden ? ' · hidden' : ''}
              </p>
              <div className={styles.row}>
                <button type="button" className={styles.ghost} onClick={() => p.onOpen(p.picked!.author!)}>
                  Open {first(p.picked.name ?? '')}&apos;s shirt
                </button>
                {p.isOwner && (
                  <button type="button" className={styles.ghost} disabled={p.busy} onClick={() => p.onHide(p.picked!)}>
                    {p.picked.hidden ? 'Show it again' : 'Hide this message'}
                  </button>
                )}
              </div>
            </>
          ) : (
            <p>A message the owner has hidden.</p>
          )}
        </div>
      )}

      {p.apiDown ? (
        <p>Signing opens soon. You can already look around the shirts.</p>
      ) : p.locked ? (
        <p>Signing has closed{p.lockAt ? ` on ${new Date(p.lockAt).toLocaleDateString()}` : ''}. These shirts are final.</p>
      ) : p.isOwner ? (
        <p>This is your shirt. Tap a message to see who wrote it, or to hide it.</p>
      ) : (
        <>
          <p>Write a message for {p.ownerName}. Your signature goes under it.</p>
          <button type="button" className={styles.primary} onClick={p.onSign}>
            {p.hasMine ? 'Edit my message' : `Sign ${p.ownerName}'s shirt`}
          </button>
        </>
      )}

      {p.signedInAs && (
        <p className={styles.small}>
          Signed in as {p.signedInAs}.{' '}
          {!p.isOwner && (
            <button type="button" className={styles.link} onClick={p.onMine}>
              My shirt
            </button>
          )}{' '}
          {!p.locked && !p.apiDown && (
            <button type="button" className={styles.link} onClick={p.onRedraw}>
              Redraw signature
            </button>
          )}{' '}
          <button type="button" className={styles.link} onClick={p.onSignOut}>
            Sign out
          </button>
        </p>
      )}
      <p className={styles.small}>Drag to move around, pinch or use + and − to zoom.</p>
    </div>
  );
}

function EditPanel(p: {
  draft: Draft;
  ownerName: string;
  onChange: (patch: Partial<Draft>) => void;
  onSide: (s: Side) => void;
  problem: string | null;
  busy: boolean;
  existing: boolean;
  confirmDelete: boolean;
  onSave: () => void;
  onFree: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const id = useId();
  const d = p.draft;
  return (
    <div className={styles.form}>
      <h2>Your message for {p.ownerName}</h2>
      <p className={styles.small}>Tap the shirt to place it, or drag it. It turns red where it can&apos;t go.</p>
      <label htmlFor={`${id}-t`}>
        Message <span className={styles.count}>{d.text.length}/{MAX_CHARS}</span>
      </label>
      <textarea
        id={`${id}-t`}
        maxLength={MAX_CHARS}
        rows={2}
        value={d.text}
        placeholder="Write something you'll both remember"
        style={{ fontFamily: SHIRT_FONTS[d.font].family, color: d.ink }}
        onChange={(e) => p.onChange({ text: e.target.value.slice(0, MAX_CHARS) })}
      />
      <span className={styles.label}>Font</span>
      <div className={styles.fonts} role="radiogroup" aria-label="Font">
        {FONTS.map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={d.font === f}
            title={SHIRT_FONTS[f].label}
            style={{ fontFamily: SHIRT_FONTS[f].family }}
            onClick={() => p.onChange({ font: f })}
          >
            {SHIRT_FONTS[f].sample}
            <small>{SHIRT_FONTS[f].label}</small>
          </button>
        ))}
      </div>
      <span className={styles.label}>Ink</span>
      <div className={styles.inks} role="radiogroup" aria-label="Ink colour">
        {INKS.map((c, i) => (
          <button key={c} type="button" role="radio" aria-checked={d.ink === c} aria-label={`Ink ${i + 1}`} style={{ background: c }} onClick={() => p.onChange({ ink: c })} />
        ))}
      </div>
      <div className={styles.sliders}>
        <label>
          Size
          <input type="range" min={ENTRY_MIN_SCALE * 100} max={100} value={Math.round(d.scale * 100)} onChange={(e) => p.onChange({ scale: Number(e.target.value) / 100 })} />
        </label>
        <label>
          Tilt
          <input type="range" min={-MAX_TILT} max={MAX_TILT} value={d.rot} onChange={(e) => p.onChange({ rot: Number(e.target.value) })} />
        </label>
      </div>
      <div className={styles.seg} role="group" aria-label="Write on">
        {(['front', 'back'] as Side[]).map((s) => (
          <button key={s} type="button" aria-pressed={d.side === s} onClick={() => d.side !== s && p.onSide(s)}>
            {s === 'front' ? 'On the front' : 'On the back'}
          </button>
        ))}
      </div>
      {p.problem ? <p className={styles.err}>{p.problem}</p> : <p className={styles.ok}>Fits here. Ready to save.</p>}
      <div className={styles.row}>
        <button type="button" className={styles.primary} disabled={!!p.problem || p.busy} onClick={p.onSave}>
          {p.busy ? 'Saving…' : p.existing ? 'Save changes' : 'Save to the shirt'}
        </button>
        <button type="button" className={styles.ghost} onClick={p.onFree}>
          Find a free spot
        </button>
      </div>
      <div className={styles.row}>
        <button type="button" className={styles.ghost} onClick={p.onCancel}>
          Cancel
        </button>
        {p.existing && (
          <button type="button" className={p.confirmDelete ? styles.danger : styles.ghost} disabled={p.busy} onClick={p.onDelete}>
            {p.confirmDelete ? 'Yes, delete it' : 'Delete my message'}
          </button>
        )}
      </div>
    </div>
  );
}
