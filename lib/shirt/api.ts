'use client';

import type { EntryText, FontKey, Placement, Signature } from './geometry';

/** Same site in production. While developing, point this at `wrangler dev` (README.md). */
const BASE = process.env.NEXT_PUBLIC_API_BASE ?? '';
const SESSION_KEY = 'cse-d-shirt-session';

export interface Session {
  token: string;
  reg: string;
  signature: Signature | null;
}

export interface ShirtEntry extends Placement {
  id: number;
  author: string | null;
  hidden: boolean;
  name?: string;
  font?: FontKey;
  ink?: string;
  text?: string;
  lines?: string[];
  size?: number;
  sig?: Signature | null;
}

export interface ShirtData {
  reg: string;
  name: string;
  locked: boolean;
  lockAt: string | null;
  entries: ShirtEntry[];
}

export interface Status {
  ok: boolean;
  needsCode: boolean;
  locked: boolean;
  lockAt: string | null;
}

export interface BoardRow {
  reg: string;
  received: number;
  given: number;
  receivedAt: number;
  givenAt: number;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export function loadSession(): Session | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function saveSession(s: Session | null) {
  try {
    if (s) window.localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // storage blocked: the session just lasts until the tab closes
  }
}

async function call<T>(method: string, path: string, opts: { token?: string; body?: unknown; admin?: string } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, {
      method,
      headers: {
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
        ...(opts.admin ? { 'x-admin-key': opts.admin } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'offline', 'Could not reach the server. Check your connection and try again.');
  }
  let data: Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    // the static host answers unknown paths with a page, not JSON: the API is not set up
    throw new ApiError(res.status, 'no_api', 'Signing is not open yet.');
  }
  if (!res.ok) {
    const { error, message, ...extra } = data as { error?: string; message?: string };
    throw new ApiError(res.status, error ?? 'server', message ?? 'Something went wrong. Please try again.', extra);
  }
  return data as T;
}

type LoginReply = { token: string; reg: string; signature: Signature | null };

export const api = {
  status: () => call<Status>('GET', '/status'),
  login: (reg: string, pin: string, code: string) => call<LoginReply>('POST', '/login', { body: { reg, pin, code } }),
  claim: (reg: string, pin: string, code: string) => call<LoginReply>('POST', '/claim', { body: { reg, pin, code } }),
  logout: (token: string) => call('POST', '/logout', { token }),
  me: (token: string) => call<{ reg: string; signature: Signature | null; signed: string[] }>('GET', '/me', { token }),
  saveSignature: (token: string, sig: Signature) => call('PUT', '/signature', { token, body: sig }),
  shirt: (reg: string, token?: string) => call<ShirtData>('GET', `/shirt/${reg}`, { token }),
  saveEntry: (token: string, shirt: string, entry: Placement & EntryText & { font: FontKey; ink: string }) =>
    call('PUT', `/shirt/${shirt}/entry`, { token, body: entry }),
  deleteEntry: (token: string, shirt: string) => call('DELETE', `/shirt/${shirt}/entry`, { token }),
  hide: (token: string, shirt: string, id: number, hidden: boolean) => call('POST', `/shirt/${shirt}/hide`, { token, body: { id, hidden } }),
  leaderboard: () => call<{ total: number; rows: BoardRow[] }>('GET', '/leaderboard'),
  signatures: () => call<{ signatures: Record<string, Signature> }>('GET', '/signatures'),
  activity: () => call<{ total: number; recent: { author: string; shirt: string; at: number }[] }>('GET', '/activity'),
  admin: {
    overview: (key: string) =>
      call<{
        accounts: { reg: string; claimed: number; signed: number; blocked: number; paused_until: number; created_at: number }[];
        entries: { id: number; shirt: string; author: string; side: string; text: string; hidden: number; created_at: number; updated_at: number }[];
        classCode: string;
        locked: boolean;
        lockAt: string | null;
      }>('GET', '/admin/overview', { admin: key }),
    shirt: (key: string, reg: string) => call<ShirtData>('GET', `/admin/shirt/${reg}`, { admin: key }),
    post: (key: string, action: string, body: Record<string, unknown>) => call('POST', `/admin/${action}`, { admin: key, body }),
  },
};
