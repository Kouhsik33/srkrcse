/**
 * Shirt layout, shared by the shirt editor in the browser and the API worker, so both
 * apply exactly the same placement rules.
 *
 * Positions are in "units" of 1/20 inch inside the printable area of one side
 * (12 × 16 in, which is 240 × 320 units). Print files use 300 dpi, so one unit is 15 px.
 */

export const UNITS_PER_INCH = 20;
export const PRINT = { w: 240, h: 320 } as const;
export const PRINT_DPI = 300;

export type Side = 'front' | 'back';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The class honeycomb on the front: 11 in wide, centred, at the top. Nobody writes here. */
export const HONEYCOMB: Rect = { x: 10, y: 0, w: 220, h: 232 };
/** The name and register number across the shoulders on the back. */
export const NAME_BLOCK: Rect = { x: 20, y: 0, w: 200, h: 90 };

export const PROTECTED: Record<Side, Rect> = { front: HONEYCOMB, back: NAME_BLOCK };

/** Largest entry: 2.4 × 1.2 in, so all 58 classmates fit on one shirt. */
export const ENTRY_MAX = { w: 48, h: 24 } as const;
/** Entries can shrink to this share of the largest size. */
export const ENTRY_MIN_SCALE = 0.7;
export const MAX_TILT = 25;
export const MAX_CHARS = 60;
export const MAX_LINES = 5;
/** 9 pt, the smallest message size that is still easy to read on a printed shirt. */
export const MIN_FONT = (9 / 72) * UNITS_PER_INCH;
export const MAX_FONT = (20 / 72) * UNITS_PER_INCH;
/** Share of an entry's height used by the message; the signature takes the rest. */
export const TEXT_SHARE = 0.62;
export const LINE_HEIGHT = 1.12;

/** Inks that print well on a white shirt. */
export const INKS = ['#1f3a93', '#1b2130', '#8c2f39', '#0e6283', '#2e7d4f', '#7a3fa0'] as const;
export const FONTS = ['caveat', 'kalam', 'patrick', 'gurajada'] as const;
export type FontKey = (typeof FONTS)[number];

export interface Placement {
  side: Side;
  x: number;
  y: number;
  /** Size as a share of ENTRY_MAX, from ENTRY_MIN_SCALE to 1. */
  scale: number;
  /** Tilt in degrees. */
  rot: number;
}

export interface EntryStyle {
  font: FontKey;
  ink: string;
}

/** The message as laid out by the writer's browser: wrapped lines at one font size. */
export interface EntryText {
  text: string;
  lines: string[];
  size: number;
}

export type Problem = 'outside' | 'protected' | 'overlap' | null;

export const entrySize = (scale: number) => ({ w: ENTRY_MAX.w * scale, h: ENTRY_MAX.h * scale });

export function corners(p: Placement): [number, number][] {
  const { w, h } = entrySize(p.scale);
  const cx = p.x + w / 2;
  const cy = p.y + h / 2;
  const a = (p.rot * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([u, v]) => [
    cx + (u * w * c) / 2 - (v * h * s) / 2,
    cy + (u * w * s) / 2 + (v * h * c) / 2,
  ]);
}

const rectCorners = (r: Rect): [number, number][] => [
  [r.x, r.y],
  [r.x + r.w, r.y],
  [r.x + r.w, r.y + r.h],
  [r.x, r.y + r.h],
];

/** Separating-axis test for two convex quadrilaterals, with a small gap that also counts as touching. */
function quadsOverlap(a: [number, number][], b: [number, number][], gap = 1) {
  for (const poly of [a, b]) {
    for (let i = 0; i < 2; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[i + 1];
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const nx = -(y2 - y1) / len;
      const ny = (x2 - x1) / len;
      const pa = a.map(([x, y]) => x * nx + y * ny);
      const pb = b.map(([x, y]) => x * nx + y * ny);
      if (Math.max(...pa) + gap <= Math.min(...pb) || Math.max(...pb) + gap <= Math.min(...pa)) return false;
    }
  }
  return true;
}

export function isValidPlacement(p: Placement) {
  return (
    (p.side === 'front' || p.side === 'back') &&
    [p.x, p.y, p.scale, p.rot].every(Number.isFinite) &&
    p.scale >= ENTRY_MIN_SCALE - 1e-6 &&
    p.scale <= 1 + 1e-6 &&
    Math.abs(p.rot) <= MAX_TILT
  );
}

/** What, if anything, stops this entry from being saved where it is. */
export function placementProblem(p: Placement, others: Placement[]): Problem {
  const box = corners(p);
  if (box.some(([x, y]) => x < 0 || y < 0 || x > PRINT.w || y > PRINT.h)) return 'outside';
  if (quadsOverlap(box, rectCorners(PROTECTED[p.side]), 0.5)) return 'protected';
  if (others.some((o) => o.side === p.side && quadsOverlap(box, corners(o)))) return 'overlap';
  return null;
}

/** The nearest spot (to `near`) where the entry fits, shrinking it if the shirt is busy. */
export function findFreeSpot(p: Placement, others: Placement[], near = p): Placement | null {
  for (const scale of [p.scale, 0.85, ENTRY_MIN_SCALE].filter((s, i, all) => s <= p.scale && all.indexOf(s) === i)) {
    for (const side of [p.side, p.side === 'front' ? 'back' : 'front'] as Side[]) {
      let best: Placement | null = null;
      let bestDist = Infinity;
      for (let y = 0; y <= PRINT.h; y += 3) {
        for (let x = 0; x <= PRINT.w; x += 3) {
          const t: Placement = { ...p, side, scale, x, y };
          const d = Math.hypot(x - near.x, y - near.y) + (side === near.side ? 0 : 1000);
          if (d >= bestDist) continue;
          if (!placementProblem(t, others)) {
            best = t;
            bestDist = d;
          }
        }
      }
      if (best) return best;
    }
  }
  return null;
}

/** Checks a message layout sent by a browser before it is stored. */
export function isValidText(t: EntryText) {
  if (typeof t.text !== 'string' || t.text.length > MAX_CHARS) return false;
  if (!Array.isArray(t.lines) || t.lines.length > MAX_LINES || t.lines.some((l) => typeof l !== 'string')) return false;
  // the lines must be the message itself (a long word may be split across lines)
  if (t.lines.join('').replace(/\s+/g, '') !== t.text.replace(/\s+/g, '')) return false;
  return Number.isFinite(t.size) && t.size >= MIN_FONT - 1e-6 && t.size <= MAX_FONT + 1e-6;
}

/** A signature as drawn once: pen strokes as an SVG path in a box `w` wide and 100 high. */
export interface Signature {
  d: string;
  w: number;
}

export function isValidSignature(s: Signature) {
  return (
    typeof s?.d === 'string' &&
    s.d.length > 10 &&
    s.d.length < 40000 &&
    /^[MLQ0-9.\s-]+$/.test(s.d) &&
    Number.isFinite(s.w) &&
    s.w > 10 &&
    s.w <= 1200
  );
}
