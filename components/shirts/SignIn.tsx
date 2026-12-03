'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ApiError, api, type Session } from '@/lib/shirt/api';
import type { Signature } from '@/lib/shirt/geometry';
import { useShirts } from './ShirtsHub';
import styles from './shirts.module.css';

const CODE_KEY = 'cse-d-class-code';

/** Draw once: strokes are turned into one path, scaled to a box 100 high. */
export function SignaturePad({ onSave, busy }: { onSave: (sig: Signature) => void; busy: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<[number, number][][]>([]);
  const current = useRef<[number, number][] | null>(null);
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
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokes.current) {
      ctx.beginPath();
      s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (s.length === 1) ctx.lineTo(s[0][0] + 0.1, s[0][1]);
      ctx.stroke();
    }
  };

  useEffect(() => {
    redraw();
    const onResize = () => redraw();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const at = (e: React.PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const toSignature = (): Signature | null => {
    const pts = strokes.current.flat();
    if (pts.length < 4) return null;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const bw = Math.max(...xs) - x0;
    const bh = Math.max(...ys) - y0;
    if (bw < 20) return null;
    const k = 88 / Math.max(bh, bw / 12, 1);
    const pad = 6;
    const d = strokes.current
      .map((s) => {
        let last: [number, number] | null = null;
        const out: string[] = [];
        for (const [x, y] of s) {
          const p: [number, number] = [pad + (x - x0) * k, pad + (y - y0) * k];
          if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.2) continue;
          out.push(`${p[0].toFixed(1)} ${p[1].toFixed(1)}`);
          last = p;
        }
        if (out.length === 1) out.push(out[0]);
        return `M${out.join('L')}`;
      })
      .join('');
    return { d, w: Math.min(1200, Math.round(bw * k + pad * 2)) };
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
          onClick={() => {
            strokes.current = [];
            setEmpty(true);
            redraw();
          }}
        >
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
