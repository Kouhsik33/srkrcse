'use client';

import { useEffect, useState } from 'react';
import { api } from './api';
import type { Signature } from './geometry';

/** Every classmate's signature, fetched once and shared by all cards; refreshed after a minute. */
let all: Promise<Record<string, Signature>> | null = null;
let fetchedAt = 0;

export function loadSignatures() {
  if (!all || Date.now() - fetchedAt > 60_000) {
    fetchedAt = Date.now();
    // no API (local dev, or before the database is set up): cards just say "signing off"
    all = api
      .signatures()
      .then((r) => r.signatures)
      .catch(() => ({}));
  }
  return all;
}

/** The signature `reg` drew for the shirts, or null. Only fetched once `active` (the card has been turned over). */
export function useSignature(reg: string | undefined, active: boolean) {
  const [sig, setSig] = useState<Signature | null>(null);
  useEffect(() => {
    if (!active || !reg) return;
    let alive = true;
    loadSignatures().then((m) => alive && setSig(m[reg] ?? null));
    return () => {
      alive = false;
    };
  }, [reg, active]);
  return sig;
}
