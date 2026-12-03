'use client';

import { LINE_HEIGHT, MAX_FONT, MAX_LINES, MIN_FONT, TEXT_SHARE, entrySize, type EntryText, type FontKey } from './geometry';
import { SHIRT_FONTS } from './fonts';

/** Side padding inside an entry, in shirt units. */
export const TEXT_PAD = 1.2;

let ctx: CanvasRenderingContext2D | null = null;

function wrap(words: string[], width: number, measure: (s: string) => number) {
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    // a single word wider than the box is split across lines
    if (measure(word) <= width) line = word;
    else {
      let part = '';
      for (const ch of Array.from(word)) {
        if (measure(part + ch) > width && part) {
          lines.push(part);
          part = ch;
        } else part += ch;
      }
      line = part;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Wraps a message to fit its entry at the largest size that fits, never below the size that
 * stays readable in print. Returns null when it cannot fit; the writer then shortens it or
 * makes the entry bigger.
 */
export function layoutText(text: string, font: FontKey, scale: number): EntryText | null {
  const clean = text.replace(/\s+/g, ' ').trim();
  const { w, h } = entrySize(scale);
  if (!clean) return { text: '', lines: [], size: MIN_FONT };
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return null;
  const f = SHIRT_FONTS[font];
  const words = clean.split(' ');
  const width = w - TEXT_PAD * 2;
  const height = h * TEXT_SHARE;
  // measure at 100 px and scale, which is steadier than measuring tiny sizes directly
  ctx.font = `${f.weight} 100px ${f.family}`;
  const at = (size: number) => (s: string) => (ctx!.measureText(s).width * size) / 100;
  for (let size = MAX_FONT; size >= MIN_FONT - 1e-6; size -= 0.1) {
    const lines = wrap(words, width, at(size));
    if (lines.length <= MAX_LINES && lines.length * size * LINE_HEIGHT <= height) return { text: clean, lines, size: Math.max(size, MIN_FONT) };
  }
  return null;
}
