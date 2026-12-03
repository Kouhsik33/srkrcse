/**
 * The class honeycomb printed on the front of each shirt: the owner's photo across the
 * middle hexagons, every other classmate in a hexagon of their own, in an order shuffled
 * per shirt. It is worked out from the class list each time, so adding or changing a photo
 * updates every shirt without anyone touching a design file.
 */
import { HONEYCOMB, type Rect } from './geometry';

export interface HivePerson {
  reg: string;
  width: number;
  height: number;
  face?: [number, number, number, number];
}

/** Part of a photo to show, as shares of its width and height. */
export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HiveCell {
  /** Centre of the hexagon, in shirt units. */
  cx: number;
  cy: number;
}

export interface Hive {
  /** Hexagon radius (centre to corner) in shirt units. */
  r: number;
  middle: { cells: HiveCell[]; box: Rect; crop: Crop; reg: string };
  ring: { cell: HiveCell; box: Rect; crop: Crop; reg: string }[];
}

/** The middle photo uses between these many hexagons; outside that, the grid changes size. */
const MIDDLE_MIN = 10;
const MIDDLE_MAX = 18;
const MIDDLE_IDEAL = 14;
/** How much of a hexagon's height a face fills: classmates close up, the owner from the waist. */
const RING_FACE = 0.42;
const MIDDLE_FACE = 0.16;

function hash(text: string, salt: number) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/** Same order every time for the same shirt, different on every shirt. */
function shuffle<T extends { reg: string }>(list: T[], seed: string) {
  return list
    .map((item) => ({ item, key: hash(`${seed}:${item.reg}`, 7) }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.item);
}

function pickGrid(slots: number) {
  const target = HONEYCOMB.w / HONEYCOMB.h;
  let best = { cols: 9, rows: 8, score: Infinity };
  for (let cols = 5; cols <= 16; cols++) {
    for (let rows = 4; rows <= 16; rows++) {
      const middle = cols * rows - slots;
      if (middle < MIDDLE_MIN || middle > MIDDLE_MAX) continue;
      const aspect = (1.5 * (cols - 1) + 2) / (Math.sqrt(3) * (rows + 0.5));
      const score = Math.abs(middle - MIDDLE_IDEAL) + Math.abs(aspect - target) * 25;
      if (score < best.score) best = { cols, rows, score };
    }
  }
  return best;
}

/** Part of a photo, at the given shape, with the face centred and filling `faceShare` of the height. */
export function faceCrop(p: HivePerson, aspect: number, faceShare: number): Crop {
  // no face found: assume one in the upper middle, as in most portraits
  const [fx, fy, fw, fh] = p.face ?? [0.35, 0.18, 0.3, 0.24];
  // work in pixels of the photo, then return shares
  let ch = Math.min(p.height, (fh * p.height) / faceShare);
  let cw = ch * aspect;
  if (cw > p.width) {
    cw = p.width;
    ch = cw / aspect;
  }
  const left = Math.max(0, Math.min(p.width - cw, (fx + fw / 2) * p.width - cw / 2));
  const top = Math.max(0, Math.min(p.height - ch, (fy + fh / 2) * p.height - ch * 0.4));
  return { x: left / p.width, y: top / p.height, w: cw / p.width, h: ch / p.height };
}

export function buildHive(ownerReg: string, people: HivePerson[]): Hive | null {
  const owner = people.find((p) => p.reg === ownerReg);
  if (!owner) return null;
  const others = shuffle(
    people.filter((p) => p.reg !== ownerReg),
    ownerReg,
  );
  const { cols, rows } = pickGrid(others.length);

  // flat-topped hexagons in columns, every other column half a row lower, scaled to fit the area
  const unitW = 1.5 * (cols - 1) + 2;
  const unitH = Math.sqrt(3) * (rows + 0.5);
  const r = Math.min(HONEYCOMB.w / unitW, HONEYCOMB.h / unitH);
  const hh = Math.sqrt(3) * r;
  const ox = HONEYCOMB.x + (HONEYCOMB.w - unitW * r) / 2;
  const oy = HONEYCOMB.y + (HONEYCOMB.h - unitH * r) / 2;
  const cells: HiveCell[] = [];
  for (let c = 0; c < cols; c++)
    for (let k = 0; k < rows; k++) cells.push({ cx: ox + r + 1.5 * r * c, cy: oy + hh / 2 + hh * k + (c % 2 ? hh / 2 : 0) });

  // the cells nearest the centre merge into the owner's photo
  const mx = HONEYCOMB.x + HONEYCOMB.w / 2;
  const my = HONEYCOMB.y + HONEYCOMB.h / 2;
  const byDistance = [...cells].sort(
    (a, b) => Math.hypot((a.cx - mx) * 0.9, a.cy - my) - Math.hypot((b.cx - mx) * 0.9, b.cy - my),
  );
  const middleCells = byDistance.slice(0, cells.length - others.length);
  const ringCells = byDistance.slice(cells.length - others.length).sort((a, b) => a.cy - b.cy || a.cx - b.cx);

  const xs = middleCells.flatMap((c) => [c.cx - r, c.cx + r]);
  const ys = middleCells.flatMap((c) => [c.cy - hh / 2, c.cy + hh / 2]);
  const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  const cellBox = (c: HiveCell): Rect => ({ x: c.cx - r, y: c.cy - hh / 2, w: 2 * r, h: hh });

  return {
    r,
    middle: { cells: middleCells, box, crop: faceCrop(owner, box.w / box.h, MIDDLE_FACE), reg: owner.reg },
    ring: ringCells.map((cell, i) => ({
      cell,
      box: cellBox(cell),
      crop: faceCrop(others[i], 2 / Math.sqrt(3), RING_FACE),
      reg: others[i].reg,
    })),
  };
}

/** Corner points of a flat-topped hexagon, for an SVG polygon. */
export function hexPoints(c: HiveCell, r: number) {
  return [0, 60, 120, 180, 240, 300]
    .map((d) => {
      const a = (d * Math.PI) / 180;
      return `${(c.cx + r * Math.cos(a)).toFixed(2)},${(c.cy + r * Math.sin(a)).toFixed(2)}`;
    })
    .join(' ');
}

/** Where to draw a whole photo so that its `crop` exactly fills `box`. */
export function placeImage(box: Rect, crop: Crop) {
  const w = box.w / crop.w;
  const h = box.h / crop.h;
  return { x: box.x - crop.x * w, y: box.y - crop.y * h, w, h };
}
