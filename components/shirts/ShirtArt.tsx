'use client';

import { memo, useMemo } from 'react';
import type { ShirtEntry } from '@/lib/shirt/api';
import { SHIRT_FONTS } from '@/lib/shirt/fonts';
import { LINE_HEIGHT, NAME_BLOCK, PRINT, TEXT_SHARE, entrySize, type FontKey, type Placement, type Side, type Signature } from '@/lib/shirt/geometry';
import { buildHive, hexPoints, placeImage, type HivePerson } from '@/lib/shirt/honeycomb';
import { TEXT_PAD } from '@/lib/shirt/text';

/** Where the printable area sits on the drawn shirt (shirt drawing is 500 × 560). */
export const SHIRT_VIEW = { w: 500, h: 560 } as const;
export const PRINT_AT = { x: 130, y: 110 } as const;
const SHIRT_PATH = 'M150 40 L200 26 Q250 74 300 26 L350 40 L480 112 L440 196 L388 170 L388 548 L112 548 L112 170 L60 196 L20 112 Z';

export interface ShirtPerson extends HivePerson {
  name: string;
  /** Photo URL for a hexagon, and a larger one for the middle. */
  small: string;
  large: string;
}

export interface DrawnEntry extends Placement {
  key: string;
  font: FontKey;
  ink: string;
  lines: string[];
  size: number;
  sig: Signature | null;
  hidden?: boolean;
}

/** One classmate's message and signature, drawn inside its box. */
export const EntryGlyph = memo(function EntryGlyph({ e, outline }: { e: DrawnEntry; outline?: 'ok' | 'bad' | 'hidden' | 'picked' }) {
  const { w, h } = entrySize(e.scale);
  const textH = e.lines.length ? h * TEXT_SHARE : 0;
  const block = e.lines.length * e.size * LINE_HEIGHT;
  const top = (textH - block) / 2;
  const sigH = (h - textH) * 0.92;
  const sigW = e.sig ? Math.min(w - TEXT_PAD * 2, (e.sig.w / 100) * sigH) : 0;
  const f = SHIRT_FONTS[e.font];
  return (
    <g transform={`translate(${e.x + w / 2} ${e.y + h / 2}) rotate(${e.rot}) translate(${-w / 2} ${-h / 2})`} opacity={e.hidden ? 0.35 : 1}>
      {outline && (
        <rect
          x={-1}
          y={-1}
          width={w + 2}
          height={h + 2}
          rx={1.5}
          fill={outline === 'bad' ? 'rgba(224,72,72,0.14)' : outline === 'hidden' ? 'none' : 'rgba(201,164,106,0.16)'}
          stroke={outline === 'bad' ? '#e04848' : outline === 'hidden' ? '#8a8f99' : '#c9a46a'}
          strokeWidth={0.5}
          strokeDasharray="2 1.2"
        />
      )}
      {e.lines.map((line, i) => (
        <text
          key={i}
          x={w / 2}
          y={top + e.size * (0.82 + i * LINE_HEIGHT)}
          fontSize={e.size}
          fontFamily={f.family}
          fontWeight={f.weight}
          textAnchor="middle"
          fill={e.ink}
        >
          {line}
        </text>
      ))}
      {e.sig && (
        <svg
          x={e.lines.length ? w - TEXT_PAD - sigW : (w - sigW) / 2}
          y={textH + (h - textH - sigH) / 2}
          width={sigW}
          height={sigH}
          viewBox={`0 0 ${e.sig.w} 100`}
          preserveAspectRatio="xMidYMid meet"
          overflow="visible"
        >
          <path d={e.sig.d} fill="none" stroke={e.ink} strokeWidth={(0.45 * 100) / sigH} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </g>
  );
});

export function toDrawn(e: ShirtEntry): DrawnEntry | null {
  if (!e.font || !e.ink || !e.lines || e.size === undefined) return null;
  return { key: `e${e.id}`, side: e.side, x: e.x, y: e.y, scale: e.scale, rot: e.rot, font: e.font, ink: e.ink, lines: e.lines, size: e.size, sig: e.sig ?? null, hidden: e.hidden };
}

interface PrintProps {
  side: Side;
  owner: ShirtPerson;
  people: ShirtPerson[];
  idPrefix: string;
  /** Use the large photo in every hexagon (print files). */
  sharp?: boolean;
}

/** What gets printed on one side, in print units (240 × 320): the honeycomb or the name block. */
export const PrintBase = memo(function PrintBase({ side, owner, people, idPrefix, sharp }: PrintProps) {
  const hive = useMemo(() => (side === 'front' ? buildHive(owner.reg, people) : null), [side, owner.reg, people]);
  const byReg = useMemo(() => new Map(people.map((p) => [p.reg, p])), [people]);
  if (side === 'back') {
    const name = owner.name.toUpperCase();
    const size = Math.min(30, (NAME_BLOCK.w * 0.92) / (name.length * 0.7));
    return (
      <g>
        <text x={PRINT.w / 2} y={NAME_BLOCK.y + 34} textAnchor="middle" fontSize={size} fontWeight={800} letterSpacing={size * 0.08} fill="#1b2130" style={{ fontFamily: 'var(--font-sans), Arial, sans-serif' }}>
          {name}
        </text>
        <text x={PRINT.w / 2} y={NAME_BLOCK.y + 82} textAnchor="middle" fontSize={46} fontWeight={700} fill="#8c2f39" style={{ fontFamily: 'ui-monospace, Menlo, monospace' }}>
          {owner.reg}
        </text>
      </g>
    );
  }
  if (!hive) return null;
  const mid = placeImage(hive.middle.box, hive.middle.crop);
  return (
    <g>
      <defs>
        <clipPath id={`${idPrefix}-mid`}>
          {hive.middle.cells.map((c, i) => (
            <polygon key={i} points={hexPoints(c, hive.r * 1.02)} />
          ))}
        </clipPath>
        {hive.ring.map((cell, i) => (
          <clipPath key={i} id={`${idPrefix}-c${i}`}>
            <polygon points={hexPoints(cell.cell, hive.r * 0.93)} />
          </clipPath>
        ))}
      </defs>
      <image href={owner.large} x={mid.x} y={mid.y} width={mid.w} height={mid.h} clipPath={`url(#${idPrefix}-mid)`} preserveAspectRatio="none" />
      {hive.ring.map((cell, i) => {
        const p = byReg.get(cell.reg)!;
        const at = placeImage(cell.box, cell.crop);
        return (
          <image
            key={cell.reg}
            href={sharp ? p.large : p.small}
            x={at.x}
            y={at.y}
            width={at.w}
            height={at.h}
            clipPath={`url(#${idPrefix}-c${i})`}
            preserveAspectRatio="none"
          />
        );
      })}
    </g>
  );
});

export const SHIRT_OUTLINE = SHIRT_PATH;
