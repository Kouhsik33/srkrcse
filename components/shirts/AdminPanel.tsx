'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { getPhotos } from '@/lib/photos';
import { ApiError, api, type ShirtEntry } from '@/lib/shirt/api';
import { FONTS, PRINT, PRINT_DPI, UNITS_PER_INCH, type Side } from '@/lib/shirt/geometry';
import { fontReady } from '@/lib/shirt/fonts';
import { buildHive } from '@/lib/shirt/honeycomb';
import { EntryGlyph, PrintBase, toDrawn, type ShirtPerson } from './ShirtArt';
import { toShirtPeople } from './ShirtsHub';
import { Confirm } from './Confirm';
import { ShirtPreview } from './ShirtPreview';
import styles from './admin.module.css';

const KEY = 'cse-d-admin-key';
/** Below this, a photo looks soft when printed. */
const MIN_DPI = 150;

type Overview = Awaited<ReturnType<typeof api.admin.overview>>;

async function toDataUrl(url: string) {
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

/** The page's own @font-face rules, with their files inlined, so a standalone SVG draws the same letters. */
async function fontFaces(used: string) {
  const out: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(rules)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const family = rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim();
      if (!used.includes(family)) continue;
      let css = rule.cssText;
      for (const m of css.match(/url\(([^)]+)\)/g) ?? []) {
        const url = m.slice(4, -1).replace(/["']/g, '');
        if (url.startsWith('data:')) continue;
        css = css.replace(m, `url(${await toDataUrl(new URL(url, sheet.href ?? location.href).href)})`);
      }
      out.push(css);
    }
  }
  return out.join('\n');
}

/** Draws one side of one shirt at print size (12 × 16 in at 300 dpi) and downloads it as a PNG. */
async function exportSide(owner: ShirtPerson, people: ShirtPerson[], side: Side, entries: ShirtEntry[]) {
  await Promise.all(FONTS.map((f) => fontReady(f, 'Aa అ')));
  const px = (PRINT.w / UNITS_PER_INCH) * PRINT_DPI;
  const py = (PRINT.h / UNITS_PER_INCH) * PRINT_DPI;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:0';
  document.body.appendChild(host);
  const root = createRoot(host);
  flushSync(() =>
    root.render(
      <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${PRINT.w} ${PRINT.h}`} width={px} height={py}>
        <PrintBase side={side} owner={owner} people={people} idPrefix="p" sharp />
        {entries
          .filter((e) => e.side === side && !e.hidden)
          .map((e) => toDrawn(e))
          .map((d) => d && <EntryGlyph key={d.key} e={d} />)}
      </svg>,
    ),
  );
  let svg = new XMLSerializer().serializeToString(host.firstElementChild!);
  root.unmount();
  host.remove();

  const sans = getComputedStyle(document.documentElement).getPropertyValue('--font-sans').trim() || 'Arial';
  svg = svg.replaceAll('var(--font-sans)', sans.replace(/"/g, "'"));
  for (const href of new Set([...svg.matchAll(/href="([^"]+)"/g)].map((m) => m[1]))) {
    if (href.startsWith('data:')) continue;
    svg = svg.replaceAll(`href="${href}"`, `href="${await toDataUrl(href)}"`);
  }
  const faces = await fontFaces(svg);
  svg = svg.replace(/^<svg([^>]*)>/, `<svg$1><style>${faces.replace(/</g, '')}</style>`);

  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  img.src = url;
  await img.decode();
  // fonts inside an SVG image can arrive a moment after it decodes
  await new Promise((r) => setTimeout(r, 400));
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = py;
  canvas.getContext('2d')!.drawImage(img, 0, 0, px, py);
  URL.revokeObjectURL(url);
  const png = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(png);
  a.download = `${owner.reg}-${owner.name.replace(/\W+/g, '-')}-${side}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Photos that would print soft: the shown part has too few pixels for its printed size. */
function printCheck(people: ShirtPerson[]) {
  const soft = new Map<string, string>();
  for (const owner of people) {
    const hive = buildHive(owner.reg, people);
    if (!hive) continue;
    const largest = (p: ShirtPerson) => Number(p.large.match(/-(\d+)\.webp$/)?.[1] ?? p.width);
    const dpi = (p: ShirtPerson, cropW: number, boxW: number) => (largest(p) * cropW) / (boxW / UNITS_PER_INCH);
    const m = dpi(owner, hive.middle.crop.w, hive.middle.box.w);
    if (m < MIN_DPI) soft.set(owner.reg, `middle of their own shirt (${Math.round(m)} dpi)`);
    for (const c of hive.ring) {
      const p = people.find((x) => x.reg === c.reg)!;
      const d = dpi(p, c.crop.w, c.box.w);
      if (d < MIN_DPI && !soft.has(p.reg)) soft.set(p.reg, `hexagon on other shirts (${Math.round(d)} dpi)`);
    }
  }
  return soft;
}

export function AdminPanel() {
  const people = useMemo(() => toShirtPeople(getPhotos().individual), []);
  const name = (reg: string) => people.find((p) => p.reg === reg)?.name ?? reg;
  const [key, setKey] = useState('');
  const [data, setData] = useState<Overview | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [lock, setLock] = useState('');
  const [filter, setFilter] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [pinFor, setPinFor] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [code, setCode] = useState('');
  const [signOut, setSignOut] = useState(false);
  const closePreview = useCallback(() => setPreview(null), []);
  const soft = useMemo(() => printCheck(people), [people]);

  const refresh = useCallback(async (k = key) => {
    try {
      const d = await api.admin.overview(k);
      setData(d);
      setMsg('');
      try {
        sessionStorage.setItem(KEY, k);
      } catch {
        // fine
      }
    } catch (e) {
      setData(null);
      setMsg(e instanceof ApiError ? e.message : 'Could not reach the server.');
    }
  }, [key]);

  useEffect(() => {
    try {
      const k = sessionStorage.getItem(KEY);
      if (k) {
        setKey(k);
        refresh(k);
      }
    } catch {
      // fine
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const act = async (label: string, action: string, body: Record<string, unknown>) => {
    setBusy(label);
    try {
      await api.admin.post(key, action, body);
      await refresh();
      setMsg(`${label}: done.`);
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'That did not work.');
    } finally {
      setBusy('');
    }
  };

  const download = async (owner: ShirtPerson, side: Side) => {
    const shirt = await api.shirt(owner.reg);
    await exportSide(owner, people, side, shirt.entries);
  };

  if (!data)
    return (
      <main className={styles.page}>
        <form
          className={styles.login}
          onSubmit={(e) => {
            e.preventDefault();
            refresh();
          }}
        >
          <h1>Shirts admin</h1>
          <label htmlFor="admin-key">Admin key</label>
          <input id="admin-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
          <button type="submit">Open</button>
          {msg && <p className={styles.err}>{msg}</p>}
        </form>
      </main>
    );

  const accounts = new Map(data.accounts.map((a) => [a.reg, a]));
  const q = filter.trim().toLowerCase();
  const entries = data.entries.filter((e) => !q || `${name(e.shirt)} ${name(e.author)} ${e.text}`.toLowerCase().includes(q));

  return (
    <main className={styles.page}>
      <header className={styles.top}>
        <h1>Shirts admin</h1>
        <p>
          {data.accounts.filter((a) => a.claimed).length} of {people.length} signed in · {data.entries.length} messages ·{' '}
          {data.locked ? 'signing closed' : data.lockAt ? `closes ${new Date(data.lockAt).toLocaleString()}` : 'open, no closing date'}
        </p>
        {msg && <p className={styles.note}>{msg}</p>}
      </header>

      <section className={styles.card}>
        <h2>Closing date</h2>
        <p>After this moment nobody can write, edit or delete. Clear it to reopen.</p>
        <div className={styles.row}>
          <input type="datetime-local" value={lock} onChange={(e) => setLock(e.target.value)} aria-label="Closing date and time" />
          <button type="button" disabled={!lock || !!busy} onClick={() => act('Closing date set', 'lock', { lockAt: new Date(lock).toISOString() })}>
            Set
          </button>
          <button type="button" disabled={!!busy} onClick={() => act('Closing date cleared', 'lock', { lockAt: null })}>
            Clear
          </button>
          <button type="button" disabled={!!busy} onClick={() => act('Signing closed', 'lock', { lockAt: new Date().toISOString() })}>
            Close now
          </button>
        </div>
      </section>

      <section className={styles.card}>
        <h2>Class code</h2>
        <p>
          {data.classCode ? (
            <>
              Classmates need <b className={styles.codeNow}>{data.classCode}</b> to sign in. Capitals don&apos;t matter.
            </>
          ) : (
            'No class code is needed right now: anyone with the link can claim a name that has no PIN.'
          )}
        </p>
        <form
          className={styles.row}
          onSubmit={(e) => {
            e.preventDefault();
            act('Class code changed', 'class-code', { code, signOut }).then(() => setCode(''));
          }}
        >
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="New class code" aria-label="New class code" minLength={3} maxLength={40} autoComplete="off" />
          <button type="submit" disabled={code.trim().length < 3 || !!busy}>
            Save code
          </button>
          {data.classCode && <Confirm label="Stop asking for a code" confirm="Yes, no code" disabled={!!busy} onConfirm={() => act('Class code turned off', 'class-code', { code: '', signOut })} />}
          <label className={styles.check}>
            <input type="checkbox" checked={signOut} onChange={(e) => setSignOut(e.target.checked)} />
            Also sign everyone out
          </label>
        </form>
      </section>

      <section className={styles.card}>
        <h2>Messages</h2>
        <input className={styles.search} placeholder="Filter by name or text" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter messages" />
        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th>On the shirt of</th>
                <th>Written by</th>
                <th>Message</th>
                <th>Updated</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} data-hidden={e.hidden || undefined}>
                  <td>{name(e.shirt)}</td>
                  <td>{name(e.author)}</td>
                  <td>
                    {e.text || <i>signature only</i>}
                    {e.hidden ? <b className={styles.tag}>hidden by owner</b> : null}
                  </td>
                  <td>{new Date(e.updated_at).toLocaleString()}</td>
                  <td className={styles.row}>
                    <button type="button" onClick={() => setPreview(e.shirt)}>
                      View
                    </button>
                    <Confirm label="Erase" confirm="Yes, erase" disabled={!!busy} onConfirm={() => act('Message erased', 'entry-delete', { id: e.id })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.card}>
        <h2>Classmates</h2>
        <p>
          <b>Set PIN</b> gives them a PIN you choose; <b>Reset PIN</b> lets them choose a new one. Both sign them out and keep what they wrote.{' '}
          <b>Remove signature</b> makes them draw it again. <b>Erase their messages</b> clears everything they wrote on other shirts. <b>Pause</b> hides
          what they wrote and stops them signing. <b>Remove all</b> deletes their account and everything written under their name.
        </p>
        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Print check</th>
                <th>Shirt</th>
                <th>Account</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => {
                const a = accounts.get(p.reg);
                return (
                  <tr key={p.reg}>
                    <td>
                      {p.name} · {p.reg}
                    </td>
                    <td>{!a ? 'no PIN yet' : a.blocked ? 'paused' : a.claimed ? (a.signed ? 'PIN set, signature drawn' : 'PIN set, no signature') : 'PIN reset'}</td>
                    <td>{soft.has(p.reg) ? <span className={styles.warn}>Soft: {soft.get(p.reg)}. Ask for a sharper photo.</span> : 'Sharp'}</td>
                    <td>
                      <button type="button" onClick={() => setPreview(p.reg)}>
                        Preview
                      </button>
                    </td>
                    <td>
                      <div className={styles.row}>
                        {pinFor === p.reg ? (
                          <form
                            className={styles.row}
                            onSubmit={(e) => {
                              e.preventDefault();
                              act(`PIN set for ${p.name}`, 'set-pin', { reg: p.reg, pin }).then(() => setPinFor(null));
                            }}
                          >
                            <input
                              className={styles.pin}
                              inputMode="numeric"
                              maxLength={4}
                              autoFocus
                              autoComplete="off"
                              placeholder="4 digits"
                              aria-label={`New PIN for ${p.name}`}
                              value={pin}
                              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                            />
                            <button type="submit" disabled={pin.length !== 4 || !!busy}>
                              Save PIN
                            </button>
                            <button type="button" onClick={() => setPinFor(null)}>
                              Cancel
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            disabled={!!busy}
                            onClick={() => {
                              setPin('');
                              setPinFor(p.reg);
                            }}
                          >
                            Set PIN
                          </button>
                        )}
                        {a && (
                          <>
                            {!!a.claimed && <Confirm label="Reset PIN" confirm="Yes, reset" disabled={!!busy} onConfirm={() => act(`PIN reset for ${p.name}`, 'reset-pin', { reg: p.reg })} />}
                            {!!a.signed && (
                              <Confirm label="Remove signature" confirm="Yes, remove it" disabled={!!busy} onConfirm={() => act(`${p.name}'s signature removed`, 'remove-signature', { reg: p.reg })} />
                            )}
                            {data.entries.some((e) => e.author === p.reg) && (
                              <Confirm label="Erase their messages" confirm="Yes, erase all" disabled={!!busy} onConfirm={() => act(`${p.name}'s messages erased`, 'clear-author', { reg: p.reg })} />
                            )}
                            <button type="button" disabled={!!busy} onClick={() => act(a.blocked ? `${p.name} unpaused` : `${p.name} paused`, 'block', { reg: p.reg, blocked: !a.blocked })}>
                              {a.blocked ? 'Unpause' : 'Pause'}
                            </button>
                            <Confirm label="Remove all" confirm="Yes, remove all" disabled={!!busy} onConfirm={() => act(`Everything under ${p.name} removed`, 'purge', { reg: p.reg })} />
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {preview && (
        <ShirtPreview
          key={preview}
          owner={people.find((p) => p.reg === preview)!}
          people={people}
          adminKey={key}
          onDownload={(side) => download(people.find((p) => p.reg === preview)!, side)}
          onChanged={() => refresh()}
          onClose={closePreview}
        />
      )}
    </main>
  );
}
