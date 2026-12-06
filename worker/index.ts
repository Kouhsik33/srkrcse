/**
 * The small API behind the signature shirts. It runs as a Cloudflare Worker next to the
 * static site (wrangler.jsonc) and keeps everything in one D1 database:
 * accounts (name, PIN, the signature drawn once), sessions, and the entries on each shirt.
 *
 * Everything under /api/* comes here; every other path is a static file.
 */
import portraits from '../data/portraits.json';
import {
  FONTS,
  INKS,
  isValidPlacement,
  isValidSignature,
  isValidText,
  placementProblem,
  type EntryText,
  type Placement,
  type Signature,
} from '../lib/shirt/geometry';

// ---- the parts of the Workers runtime this file uses ----
interface D1Result<T> {
  results: T[];
}
interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}
interface D1Database {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown[]>;
}
interface Env {
  DB: D1Database;
  /** Shared with the class, needed to sign in. Optional; a code set on /admin replaces it. */
  CLASS_CODE?: string;
  /** Opens /admin. Without it the admin API is off. */
  ADMIN_KEY?: string;
  /** The static site, served for every request the Worker does not handle itself. */
  ASSETS: { fetch(request: Request): Promise<Response> };
}

/** The address people should use. Every other address for the site forwards here. */
const MAIN_SITE = 'https://srkrcsed27.me';
/** Addresses that forward to MAIN_SITE: the workers.dev link and the www address. */
const forwards = (host: string) => host.endsWith('.workers.dev') || host === 'www.srkrcsed27.me';

const CLASS = new Map((portraits as { reg: string; name: string }[]).map((p) => [p.reg, p.name]));
const MAX_TRIES = 5;
const PAUSE_MS = 15 * 60 * 1000;
const SESSION_DAYS = 180;
/** Saves (new, moved or edited entries) allowed per person in each 10-minute window. */
const WRITE_LIMIT = 40;
const WRITE_WINDOW_MS = 10 * 60 * 1000;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS accounts (
    reg TEXT PRIMARY KEY, pin_hash TEXT, salt TEXT, sig_d TEXT, sig_w REAL,
    blocked INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, paused_until INTEGER NOT NULL DEFAULT 0,
    writes INTEGER NOT NULL DEFAULT 0, writes_since INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, reg TEXT NOT NULL, expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, shirt TEXT NOT NULL, author TEXT NOT NULL,
    side TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, scale REAL NOT NULL, rot REAL NOT NULL,
    font TEXT NOT NULL, ink TEXT NOT NULL, text TEXT NOT NULL, lines TEXT NOT NULL, size REAL NOT NULL,
    hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    UNIQUE (shirt, author))`,
  `CREATE INDEX IF NOT EXISTS entries_author ON entries (author)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,
];
let ready: Promise<unknown> | null = null;

interface EntryRow {
  id: number;
  shirt: string;
  author: string;
  side: 'front' | 'back';
  x: number;
  y: number;
  scale: number;
  rot: number;
  font: string;
  ink: string;
  text: string;
  lines: string;
  size: number;
  hidden: number;
  created_at: number;
  updated_at: number;
  sig_d: string | null;
  sig_w: number | null;
  blocked: number | null;
}

interface AccountRow {
  reg: string;
  pin_hash: string | null;
  salt: string | null;
  sig_d: string | null;
  sig_w: number | null;
  blocked: number;
  failed: number;
  paused_until: number;
  writes: number;
  writes_since: number;
  created_at: number;
}

class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

const fail = (status: number, code: string, message: string, extra = {}) => new HttpError(status, code, message, extra);

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

async function body<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw fail(400, 'bad_request', 'The request could not be read.');
  }
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomHex = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)).buffer as ArrayBuffer);
async function hashPin(pin: string, salt: string) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`)));
}
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function isLocked(env: Env) {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'lock_at'`).first<{ value: string | null }>();
  const at = row?.value ? Date.parse(row.value) : NaN;
  return { locked: Number.isFinite(at) && Date.now() >= at, lockAt: Number.isFinite(at) ? new Date(at).toISOString() : null };
}

/** The code in force: the one set on /admin ('' means none is needed), else the Cloudflare secret. */
async function classCode(env: Env) {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = 'class_code'`).first<{ value: string | null }>();
  return (row?.value ?? env.CLASS_CODE ?? '').trim();
}

async function checkClassCode(env: Env, code: unknown) {
  const expected = await classCode(env);
  if (!expected) return;
  if (typeof code !== 'string' || code.trim().toLowerCase() !== expected.toLowerCase())
    throw fail(403, 'code', 'That class code is not right. Ask in the class group for it.');
}

function checkPin(pin: unknown): string {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) throw fail(400, 'pin_format', 'The PIN must be 4 digits.');
  return pin;
}

function checkReg(reg: unknown): string {
  if (typeof reg !== 'string' || !CLASS.has(reg)) throw fail(404, 'unknown', 'That classmate is not on the class list.');
  return reg;
}

async function newSession(env: Env, reg: string) {
  const token = randomHex(32);
  await env.DB.prepare(`INSERT INTO sessions (token, reg, expires) VALUES (?, ?, ?)`)
    .bind(token, reg, Date.now() + SESSION_DAYS * 86400000)
    .run();
  return token;
}

/** The signed-in classmate, or null. */
async function viewer(env: Env, request: Request): Promise<AccountRow | null> {
  const auth = request.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await env.DB.prepare(
    `SELECT a.* FROM sessions s JOIN accounts a ON a.reg = s.reg WHERE s.token = ? AND s.expires > ?`,
  )
    .bind(token, Date.now())
    .first<AccountRow>();
  return row && row.pin_hash ? row : null;
}

async function signedIn(env: Env, request: Request) {
  const me = await viewer(env, request);
  if (!me) throw fail(401, 'signed_out', 'Please sign in again.');
  if (me.blocked) throw fail(403, 'blocked', 'Your account has been paused by the class admin.');
  return me;
}

async function canWrite(env: Env, me: AccountRow) {
  if ((await isLocked(env)).locked) throw fail(423, 'locked', 'Signing has closed. The shirts are final now.');
  const now = Date.now();
  const fresh = now - me.writes_since > WRITE_WINDOW_MS;
  if (!fresh && me.writes >= WRITE_LIMIT) throw fail(429, 'busy', 'Too many changes in a short time. Try again in a few minutes.');
  await env.DB.prepare(`UPDATE accounts SET writes = ?, writes_since = ? WHERE reg = ?`)
    .bind(fresh ? 1 : me.writes + 1, fresh ? now : me.writes_since, me.reg)
    .run();
}

const placementOf = (e: Pick<EntryRow, 'side' | 'x' | 'y' | 'scale' | 'rot'>): Placement => ({
  side: e.side,
  x: e.x,
  y: e.y,
  scale: e.scale,
  rot: e.rot,
});

function publicEntry(e: EntryRow, showHidden: boolean) {
  const base = { id: e.id, author: e.author, hidden: !!e.hidden, ...placementOf(e) };
  // a hidden entry still holds its space, so nobody writes over it, but only the owner sees what it says
  if (e.hidden && !showHidden) return { ...base, author: null, hidden: true };
  return {
    ...base,
    name: CLASS.get(e.author) ?? e.author,
    font: e.font,
    ink: e.ink,
    text: e.text,
    lines: JSON.parse(e.lines) as string[],
    size: e.size,
    sig: e.sig_d ? { d: e.sig_d, w: e.sig_w } : null,
    updatedAt: e.updated_at,
  };
}

async function shirtEntries(env: Env, shirt: string) {
  const { results } = await env.DB.prepare(
    `SELECT e.*, a.sig_d, a.sig_w, a.blocked FROM entries e LEFT JOIN accounts a ON a.reg = e.author WHERE e.shirt = ? ORDER BY e.created_at`,
  )
    .bind(shirt)
    .all<EntryRow>();
  // entries by paused accounts are left out entirely
  return results.filter((e) => !e.blocked);
}

// ---------------------------------------------------------------- routes

async function route(request: Request, env: Env, path: string): Promise<Response> {
  const method = request.method;

  if (path === '/api/status' && method === 'GET') {
    return json({ ok: true, needsCode: !!(await classCode(env)), ...(await isLocked(env)) });
  }

  if (path === '/api/login' && method === 'POST') {
    const b = await body<{ reg?: unknown; pin?: unknown; code?: unknown }>(request);
    await checkClassCode(env, b.code);
    const reg = checkReg(b.reg);
    const pin = checkPin(b.pin);
    const acc = await env.DB.prepare(`SELECT * FROM accounts WHERE reg = ?`).bind(reg).first<AccountRow>();
    if (!acc || !acc.pin_hash || !acc.salt) throw fail(404, 'unclaimed', 'No PIN is set for this name yet.');
    if (acc.blocked) throw fail(403, 'blocked', 'This account has been paused by the class admin.');
    if (acc.paused_until > Date.now())
      throw fail(429, 'paused', 'Too many wrong PINs. Try again in 15 minutes, or ask the admin to reset it.', { until: acc.paused_until });
    if (!sameText(await hashPin(pin, acc.salt), acc.pin_hash)) {
      const failed = acc.failed + 1;
      const pause = failed >= MAX_TRIES;
      await env.DB.prepare(`UPDATE accounts SET failed = ?, paused_until = ? WHERE reg = ?`)
        .bind(pause ? 0 : failed, pause ? Date.now() + PAUSE_MS : 0, reg)
        .run();
      throw fail(401, 'pin', pause ? 'Too many wrong PINs. Try again in 15 minutes.' : 'That PIN is not right.', {
        triesLeft: pause ? 0 : MAX_TRIES - failed,
      });
    }
    await env.DB.prepare(`UPDATE accounts SET failed = 0, paused_until = 0 WHERE reg = ?`).bind(reg).run();
    return json({ token: await newSession(env, reg), reg, signature: acc.sig_d ? { d: acc.sig_d, w: acc.sig_w } : null });
  }

  if (path === '/api/claim' && method === 'POST') {
    const b = await body<{ reg?: unknown; pin?: unknown; code?: unknown }>(request);
    await checkClassCode(env, b.code);
    const reg = checkReg(b.reg);
    const pin = checkPin(b.pin);
    const salt = randomHex(16);
    const hash = await hashPin(pin, salt);
    // only claims a name that has no PIN: a new account, or one the admin has reset
    await env.DB.prepare(
      `INSERT INTO accounts (reg, pin_hash, salt, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (reg) DO UPDATE SET pin_hash = excluded.pin_hash, salt = excluded.salt, failed = 0, paused_until = 0
       WHERE accounts.pin_hash IS NULL`,
    )
      .bind(reg, hash, salt, Date.now())
      .run();
    const acc = await env.DB.prepare(`SELECT * FROM accounts WHERE reg = ?`).bind(reg).first<AccountRow>();
    if (!acc || acc.pin_hash !== hash)
      throw fail(409, 'claimed', 'Someone has already set a PIN for this name. If it was not you, tell the class admin.');
    return json({ token: await newSession(env, reg), reg, signature: acc.sig_d ? { d: acc.sig_d, w: acc.sig_w } : null });
  }

  if (path === '/api/logout' && method === 'POST') {
    const auth = request.headers.get('authorization') ?? '';
    if (auth.startsWith('Bearer ')) await env.DB.prepare(`DELETE FROM sessions WHERE token = ?`).bind(auth.slice(7)).run();
    return json({ ok: true });
  }

  if (path === '/api/me' && method === 'GET') {
    const me = await signedIn(env, request);
    const { results } = await env.DB.prepare(`SELECT shirt FROM entries WHERE author = ?`).bind(me.reg).all<{ shirt: string }>();
    return json({ reg: me.reg, signature: me.sig_d ? { d: me.sig_d, w: me.sig_w } : null, signed: results.map((r) => r.shirt) });
  }

  if (path === '/api/signature' && method === 'PUT') {
    const me = await signedIn(env, request);
    await canWrite(env, me);
    const sig = await body<Signature>(request);
    if (!isValidSignature(sig)) throw fail(400, 'signature', 'That signature could not be saved. Please draw it again.');
    await env.DB.prepare(`UPDATE accounts SET sig_d = ?, sig_w = ? WHERE reg = ?`).bind(sig.d, sig.w, me.reg).run();
    return json({ ok: true });
  }

  if (path === '/api/leaderboard' && method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT e.shirt, e.author, e.created_at FROM entries e
       LEFT JOIN accounts a ON a.reg = e.author
       WHERE e.hidden = 0 AND COALESCE(a.blocked, 0) = 0`,
    ).all<{ shirt: string; author: string; created_at: number }>();
    const rows = new Map<string, { reg: string; received: number; given: number; receivedAt: number; givenAt: number }>();
    const row = (reg: string) => {
      if (!rows.has(reg)) rows.set(reg, { reg, received: 0, given: 0, receivedAt: 0, givenAt: 0 });
      return rows.get(reg)!;
    };
    for (const e of results) {
      if (!CLASS.has(e.shirt) || !CLASS.has(e.author)) continue;
      const r = row(e.shirt);
      r.received++;
      r.receivedAt = Math.max(r.receivedAt, e.created_at);
      const g = row(e.author);
      g.given++;
      g.givenAt = Math.max(g.givenAt, e.created_at);
    }
    return json({ total: CLASS.size - 1, rows: [...rows.values()] }, 200, { 'cache-control': 'public, max-age=15' });
  }

  if (path === '/api/signatures' && method === 'GET') {
    // each classmate's drawn signature, for the back of their ID pass
    const { results } = await env.DB.prepare(`SELECT reg, sig_d, sig_w FROM accounts WHERE sig_d IS NOT NULL AND blocked = 0`).all<{
      reg: string;
      sig_d: string;
      sig_w: number;
    }>();
    const signatures = Object.fromEntries(results.filter((r) => CLASS.has(r.reg)).map((r) => [r.reg, { d: r.sig_d, w: r.sig_w }]));
    return json({ signatures }, 200, { 'cache-control': 'public, max-age=60' });
  }

  if (path === '/api/activity' && method === 'GET') {
    // the floating note on the wall: the latest signings and a running total
    const visible = `FROM entries e LEFT JOIN accounts a ON a.reg = e.author WHERE e.hidden = 0 AND COALESCE(a.blocked, 0) = 0`;
    const total = await env.DB.prepare(`SELECT COUNT(*) AS n ${visible}`).first<{ n: number }>();
    const { results } = await env.DB.prepare(`SELECT e.author, e.shirt, e.created_at AS at ${visible} ORDER BY e.created_at DESC LIMIT 6`).all<{
      author: string;
      shirt: string;
      at: number;
    }>();
    return json({ total: total?.n ?? 0, recent: results }, 200, { 'cache-control': 'public, max-age=30' });
  }

  const shirt = path.match(/^\/api\/shirt\/([A-Za-z0-9]+)(\/entry|\/hide)?$/);
  if (shirt) {
    const reg = checkReg(shirt[1]);
    const action = shirt[2];

    if (!action && method === 'GET') {
      const me = await viewer(env, request);
      const isOwner = me?.reg === reg;
      const entries = await shirtEntries(env, reg);
      return json({ reg, name: CLASS.get(reg), ...(await isLocked(env)), entries: entries.map((e) => publicEntry(e, isOwner)) });
    }

    if (action === '/entry' && method === 'PUT') {
      const me = await signedIn(env, request);
      if (me.reg === reg) throw fail(400, 'own', 'You cannot sign your own shirt.');
      if (!me.sig_d) throw fail(400, 'no_signature', 'Draw your signature first.');
      const b = await body<Placement & EntryText & { font: string; ink: string }>(request);
      const placement: Placement = { side: b.side, x: +b.x, y: +b.y, scale: +b.scale, rot: +b.rot };
      const text: EntryText = { text: String(b.text ?? '').trim(), lines: b.lines, size: +b.size };
      if (!isValidPlacement(placement)) throw fail(400, 'placement', 'That position could not be saved.');
      if (!isValidText(text)) throw fail(400, 'text', 'The message is too long to print clearly. Please shorten it.');
      if (!(FONTS as readonly string[]).includes(b.font) || !(INKS as readonly string[]).includes(b.ink))
        throw fail(400, 'style', 'Pick one of the listed fonts and inks.');
      await canWrite(env, me);
      const others = (await shirtEntries(env, reg)).filter((e) => e.author !== me.reg).map(placementOf);
      const problem = placementProblem(placement, others);
      if (problem === 'overlap') throw fail(409, 'taken', 'Someone has just signed in that spot. Pick another place.');
      if (problem === 'protected')
        throw fail(400, 'placement', placement.side === 'front' ? 'That covers the class photos. Move it below them.' : 'That covers the name and register number.');
      if (problem) throw fail(400, 'placement', 'That goes past the edge of the print area.');
      const now = Date.now();
      await env.DB.prepare(
        `INSERT INTO entries (shirt, author, side, x, y, scale, rot, font, ink, text, lines, size, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (shirt, author) DO UPDATE SET side = excluded.side, x = excluded.x, y = excluded.y, scale = excluded.scale,
           rot = excluded.rot, font = excluded.font, ink = excluded.ink, text = excluded.text, lines = excluded.lines,
           size = excluded.size, updated_at = excluded.updated_at`,
      )
        .bind(reg, me.reg, placement.side, placement.x, placement.y, placement.scale, placement.rot, b.font, b.ink, text.text, JSON.stringify(text.lines), text.size, now, now)
        .run();
      return json({ ok: true });
    }

    if (action === '/entry' && method === 'DELETE') {
      const me = await signedIn(env, request);
      await canWrite(env, me);
      await env.DB.prepare(`DELETE FROM entries WHERE shirt = ? AND author = ?`).bind(reg, me.reg).run();
      return json({ ok: true });
    }

    if (action === '/hide' && method === 'POST') {
      const me = await signedIn(env, request);
      if (me.reg !== reg) throw fail(403, 'not_owner', 'Only the shirt owner can hide messages.');
      const b = await body<{ id?: unknown; hidden?: unknown }>(request);
      await env.DB.prepare(`UPDATE entries SET hidden = ? WHERE id = ? AND shirt = ?`).bind(b.hidden ? 1 : 0, Number(b.id), reg).run();
      return json({ ok: true });
    }
  }

  if (path.startsWith('/api/admin/')) return admin(request, env, path.slice('/api/admin/'.length));

  throw fail(404, 'not_found', 'Not found.');
}

async function admin(request: Request, env: Env, action: string): Promise<Response> {
  const key = request.headers.get('x-admin-key') ?? '';
  if (!env.ADMIN_KEY || !sameText(key, env.ADMIN_KEY)) throw fail(401, 'admin', 'That admin key is not right.');

  if (action === 'overview' && request.method === 'GET') {
    const accounts = await env.DB.prepare(
      `SELECT reg, pin_hash IS NOT NULL AS claimed, sig_d IS NOT NULL AS signed, blocked, paused_until, created_at FROM accounts`,
    ).all();
    const entries = await env.DB.prepare(`SELECT id, shirt, author, side, text, hidden, created_at, updated_at FROM entries ORDER BY updated_at DESC`).all();
    return json({ accounts: accounts.results, entries: entries.results, classCode: await classCode(env), ...(await isLocked(env)) });
  }
  const shirtOf = action.match(/^shirt\/([A-Za-z0-9]+)$/);
  if (shirtOf && request.method === 'GET') {
    // the admin sees everything on a shirt, including what the owner has hidden
    const reg = checkReg(shirtOf[1]);
    const entries = await shirtEntries(env, reg);
    return json({ reg, name: CLASS.get(reg), ...(await isLocked(env)), entries: entries.map((e) => publicEntry(e, true)) });
  }
  if (request.method !== 'POST') throw fail(404, 'not_found', 'Not found.');
  const b = await body<{ id?: unknown; reg?: unknown; blocked?: unknown; lockAt?: unknown; pin?: unknown; code?: unknown; signOut?: unknown }>(request);

  if (action === 'entry-delete') {
    await env.DB.prepare(`DELETE FROM entries WHERE id = ?`).bind(Number(b.id)).run();
  } else if (action === 'reset-pin') {
    // the name can be claimed again; signature and entries stay
    const reg = checkReg(b.reg);
    await env.DB.batch([
      env.DB.prepare(`UPDATE accounts SET pin_hash = NULL, salt = NULL, failed = 0, paused_until = 0 WHERE reg = ?`).bind(reg),
      env.DB.prepare(`DELETE FROM sessions WHERE reg = ?`).bind(reg),
    ]);
  } else if (action === 'set-pin') {
    // works before they have ever signed in, too; their other devices are signed out
    const reg = checkReg(b.reg);
    const pin = checkPin(b.pin);
    const salt = randomHex(16);
    const hash = await hashPin(pin, salt);
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO accounts (reg, pin_hash, salt, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (reg) DO UPDATE SET pin_hash = excluded.pin_hash, salt = excluded.salt, failed = 0, paused_until = 0`,
      ).bind(reg, hash, salt, Date.now()),
      env.DB.prepare(`DELETE FROM sessions WHERE reg = ?`).bind(reg),
    ]);
  } else if (action === 'class-code') {
    const code = typeof b.code === 'string' ? b.code.trim() : '';
    if (code && (code.length < 3 || code.length > 40)) throw fail(400, 'code_format', 'The class code must be 3 to 40 characters.');
    await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('class_code', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`)
      .bind(code)
      .run();
    if (b.signOut) await env.DB.prepare(`DELETE FROM sessions`).run();
  } else if (action === 'remove-signature') {
    // their written messages stay; entries that were only a signature would be left empty, so they go
    const reg = checkReg(b.reg);
    await env.DB.batch([
      env.DB.prepare(`UPDATE accounts SET sig_d = NULL, sig_w = NULL WHERE reg = ?`).bind(reg),
      env.DB.prepare(`DELETE FROM entries WHERE author = ? AND text = ''`).bind(reg),
    ]);
  } else if (action === 'clear-shirt') {
    await env.DB.prepare(`DELETE FROM entries WHERE shirt = ?`).bind(checkReg(b.reg)).run();
  } else if (action === 'clear-author') {
    await env.DB.prepare(`DELETE FROM entries WHERE author = ?`).bind(checkReg(b.reg)).run();
  } else if (action === 'block') {
    const reg = checkReg(b.reg);
    await env.DB.prepare(`UPDATE accounts SET blocked = ? WHERE reg = ?`).bind(b.blocked ? 1 : 0, reg).run();
  } else if (action === 'purge') {
    // someone signed in under a name that was not theirs: remove everything done under it
    const reg = checkReg(b.reg);
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM entries WHERE author = ?`).bind(reg),
      env.DB.prepare(`DELETE FROM sessions WHERE reg = ?`).bind(reg),
      env.DB.prepare(`DELETE FROM accounts WHERE reg = ?`).bind(reg),
    ]);
  } else if (action === 'lock') {
    const at = typeof b.lockAt === 'string' && b.lockAt ? Date.parse(b.lockAt) : NaN;
    if (b.lockAt && !Number.isFinite(at)) throw fail(400, 'date', 'That date could not be read.');
    await env.DB.prepare(`INSERT INTO settings (key, value) VALUES ('lock_at', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`)
      .bind(Number.isFinite(at) ? new Date(at).toISOString() : null)
      .run();
  } else throw fail(404, 'not_found', 'Not found.');
  return json({ ok: true });
}

/** Lets `npm run dev` on localhost talk to `wrangler dev` while developing. */
function corsFor(request: Request): Record<string, string> {
  const origin = request.headers.get('origin') ?? '';
  if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-headers': 'authorization, content-type, x-admin-key',
    'access-control-allow-methods': 'GET, POST, PUT, DELETE',
    vary: 'origin',
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // old and secondary addresses send people to the main site, keeping the page they asked for
    if (forwards(url.hostname.toLowerCase())) return Response.redirect(`${MAIN_SITE}${url.pathname}${url.search}`, 301);
    // every page, image and script is a file in out/; only /api/* is handled here
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const cors = corsFor(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let res: Response;
    try {
      if (!env.DB) throw fail(503, 'no_database', 'The shirts are not connected to their database yet.');
      ready ??= env.DB.batch(SCHEMA.map((sql) => env.DB.prepare(sql))).catch((e) => {
        ready = null;
        throw e;
      });
      await ready;
      res = await route(request, env, url.pathname.replace(/\/+$/, ''));
    } catch (e) {
      if (e instanceof HttpError) res = json({ error: e.code, message: e.message, ...e.extra }, e.status);
      else {
        console.error(e);
        res = json({ error: 'server', message: 'Something went wrong on the server. Please try again.' }, 500);
      }
    }
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  },
};
