import { PHOTO_DETAILS } from '@/data/photo-details';
import groupPhotos from '@/data/group.json';
import portraits from '@/data/portraits.json';
import type { Photo, PhotoCategory } from './types';

interface PortraitEntry {
  name: string;
  reg: string;
  base: string;
  widths: number[];
  width: number;
  height: number;
  blur: string;
  face?: [number, number, number, number];
}

const pad = (n: number) => String(n).padStart(2, '0');

interface GroupEntry {
  file: string;
  base: string;
  widths: number[];
  width: number;
  height: number;
  blur: string;
}

/** Group photos come from `npm run photos`, which writes data/group.json. */
function loadGroup(): Photo[] {
  return (groupPhotos as GroupEntry[]).map((g) => {
    const key = `group/${g.file}`;
    const url = (w: number) => `/media/group/${g.base}-${w}.webp`;
    return {
      id: key,
      category: 'group',
      src: url(g.widths[Math.min(1, g.widths.length - 1)]),
      srcSet: g.widths.map((w) => `${url(w)} ${w}w`).join(', '),
      blur: g.blur,
      width: g.width,
      height: g.height,
      ...PHOTO_DETAILS[key],
    };
  });
}

/** Portraits come from `npm run photos`, which writes data/portraits.json. */
function loadPortraits(): Photo[] {
  return (portraits as PortraitEntry[]).map((p) => {
    const url = (w: number) => `/media/portraits/${p.base}-${w}.webp`;
    return {
      id: `portrait-${p.reg}`,
      category: 'individual',
      name: p.name,
      reg: p.reg,
      src: url(p.widths[Math.min(1, p.widths.length - 1)]),
      srcSet: p.widths.map((w) => `${url(w)} ${w}w`).join(', '),
      blur: p.blur,
      width: p.width,
      height: p.height,
      face: p.face,
      ...PHOTO_DETAILS[p.reg],
    };
  });
}

function placeholders(category: PhotoCategory, count: number): Photo[] {
  const label = category === 'group' ? 'Group photo' : 'Portrait';
  return Array.from({ length: count }, (_, i) => ({
    id: `placeholder-${category}-${i + 1}`,
    src: null,
    category,
    placeholderLabel: `${label} ${pad(i + 1)}`,
  }));
}

/** Loads all photos. Falls back to marked placeholders when a category is empty. */
export function getPhotos(): { group: Photo[]; individual: Photo[] } {
  const group = loadGroup();
  const individual = loadPortraits();
  return {
    group: group.length ? group : placeholders('group', 3),
    individual: individual.length ? individual : placeholders('individual', 8),
  };
}
