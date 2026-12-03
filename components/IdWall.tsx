'use client';

import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type { ClearZone, Photo } from '@/lib/types';
import { seeded } from '@/lib/motion';
import { decodeText, finishDecode } from '@/lib/decode';
import { beatAt, getIntro, useIntro } from '@/lib/intro';
import { IdCard } from './IdCard';
import styles from './IdWall.module.css';

/** Ambient sideways drift in px per second while nobody is touching the wall. */
const DRIFT_X = -14;
/** How long after the last input the wall still counts as "being scrolled". */
const IDLE_MS = 900;
const DRAG_THRESHOLD = 6;
/** Pendulum: stiffness, damping and how strongly the wall's movement pushes the cards. */
const SWING = { k: 32, c: 2.4, drive: 0.011, max: 38 };
/** Twist of the card on its lanyard. */
const TWIST = { k: 18, c: 1.6, coupling: 0.9, max: 34 };
/** A breeze ripples across the wall every few seconds when it is at rest. */
const BREEZE_EVERY_MS: [number, number] = [7000, 10000];
/** How long a found card glows. */
const FOUND_MS = 3400;
/** How far a strap tucks behind the card above it, so no gap shows while the two sway. */
const STRAP_TUCK = 10;

const mod = (a: number, n: number) => ((a % n) + n) % n;

interface Metrics {
  vw: number;
  vh: number;
  small: boolean;
  /** Card width and height (without the lanyard). */
  cardW: number;
  cardH: number;
  /** Visible lanyard length above each card. */
  rh: number;
  cellW: number;
  cellH: number;
}

function measure(): Metrics {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const small = vw <= 640;
  const cardW = Math.round(small ? Math.min(vw * 0.3, 150) : Math.min(158, Math.max(118, vw * 0.095)));
  const cardH = Math.round(cardW * 1.52);
  const rh = Math.round(cardW * (small ? 0.42 : 0.55));
  return {
    vw,
    vh,
    small,
    cardW,
    cardH,
    rh,
    cellW: Math.round(cardW * (small ? 1.36 : 1.62)),
    cellH: Math.round(rh + cardH + cardW * (small ? 0.26 : 0.34)),
  };
}

/** Top-left of a cell's lanyard, and where the card body starts. Odd columns hang half a cell lower. */
function place(m: Metrics, c: number, r: number) {
  const left = c * m.cellW + Math.round((m.cellW - m.cardW) / 2);
  const top = r * m.cellH + (mod(c, 2) ? Math.round(m.cellH / 2) : 0);
  return { key: `${c}:${r}`, left, top, bodyTop: top + m.rh };
}

interface Range {
  c0: number;
  c1: number;
  r0: number;
  r1: number;
}

/** Cells covering the screen plus one ring, so photos load just before they come into view. */
function visibleRange(m: Metrics, x: number, y: number): Range {
  return {
    c0: Math.floor(-x / m.cellW) - 1,
    c1: Math.floor((-x + m.vw) / m.cellW) + 1,
    r0: Math.floor(-y / m.cellH) - 2,
    r1: Math.floor((-y + m.vh) / m.cellH) + 1,
  };
}

/** Row offset into the class list that keeps repeats of the same face as far apart as possible. */
function rowStep(n: number) {
  let best = 1;
  let bestScore = -1;
  for (let step = 1; step < n; step++) {
    let score = Infinity;
    for (let rows = 1; rows <= 5; rows++) {
      const d = mod(rows * step, n);
      score = Math.min(score, Math.min(d, n - d) + rows);
    }
    if (score > bestScore) {
      best = step;
      bestScore = score;
    }
  }
  return best;
}

/** Live physics and DOM handles for one card on screen. */
interface CardHandle {
  key: string;
  col: number;
  row: number;
  name: string;
  /** Card body centre in wall coordinates. */
  cx: number;
  cy: number;
  item: HTMLDivElement;
  well: HTMLDivElement;
  drop: HTMLDivElement;
  pend: HTMLDivElement;
  ribbon: HTMLElement;
  /** Strap length last written, in px. */
  strap: number;
  card: HTMLElement;
  tilt: HTMLElement;
  nameEl: HTMLElement;
  button: HTMLButtonElement;
  shown: boolean;
  shift: number;
  /** Swing angle and its velocity (deg, deg/s), twist likewise, sideways lean offset (px). */
  th: number;
  om: number;
  yaw: number;
  yom: number;
  ox: number;
  ov: number;
  gust: number;
  kickAt: number;
  kick: number;
  /** Last transforms written, so unchanged frames cost nothing. */
  wellT: string;
  pendT: string;
}

/** How one column opens around the title: rows up to `above` move up, the rest move down. */
interface Parting {
  above: number;
  up: number;
  down: number;
  open: number;
}

type Register = (handle: CardHandle) => () => void;

export interface IdWallHandle {
  /** Glides to the classmate with this registration number; false if there is none. */
  find: (reg: string) => boolean;
}

interface Props {
  photos: Photo[];
  /** Freezes the wall, e.g. while a photo is open. */
  paused: boolean;
  /** Kept free of cards whenever the user isn't moving the wall. */
  keepClear: ClearZone | null;
  onOpen: (index: number) => void;
  onScrollingChange: (scrolling: boolean) => void;
}

/**
 * An endless wall of classmates' ID cards hanging on lanyards. It can be scrolled or
 * dragged in any direction; only the cards near the screen exist, and all motion
 * (pan, swing, twist, lean) is written straight to transforms each frame.
 */
export const IdWall = forwardRef<IdWallHandle, Props>(function IdWall(
  { photos, paused, keepClear, onOpen, onScrollingChange },
  ref,
) {
  const rootRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [range, setRange] = useState<Range | null>(null);
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const [found, setFound] = useState<string | null>(null);

  const motion = useRef({
    x: -40,
    y: -60,
    targetX: -40,
    targetY: -60,
    vx: 0,
    vy: 0,
    lastInput: -Infinity,
    hovering: false,
    holdUntil: 0,
    dragging: false,
    moved: false,
    pointer: null as null | { id: number; startX: number; startY: number; x: number; y: number; t: number },
    scrolling: false,
    part: 1,
    rangeKey: '',
    glide: null as null | { t0: number; ms: number; fx: number; fy: number; tx: number; ty: number; key: string },
  });
  const cards = useRef(new Map<string, CardHandle>());
  const hot = useRef<{ card: CardHandle; since: number } | null>(null);
  const seen = useRef(new Set<string>());
  const dropAt = useRef(0);
  const splits = useRef(new Map<number, number>());
  const lastTap = useRef({ t: 0, key: '' });
  const zone = useRef(keepClear);
  zone.current = keepClear;

  const n = photos.length;
  const step = rowStep(n);

  const register = useCallback<Register>((handle) => {
    cards.current.set(handle.key, handle);
    return () => {
      if (cards.current.get(handle.key) === handle) cards.current.delete(handle.key);
    };
  }, []);

  useEffect(() => {
    const update = () => {
      motion.current.rangeKey = '';
      setMetrics(measure());
    };
    update();
    // cards drop in behind the opening gates (or at once if the scene is skipped or calmed)
    dropAt.current = performance.now() + beatAt('wall') * 1000;
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const nudge = useCallback((dx: number, dy: number) => {
    const s = motion.current;
    s.glide = null;
    s.targetX += dx;
    s.targetY += dy;
    s.lastInput = performance.now();
  }, []);

  const setHot = useCallback((card: CardHandle | null) => {
    const prev = hot.current;
    if (prev?.card === card) return;
    if (prev) {
      prev.card.card.removeAttribute('data-hot');
      prev.card.tilt.style.removeProperty('--rx');
      prev.card.tilt.style.removeProperty('--ry');
      // the scan plays once per card: after a full look it is marked as seen
      if (performance.now() - prev.since > 1150 && prev.card.card.dataset.flipped !== 'true') {
        seen.current.add(prev.card.key);
        prev.card.card.setAttribute('data-seen', '');
      }
    }
    hot.current = card ? { card, since: performance.now() } : null;
    if (card) card.card.setAttribute('data-hot', 'true');
  }, []);

  // ---------- animation loop ----------
  useEffect(() => {
    if (!metrics) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let previous = performance.now();
    let prevX = motion.current.x;
    let prevV = 0;
    let ax = 0;
    let gustId = 0;
    let gustStart = 0;
    let nextGust = performance.now() + (beatAt('wall') + 6) * 1000;
    splits.current.clear();

    const { vw, vh, cardW, cardH, cellW, cellH } = metrics;
    const pad = metrics.small ? 12 : 24;
    const bandHalf = cellW / 2;

    const partColumn = (cache: Map<number, Parting | null>, c: number, x: number, y: number): Parting | null => {
      const cached = cache.get(c);
      if (cached !== undefined) return cached;
      const area = zone.current;
      const strength = motion.current.part;
      let result: Parting | null = null;
      if (area && strength > 0.004) {
        const left = vw / 2 - area.halfWidth - pad;
        const right = vw / 2 + area.halfWidth + pad;
        const top = vh / 2 + area.top - pad;
        const bottom = vh / 2 + area.bottom + pad;
        const middle = (c + 0.5) * cellW + x;
        const distance = Math.max(0, middle - bandHalf - right, left - (middle + bandHalf));
        const near = Math.max(0, 1 - distance / (cellW * 0.6));
        if (near > 0) {
          let above = splits.current.get(c);
          if (above === undefined) {
            const split = (top + bottom) / 2 - y;
            above = Math.floor(split / cellH) - 2;
            while (place(metrics, c, above + 1).bodyTop + cardH / 2 < split) above++;
            splits.current.set(c, above);
          }
          const upper = place(metrics, c, above);
          const lower = place(metrics, c, above + 1);
          const open = near * near * (3 - 2 * near) * strength;
          const limit = bottom - top + cardH;
          result = {
            above,
            open,
            up: Math.min(limit, Math.max(0, upper.bodyTop + cardH + y - top)) * open,
            down: Math.min(limit, Math.max(0, bottom - (lower.bodyTop + y))) * open,
          };
        }
      }
      if (!result) splits.current.delete(c);
      cache.set(c, result);
      return result;
    };

    const tick = (now: number) => {
      const s = motion.current;
      const dtMs = Math.min(48, now - previous);
      const dt = dtMs / 1000;
      previous = now;
      const fromX = s.x;
      const fromY = s.y;

      if (!paused) {
        if (s.glide) {
          const g = s.glide;
          const t = Math.min(1, (now - g.t0) / g.ms);
          const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          s.x = s.targetX = g.fx + (g.tx - g.fx) * e;
          s.y = s.targetY = g.fy + (g.ty - g.fy) * e;
          s.vx = s.vy = 0;
          s.lastInput = now;
          if (t >= 1) {
            s.glide = null;
            arrive(g.key);
          }
        } else if (!s.dragging) {
          s.targetX += s.vx * dtMs;
          s.targetY += s.vy * dtMs;
          const decay = Math.exp(-dtMs / 320);
          s.vx *= decay;
          s.vy *= decay;
        }
        const coasting = Math.hypot(s.vx, s.vy) > 0.03;
        const busy = s.dragging || coasting || now - s.lastInput < IDLE_MS;
        if (busy !== s.scrolling) {
          s.scrolling = busy;
          onScrollingChange(busy);
        }
        if (!busy && !s.hovering && now > s.holdUntil && !reduced) s.targetX += DRIFT_X * dt;
        if (!s.glide) {
          const ease = reduced || !busy ? 1 : 1 - Math.exp(-dtMs / 70);
          s.x += (s.targetX - s.x) * ease;
          s.y += (s.targetY - s.y) * ease;
        }
        const want = busy ? 0 : 1;
        s.part += (want - s.part) * (reduced ? 1 : 1 - Math.exp(-dtMs / (busy ? 110 : 280)));
        if (!busy && !reduced && now > nextGust) {
          gustId++;
          gustStart = now;
          nextGust = now + BREEZE_EVERY_MS[0] + Math.random() * (BREEZE_EVERY_MS[1] - BREEZE_EVERY_MS[0]);
        }
      }

      if (layerRef.current) layerRef.current.style.transform = `translate3d(${s.x}px, ${s.y}px, 0)`;

      // the wall's horizontal acceleration is what sets the lanyards swinging
      const v = (s.x - prevX) / Math.max(dt, 0.001);
      prevX = s.x;
      ax = ax * 0.55 + ((v - prevV) / Math.max(dt, 0.001)) * 0.45;
      prevV = v;

      const speed = Math.hypot(s.x - fromX, s.y - fromY) / Math.max(1, dtMs);
      const hotCard = hot.current && !s.dragging ? hot.current.card : null;
      const cache = new Map<number, Parting | null>();

      for (const card of cards.current.values()) {
        const parting = partColumn(cache, card.col, s.x, s.y);
        const shift = parting ? (card.row <= parting.above ? -parting.up : parting.down) : 0;
        const sx = card.cx + s.x;
        const sy = card.cy + s.y + shift;

        // ---- appear: drop in on the lanyard ----
        const fast = speed > 0.7;
        const margin = fast ? 140 : 0;
        const onScreen =
          sx + cardW / 2 > -margin && sx - cardW / 2 < vw + margin && sy + cardH / 2 > -margin && sy - cardH / 2 < vh + margin;
        if (onScreen !== card.shown) {
          card.shown = onScreen;
          const el = card.drop;
          if (!onScreen) {
            delete el.dataset.state;
          } else {
            const opening = now < dropAt.current + 900;
            if (reduced || (fast && !opening)) {
              el.dataset.state = 'show';
            } else if (opening) {
              const d = Math.hypot((sx - vw / 2) / vw, (sy - vh / 2) / vh);
              const rate = getIntro().rate;
              const delay = Math.max(0, dropAt.current - now) / 1000 + (d * 1.4 + seeded(card.key, 3) * 0.25) * rate;
              el.style.setProperty('--dur', `${(1.25 * Math.max(rate, 0.55)).toFixed(2)}s`);
              el.style.setProperty('--d', `${delay.toFixed(2)}s`);
              el.style.setProperty('--fall', `${-Math.round(sy + cardH / 2 + metrics.rh + 60)}px`);
              el.style.setProperty('--spin', `${((seeded(card.key, 4) - 0.5) * 24).toFixed(1)}deg`);
              el.dataset.state = 'drop';
              card.kickAt = now + delay * 1000 + 780;
              card.kick = (seeded(card.key, 9) - 0.5) * 120;
              decodeText(card.nameEl, card.name, delay * 1000 + 300);
            } else {
              el.style.setProperty('--d', `${(seeded(card.key, 5) * 0.08).toFixed(2)}s`);
              el.dataset.state = 'pop';
              card.kickAt = now + 380;
              card.kick = (seeded(card.key, 6) - 0.5) * 50;
            }
          }
        }

        // ---- physics: swing, twist, breeze and making room ----
        if (!reduced) {
          if (card.kickAt && now > card.kickAt) {
            card.om += card.kick;
            card.yom += card.kick * 1.3;
            card.kickAt = 0;
          }
          if (gustId && card.gust !== gustId && now - gustStart > (sx / vw) * 1100) {
            card.gust = gustId;
            card.om += 34 + seeded(card.key + gustId, 2) * 30;
            card.yom += 60 + seeded(card.key + gustId, 3) * 70;
          }
          card.om += (-SWING.k * card.th - SWING.c * card.om - ax * SWING.drive) * dt;
          card.th = Math.max(-SWING.max, Math.min(SWING.max, card.th + card.om * dt));
          card.yom += (-TWIST.k * card.yaw - TWIST.c * card.yom + card.om * TWIST.coupling - ax * 0.006) * dt;
          card.yaw = Math.max(-TWIST.max, Math.min(TWIST.max, card.yaw + card.yom * dt));

          let lean = 0;
          if (hotCard && hotCard !== card) {
            const dx = card.cx - hotCard.cx;
            const dy = card.cy + shift - (hotCard.cy + hotCard.shift);
            if (Math.abs(dy) < cellH * 0.75 && Math.abs(dx) < cellW * 1.7) lean = Math.sign(dx || 1) * cardW * 0.26 * (1 - Math.abs(dx) / (cellW * 1.7));
          }
          card.ov += ((lean - card.ox) * 170 - card.ov * 20) * dt;
          card.ox += card.ov * dt;
        }

        const breeze = reduced ? 0 : Math.sin(now / 1100 + seeded(card.key, 7) * 6.28) * 0.7;
        card.shift = shift;
        // only touch the DOM when something visibly moved; off-screen cards are skipped entirely
        if (!card.shown) continue;
        const well = `translate3d(${card.ox.toFixed(1)}px, ${shift.toFixed(1)}px, 0)`;
        if (well !== card.wellT) card.well.style.transform = card.wellT = well;
        const pend = Math.abs(card.yaw) < 0.25
          ? `rotate(${(card.th + breeze).toFixed(1)}deg)`
          : `rotate(${(card.th + breeze).toFixed(1)}deg) rotateY(${card.yaw.toFixed(0)}deg)`;
        if (pend !== card.pendT) card.pend.style.transform = card.pendT = pend;
        // Every strap reaches exactly to what is above it: the card above, or the badge's lower edge.
        let strap = cellH - cardH + STRAP_TUCK;
        if (parting) {
          const above = card.row - 1 <= parting.above ? -parting.up : parting.down;
          strap += shift - above;
          const area = zone.current;
          // the first card below the badge, directly under it, hangs from the badge instead of crossing it
          if (area && card.row === parting.above + 1 && Math.abs(sx + card.ox - vw / 2) < area.halfWidth) {
            const toBadge = sy - cardH / 2 - (vh / 2 + area.bottom);
            strap += (Math.max(0, toBadge) - strap) * Math.min(1, parting.open * 1.5);
          }
        }
        strap = Math.max(0, Math.round(strap));
        if (strap !== card.strap) card.ribbon.style.height = `${(card.strap = strap)}px`;
      }

      if (!paused) {
        const next = visibleRange(metrics, s.x, s.y);
        const key = `${next.c0},${next.c1},${next.r0},${next.r1}`;
        if (key !== s.rangeKey) {
          s.rangeKey = key;
          setRange(next);
        }
      }
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metrics, paused, onScrollingChange]);

  // ---------- the opening scene was skipped: show everything in its final place ----------
  const intro = useIntro();
  useEffect(() => {
    if (!intro.skipped) return;
    dropAt.current = -Infinity;
    for (const card of cards.current.values()) {
      if (card.drop.dataset.state !== 'drop') continue;
      card.drop.dataset.state = 'show';
      card.kickAt = 0;
      finishDecode(card.nameEl, card.name);
    }
  }, [intro.skipped]);

  // ---------- find a classmate ----------
  const foundTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const arrive = (key: string) => {
    setFound(key);
    motion.current.holdUntil = performance.now() + FOUND_MS;
    setFlipped((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    requestAnimationFrame(() => {
      const card = cards.current.get(key);
      if (!card) return;
      card.om += 70;
      card.yom += 120;
      decodeText(card.nameEl, card.name);
      card.button.focus({ preventScroll: true });
    });
    clearTimeout(foundTimer.current);
    foundTimer.current = setTimeout(() => setFound(null), FOUND_MS);
  };

  useImperativeHandle(
    ref,
    () => ({
      find(reg: string) {
        const index = photos.findIndex((p) => p.reg === reg);
        if (index < 0 || !metrics) return false;
        const s = motion.current;
        const { vw, vh, cellW, cellH, cardW, cardH, small } = metrics;
        const cc = Math.floor((-s.x + vw / 2) / cellW);
        const rr = Math.floor((-s.y + vh / 2) / cellH);
        let best: { c: number; r: number; d: number; sx: number; sy: number } | null = null;
        for (let c = cc - 40; c <= cc + 40; c++)
          for (let r = rr - 4; r <= rr + 4; r++) {
            if (mod(c + r * step, n) !== index) continue;
            const p = place(metrics, c, r);
            const sx = p.left + cardW / 2 + s.x;
            const sy = p.bodyTop + cardH / 2 + s.y;
            const d = Math.hypot(sx - vw / 2, sy - vh / 2);
            if (!best || d < best.d) best = { c, r, d, sx, sy };
          }
        if (!best) return false;
        // land beside the class badge, never behind it
        const tx = small ? vw / 2 : best.sx < vw / 2 ? vw * 0.14 : vw * 0.86;
        const ty = small ? cardH / 2 + 70 : vh * 0.55;
        setHot(null);
        setFound(null);
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        s.glide = { t0: performance.now(), ms: reduced ? 1 : 1100, fx: s.x, fy: s.y, tx: s.x + tx - best.sx, ty: s.y + ty - best.sy, key: `${best.c}:${best.r}` };
        return true;
      },
    }),
    [photos, metrics, n, step, setHot],
  );

  // ---------- wheel / trackpad and arrow keys ----------
  useEffect(() => {
    if (paused) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // leave pinch-zoom alone
      if ((e.target as Element).closest?.('input, textarea')) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight : 1;
      const sideways = e.shiftKey && !e.deltaX;
      nudge(-(sideways ? e.deltaY : e.deltaX) * unit, sideways ? 0 : -e.deltaY * unit);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input, textarea')) return;
      const delta: Record<string, [number, number]> = { ArrowLeft: [220, 0], ArrowRight: [-220, 0], ArrowUp: [0, 220], ArrowDown: [0, -220] };
      if (!delta[e.key]) return;
      e.preventDefault();
      nudge(...delta[e.key]);
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
    };
  }, [paused, nudge]);

  // ---------- cards: flip on click, open on a second click or tap ----------
  const press = useCallback(
    (key: string, index: number, e: React.MouseEvent<HTMLButtonElement>) => {
      if (motion.current.moved) return;
      const now = performance.now();
      const second = e.detail >= 2 || (lastTap.current.key === key && now - lastTap.current.t < 330);
      lastTap.current = { t: now, key };
      setFlipped((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
      const card = cards.current.get(key);
      if (card) card.om += 25;
      // a double click flips twice (back where it started) and opens the card
      if (second) onOpen(index);
    },
    [onOpen],
  );

  const keyOpen = useCallback(
    (index: number, e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === 'o' || e.key === 'O') {
        e.preventDefault();
        onOpen(index);
      }
    },
    [onOpen],
  );

  // Bring a card reached with the Tab key onto the screen.
  const focusCard = useCallback(
    (e: React.FocusEvent<HTMLButtonElement>) => {
      if (!e.currentTarget.matches(':focus-visible')) return;
      const box = e.currentTarget.getBoundingClientRect();
      const dx = box.left < 0 ? 40 - box.left : box.right > window.innerWidth ? window.innerWidth - 40 - box.right : 0;
      const dy = box.top < 0 ? 40 - box.top : box.bottom > window.innerHeight ? window.innerHeight - 40 - box.bottom : 0;
      if (dx || dy) nudge(dx, dy);
    },
    [nudge],
  );

  const endDrag = (e: React.PointerEvent) => {
    const s = motion.current;
    if (!s.pointer || e.pointerId !== s.pointer.id) return;
    if (performance.now() - s.pointer.t > 80) s.vx = s.vy = 0;
    if (s.dragging) s.lastInput = performance.now();
    s.pointer = null;
    s.dragging = false;
    rootRef.current?.removeAttribute('data-dragging');
  };

  const items: React.ReactNode[] = [];
  if (metrics && range && n) {
    for (let r = range.r0; r <= range.r1; r++) {
      for (let c = range.c0; c <= range.c1; c++) {
        const index = mod(c + r * step, n);
        const spot = place(metrics, c, r);
        items.push(
          <Card
            key={spot.key}
            cellKey={spot.key}
            col={c}
            row={r}
            photo={photos[index]}
            index={index}
            left={spot.left}
            top={spot.top}
            metrics={metrics}
            flipped={flipped.has(spot.key)}
            found={found === spot.key}
            seen={seen.current.has(spot.key)}
            register={register}
            onPress={press}
            onKeyOpen={keyOpen}
            onFocus={focusCard}
          />,
        );
      }
    }
  }

  return (
    <div
      ref={rootRef}
      className={styles.wall}
      data-finding={found !== null}
      role="region"
      aria-label="Wall of classmates' ID cards. Scroll, drag or use the arrow keys to explore. Press Enter on a card to flip it, or O to open it."
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || paused) return;
        const s = motion.current;
        s.pointer = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, t: performance.now() };
        s.moved = false;
        s.vx = s.vy = 0;
      }}
      onPointerMove={(e) => {
        const s = motion.current;
        const p = s.pointer;
        if (p && e.pointerId === p.id) {
          if (!s.dragging) {
            if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < DRAG_THRESHOLD) return;
            s.dragging = s.moved = true;
            e.currentTarget.setPointerCapture(p.id);
            e.currentTarget.setAttribute('data-dragging', '');
            setHot(null);
          }
          const now = performance.now();
          const dt = Math.max(8, now - p.t);
          const dx = e.clientX - p.x;
          const dy = e.clientY - p.y;
          s.vx = s.vx * 0.4 + (dx / dt) * 0.6;
          s.vy = s.vy * 0.4 + (dy / dt) * 0.6;
          p.x = e.clientX;
          p.y = e.clientY;
          p.t = now;
          nudge(dx, dy);
          return;
        }
        if (e.pointerType !== 'mouse') return;
        // hover: lift and tilt the card toward the pointer; brushing past nudges its swing
        const key = (e.target as Element).closest?.('[data-cell]')?.getAttribute('data-cell');
        const card = key ? cards.current.get(key) ?? null : null;
        setHot(card);
        s.hovering = !!card;
        if (!card) return;
        card.om += Math.max(-30, Math.min(30, e.movementX * 0.9));
        const box = card.tilt.getBoundingClientRect();
        const px = (e.clientX - box.left) / box.width;
        const py = (e.clientY - box.top) / box.height;
        card.tilt.style.setProperty('--rx', `${((0.5 - py) * 20).toFixed(1)}deg`);
        card.tilt.style.setProperty('--ry', `${((px - 0.5) * 26).toFixed(1)}deg`);
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'mouse') return;
        motion.current.hovering = false;
        setHot(null);
      }}
    >
      <div ref={layerRef} className={styles.layer}>
        {items}
      </div>
    </div>
  );
});

interface CardProps {
  cellKey: string;
  col: number;
  row: number;
  photo: Photo;
  index: number;
  left: number;
  top: number;
  metrics: Metrics;
  flipped: boolean;
  found: boolean;
  seen: boolean;
  register: Register;
  onPress: (key: string, index: number, e: React.MouseEvent<HTMLButtonElement>) => void;
  onKeyOpen: (index: number, e: React.KeyboardEvent<HTMLButtonElement>) => void;
  onFocus: (e: React.FocusEvent<HTMLButtonElement>) => void;
}

const Card = memo(function Card(props: CardProps) {
  const { cellKey, col, row, photo, index, left, top, metrics, flipped, found, seen, register, onPress, onKeyOpen, onFocus } = props;
  const { cardW, cardH, rh, cellH } = metrics;
  const itemRef = useRef<HTMLDivElement>(null);
  const wellRef = useRef<HTMLDivElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const pendRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const name = (photo.name ?? photo.placeholderLabel ?? '').toUpperCase();

  useLayoutEffect(() => {
    const item = itemRef.current!;
    return register({
      key: cellKey,
      col,
      row,
      name,
      cx: left + cardW / 2,
      cy: top + rh + cardH / 2,
      item,
      well: wellRef.current!,
      drop: dropRef.current!,
      pend: pendRef.current!,
      ribbon: item.querySelector('[data-ribbon]') as HTMLElement,
      strap: 0,
      card: item.querySelector('[data-idcard]') as HTMLElement,
      tilt: item.querySelector('[data-tilt]') as HTMLElement,
      nameEl: item.querySelector('[data-name]') as HTMLElement,
      button: buttonRef.current!,
      shown: false,
      shift: 0,
      th: 0,
      om: 0,
      yaw: 0,
      yom: 0,
      ox: 0,
      ov: 0,
      gust: 0,
      kickAt: 0,
      kick: 0,
      wellT: '',
      pendT: '',
    });
  }, [register, cellKey, col, row, name, left, top, cardW, cardH, rh]);

  // upper rows paint over lower ones, so a lanyard rising from below passes behind the card above it
  const style = {
    left,
    top,
    zIndex: 100000 - row,
    '--cw': `${cardW}px`,
    '--rh': `${rh}px`,
    '--strap': `${cellH - cardH + STRAP_TUCK}px`,
  } as CSSProperties;

  return (
    <div ref={itemRef} className={styles.item} style={style} data-cell={cellKey} data-found={found}>
      <div ref={wellRef} className={styles.well}>
        <div ref={dropRef} className={styles.drop}>
          <div ref={pendRef} className={styles.pend}>
            <span className={styles.lanyard} aria-hidden>
              <i className={styles.ribbon} data-ribbon="" />
              <i className={styles.clip} />
            </span>
            <div className={styles.body}>
              <IdCard photo={photo} widthPx={cardW} flipped={flipped} found={found} seen={seen} />
              <button
                ref={buttonRef}
                type="button"
                className={styles.press}
                aria-label={`${photo.name ?? photo.placeholderLabel}, ${photo.reg ?? ''}. ${flipped ? 'Showing the back.' : ''} Enter flips, O opens.`}
                aria-pressed={flipped}
                onClick={(e) => onPress(cellKey, index, e)}
                onKeyDown={(e) => onKeyOpen(index, e)}
                onFocus={onFocus}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
