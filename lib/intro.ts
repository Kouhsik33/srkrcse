'use client';

import { useSyncExternalStore } from 'react';

/**
 * The opening scene, "Through the gate, one last time": the campus gate is shut, the class
 * badge is held to the reader, it scans green and the gates open onto the wall.
 *
 * Seconds from page load at which each beat starts, for a first visit.
 */
export const BEATS = {
  /** the badge is raised to the reader */
  raise: 0.2,
  /** a red laser sweeps it twice */
  scan: 1.3,
  /** the reader turns green: ACCESS GRANTED */
  granted: 2.1,
  /** the gates swing apart while the badge grows into place */
  open: 2.6,
  /** classmates' cards drop in behind the opening gates */
  wall: 2.9,
  /** "signing off" is written on the badge */
  signOff: 4.3,
  /** group photos and the find box arrive */
  tray: 5.0,
  end: 5.2,
} as const;

/** First visits play at a fifth of the speed the beats are written for (1.25x the previous slowdown). */
export const SLOW_MOTION = 5;
/** Repeat visits see the same story compressed to this many seconds. */
const SHORT_SECONDS = 1.5;
const SEEN_KEY = 'cse-d-intro-seen';

export type IntroMode = 'full' | 'short' | 'reduced';

export interface IntroState {
  mode: IntroMode;
  /** Multiplier for every beat: SLOW_MOTION for a first visit, smaller for repeat visits. */
  rate: number;
  skipped: boolean;
  /** True once the scene has ended or been skipped. */
  done: boolean;
}

const SERVER: IntroState = { mode: 'full', rate: 1, skipped: false, done: false };
let state: IntroState | null = null;
const listeners = new Set<() => void>();

function decide(): IntroState {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seen = false;
  try {
    seen = window.localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    // storage can be unavailable (private windows); treat as a first visit
  }
  const mode: IntroMode = reduced ? 'reduced' : seen ? 'short' : 'full';
  return { mode, rate: mode === 'short' ? SHORT_SECONDS / BEATS.end : SLOW_MOTION, skipped: false, done: mode === 'reduced' };
}

export function getIntro(): IntroState {
  if (typeof window === 'undefined') return SERVER;
  return (state ??= decide());
}

function update(patch: Partial<IntroState>) {
  state = { ...getIntro(), ...patch };
  listeners.forEach((listener) => listener());
}

function remember() {
  try {
    window.localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // fine: the next visit just plays the full scene again
  }
}

/** Jumps straight to the final frame (any click, tap, key or scroll during the scene). */
export function skipIntro() {
  const s = getIntro();
  if (s.done) return;
  remember();
  update({ skipped: true, done: true });
}

/** Called when the scene plays to its end. */
export function finishIntro() {
  if (getIntro().done) return;
  remember();
  update({ done: true });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useIntro(): IntroState {
  return useSyncExternalStore(subscribe, getIntro, () => SERVER);
}

/** Seconds from page load until a beat; 0 once skipped or in the reduced-motion version. */
export function beatAt(name: keyof typeof BEATS, s: IntroState = getIntro()): number {
  return s.skipped || s.mode === 'reduced' ? 0 : BEATS[name] * s.rate;
}
