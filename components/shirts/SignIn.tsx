'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ApiError, api, type Session } from '@/lib/shirt/api';
import type { Signature } from '@/lib/shirt/geometry';
import { useShirts } from './ShirtsHub';
import styles from './shirts.module.css';

const CODE_KEY = 'cse-d-class-code';

type Pt = [number, number];

const f = (n: number) => n.toFixed(1);

/** Follows the pen a little behind it, so a shaky hand draws a steady line (like iPad's stabiliser). */
function stabilise(raw: Pt[]): Pt[] {
  if (raw.length < 3) return raw.slice();
  const out: Pt[] = [raw[0]];
  let [sx, sy] = raw[0];
  for (let i = 1; i < raw.length - 1; i++) {
    sx += (raw[i][0] - sx) * 0.3;
    sy += (raw[i][1] - sy) * 0.3;
    out.push([sx, sy]);
  }
  out.push(raw[raw.length - 1]);
  return out;
}

/** Drops points that don't change the shape of the line (Ramer-Douglas-Peucker). */
function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0];
  const [bx, by] = pts[pts.length - 1];
  const len = Math.hypot(bx - ax, by - ay) || 1e-9;
  let far = 0;
  let at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((by - ay) * pts[i][0] - (bx - ax) * pts[i][1] + bx * ay - by * ax) / len;
    if (d > far) {
      far = d;
      at = i;
    }
  }
  if (far <= tol) return [pts[0], pts[pts.length - 1]];
  return [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)];
}

/** A smooth curve through the points: each point is a control point between the midpoints either side. */
function curvePath(pts: Pt[], map: (p: Pt) => Pt): string {
  const p = pts.map(map);
  if (p.length === 1) return `M${f(p[0][0])} ${f(p[0][1])}L${f(p[0][0] + 0.1)} ${f(p[0][1])}`;
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i][0] + p[i + 1][0]) / 2;
    const my = (p[i][1] + p[i + 1][1]) / 2;
    d += `Q${f(p[i][0])} ${f(p[i][1])} ${f(mx)} ${f(my)}`;
  }
  const last = p[p.length - 1];
  return `${d}L${f(last[0])} ${f(last[1])}`;
}

/** Averages each point with its neighbours, which removes the small wobbles left by a shaky hand. */
function relax(pts: Pt[]): Pt[] {
  if (pts.length < 3) return pts;
  return pts.map((p, i) => {
    if (i === 0 || i === pts.length - 1) return p;
    const a = pts[i - 1];
    const b = pts[i + 1];
    return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4] as Pt;
  });
}

/** The stroke as it is drawn and as it is saved: the same tidying, so what you see is what is stored. */
const tidy = (raw: Pt[]) => simplify(relax(relax(stabilise(raw))), 0.8);

/** Draw once: the strokes are tidied into smooth curves, and saved as one path. */
export function SignaturePad({ onSave, busy }: { onSave: (sig: Signature) => void; busy: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Pt[][]>([]);
  const current = useRef<Pt[] | null>(null);
  const [empty, setEmpty] = useState(true);

  const redraw = () => {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    const r = c.getBoundingClientRect();
    const d = window.devicePixelRatio || 1;
    if (c.width !== Math.round(r.width * d)) {
      c.width = Math.round(r.width * d);
      c.height = Math.round(r.height * d);
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    ctx.strokeStyle = '#1f3a93';
    ctx.fillStyle = '#1f3a93';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const raw of strokes.current) {
      const pts = tidy(raw);
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0][0], pts[0][1], 1.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.stroke(new Path2D(curvePath(pts, (p) => p)));
    }
  };

  useEffect(() => {
    redraw();
    const onResize = () => redraw();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const at = (e: React.PointerEvent): Pt => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const toSignature = (): Signature | null => {
    const prepared = strokes.current.map(tidy).filter((s) => s.length > 0);
    const pts = prepared.flat();
    if (pts.length < 2) return null;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const bw = Math.max(...xs) - x0;
    const bh = Math.max(...ys) - y0;
    if (bw < 20) return null;
    const k = 88 / Math.max(bh, bw / 12, 1);
    const pad = 6;
    const d = prepared.map((s) => curvePath(s, ([x, y]) => [pad + (x - x0) * k, pad + (y - y0) * k])).join('');
    return { d, w: Math.min(1200, Math.round(bw * k + pad * 2)) };
  };

  const clearAll = () => {
    strokes.current = [];
    setEmpty(true);
    redraw();
  };

  return (
    <div className={styles.padWrap}>
      <div className={styles.pad}>
        <canvas
          ref={canvas}
          aria-label="Signature pad. Draw your signature with your finger or mouse."
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            current.current = [at(e)];
            strokes.current.push(current.current);
            setEmpty(false);
            redraw();
          }}
          onPointerMove={(e) => {
            if (!current.current) return;
            current.current.push(at(e));
            redraw();
          }}
          onPointerUp={() => (current.current = null)}
          onPointerCancel={() => (current.current = null)}
        />
        <i className={styles.padLine} aria-hidden />
        <span className={styles.padHint} aria-hidden>
          Sign above the line
        </span>
      </div>
      <p className={styles.small}>Sign at your normal speed. The lines are smoothed as you draw, and tidied when you save.</p>
      <div className={styles.row}>
        <button
          type="button"
          className={styles.primary}
          disabled={empty || busy}
          onClick={() => {
            const sig = toSignature();
            if (sig) onSave(sig);
          }}
        >
          {busy ? 'Saving…' : 'Save my signature'}
        </button>
        <button
          type="button"
          className={styles.ghost}
          disabled={empty}
          onClick={() => {
            strokes.current.pop();
            if (strokes.current.length === 0) setEmpty(true);
            redraw();
          }}
        >
          Undo
        </button>
        <button type="button" className={styles.ghost} onClick={clearAll}>
          Clear
        </button>
      </div>
    </div>
  );
}

/**
 * Sign in with your name and a 4-digit PIN; the first time, the PIN is set and you draw your
 * signature, which is then used on every shirt you sign.
 */
export function SignIn({ needsCode, onDone, redrawOnly }: { needsCode: boolean; onDone: (s: Session) => void; redrawOnly?: boolean }) {
  const { people, session, setSession } = useShirts();
  const id = useId();
  const [step, setStep] = useState<'who' | 'claim' | 'sign'>(redrawOnly ? 'sign' : 'who');
  const [reg, setReg] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState<Session | null>(redrawOnly ? session : null);

  useEffect(() => {
    try {
      setCode(window.localStorage.getItem(CODE_KEY) ?? '');
    } catch {
      // nothing remembered
    }
  }, []);

  const sorted = [...people].sort((a, b) => a.name.localeCompare(b.name));

  const finish = (s: Session) => {
    try {
      window.localStorage.setItem(CODE_KEY, code);
    } catch {
      // fine
    }
    if (!s.signature) {
      setDraft(s);
      setSession(s);
      setStep('sign');
      setMessage('');
      return;
    }
    setSession(s);
    onDone(s);
  };

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    if (!reg) return setMessage('Pick your name.');
    if (!/^\d{4}$/.test(pin)) return setMessage('Enter your 4-digit PIN.');
    setBusy(true);
    try {
      const r = await api.login(reg, pin, code);
      finish({ token: r.token, reg: r.reg, signature: r.signature });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'unclaimed') {
        setStep('claim');
        setPin2('');
      } else setMessage(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const claim = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    if (pin2 !== pin) return setMessage('The two PINs do not match. Type the same 4 digits again.');
    setBusy(true);
    try {
      const r = await api.claim(reg, pin, code);
      finish({ token: r.token, reg: r.reg, signature: r.signature });
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const saveSig = async (sig: Signature) => {
    if (!draft) return;
    setBusy(true);
    setMessage('');
    try {
      await api.saveSignature(draft.token, sig);
      const s = { ...draft, signature: sig };
      setSession(s);
      onDone(s);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'signed_out') setSession(null);
      setMessage(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const me = people.find((p) => p.reg === (draft?.reg ?? reg));

  return (
    <div className={styles.signin}>
      {step === 'who' && (
        <form onSubmit={login} className={styles.form} autoComplete="off">
          <h2>Sign in to sign shirts</h2>
          <p>Pick your name and enter your PIN. First time here? Choose any 4 digits and they become your PIN.</p>
          <label htmlFor={`${id}-who`}>Your name</label>
          <select id={`${id}-who`} value={reg} onChange={(e) => setReg(e.target.value)}>
            <option value="">Choose your name</option>
            {sorted.map((p) => (
              <option key={p.reg} value={p.reg}>
                {p.name} · {p.reg}
              </option>
            ))}
          </select>
          <label htmlFor={`${id}-pin`}>4-digit PIN</label>
          <input
            id={`${id}-pin`}
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            type="password"
            autoComplete="off"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
          {needsCode && (
            <>
              <label htmlFor={`${id}-code`}>Class code (from the class group)</label>
              <input id={`${id}-code`} value={code} autoComplete="off" onChange={(e) => setCode(e.target.value)} />
            </>
          )}
          {message && <p className={styles.err} role="alert">{message}</p>}
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? 'Checking…' : 'Continue'}
          </button>
        </form>
      )}

      {step === 'claim' && (
        <form onSubmit={claim} className={styles.form} autoComplete="off">
          <h2>Set your PIN, {me?.name}</h2>
          <p>This is your first time. Type the same 4 digits again to make them your PIN. You will need it on every device.</p>
          <label htmlFor={`${id}-pin2`}>Same 4 digits again</label>
          <input
            id={`${id}-pin2`}
            inputMode="numeric"
            maxLength={4}
            type="password"
            autoComplete="off"
            autoFocus
            value={pin2}
            onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))}
          />
          {message && <p className={styles.err} role="alert">{message}</p>}
          <div className={styles.row}>
            <button type="submit" className={styles.primary} disabled={busy}>
              {busy ? 'Saving…' : 'Set my PIN'}
            </button>
            <button type="button" className={styles.ghost} onClick={() => setStep('who')}>
              Back
            </button>
          </div>
        </form>
      )}

      {step === 'sign' && (
        <div className={styles.form}>
          <h2>{redrawOnly ? 'Draw your signature again' : 'Now draw your signature'}</h2>
          <p>
            You draw it once. It goes under every message you write, on every shirt you sign.
            {redrawOnly ? ' The new one replaces the old one everywhere.' : ''}
          </p>
          <SignaturePad onSave={saveSig} busy={busy} />
          {message && <p className={styles.err} role="alert">{message}</p>}
        </div>
      )}
    </div>
  );
}
