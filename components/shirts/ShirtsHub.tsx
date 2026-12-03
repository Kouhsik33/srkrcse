'use client';

import dynamic from 'next/dynamic';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Photo } from '@/lib/types';
import { ApiError, api, loadSession, saveSession, type Session } from '@/lib/shirt/api';
import type { ShirtPerson } from './ShirtArt';

// The shirt screens and their fonts load only when someone opens a shirt or the leaderboard.
const ShirtStudio = dynamic(() => import('./ShirtStudio'), { ssr: false });
const Leaderboard = dynamic(() => import('./Leaderboard'), { ssr: false });

type Open = { kind: 'shirt'; reg: string; sign?: boolean } | { kind: 'board' } | null;

interface Hub {
  people: ShirtPerson[];
  session: Session | null;
  setSession: (s: Session | null) => void;
  openShirt: (reg: string, sign?: boolean) => void;
  openBoard: () => void;
  close: () => void;
  isOpen: boolean;
}

const HubContext = createContext<Hub | null>(null);

export function useShirts() {
  const hub = useContext(HubContext);
  if (!hub) throw new Error('useShirts outside ShirtsProvider');
  return hub;
}

/** Picks the first size in a srcset at least `min` px wide, or the largest. */
function sized(photo: Photo, min: number) {
  const list = (photo.srcSet ?? '')
    .split(',')
    .map((s) => s.trim().split(/\s+/))
    .map(([url, w]) => ({ url, w: parseInt(w, 10) }))
    .filter((s) => s.url && s.w)
    .sort((a, b) => a.w - b.w);
  return (list.find((s) => s.w >= min) ?? list[list.length - 1])?.url ?? photo.src ?? '';
}

export function toShirtPeople(photos: Photo[]): ShirtPerson[] {
  return photos
    .filter((p) => p.reg && p.name && p.src && p.width && p.height)
    .map((p) => ({ reg: p.reg!, name: p.name!, width: p.width!, height: p.height!, face: p.face, small: sized(p, 240), large: sized(p, 4000) }));
}

export function ShirtsProvider({ photos, children }: { photos: Photo[]; children: ReactNode }) {
  const people = useMemo(() => toShirtPeople(photos), [photos]);
  const [session, setSessionState] = useState<Session | null>(null);
  const [open, setOpen] = useState<Open>(null);

  // a remembered sign-in is checked with the server: it may have expired, been reset by the admin,
  // or had its signature redrawn on another device
  useEffect(() => {
    const saved = loadSession();
    if (!saved) return;
    setSessionState(saved);
    api
      .me(saved.token)
      .then((me) => {
        const next = { ...saved, reg: me.reg, signature: me.signature };
        saveSession(next);
        setSessionState(next);
      })
      .catch((e) => {
        if (e instanceof ApiError && (e.code === 'signed_out' || e.code === 'blocked')) {
          saveSession(null);
          setSessionState(null);
        }
      });
  }, []);

  const setSession = useCallback((s: Session | null) => {
    saveSession(s);
    setSessionState(s);
  }, []);

  const hub = useMemo<Hub>(
    () => ({
      people,
      session,
      setSession,
      openShirt: (reg, sign) => setOpen({ kind: 'shirt', reg, sign }),
      openBoard: () => setOpen({ kind: 'board' }),
      close: () => setOpen(null),
      isOpen: open !== null,
    }),
    [people, session, setSession, open],
  );

  return (
    <HubContext.Provider value={hub}>
      {children}
      {open?.kind === 'shirt' && <ShirtStudio key={open.reg} reg={open.reg} startSigning={!!open.sign} />}
      {open?.kind === 'board' && <Leaderboard />}
    </HubContext.Provider>
  );
}
