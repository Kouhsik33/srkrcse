import { Caveat, Gurajada, Kalam, Patrick_Hand } from 'next/font/google';
import type { FontKey } from './geometry';

// Only the shirt screens import this file, so these fonts load when a shirt is opened, not with the wall.
const caveat = Caveat({ subsets: ['latin'], weight: ['600'], display: 'swap', preload: false });
const kalam = Kalam({ subsets: ['latin', 'devanagari'], weight: ['400'], display: 'swap', preload: false });
const patrick = Patrick_Hand({ subsets: ['latin'], weight: ['400'], display: 'swap', preload: false });
const gurajada = Gurajada({ subsets: ['latin', 'telugu'], weight: ['400'], display: 'swap', preload: false });

export const SHIRT_FONTS: Record<FontKey, { family: string; weight: number; label: string; sample: string }> = {
  caveat: { family: caveat.style.fontFamily, weight: 600, label: 'Handwriting', sample: 'Aa' },
  kalam: { family: kalam.style.fontFamily, weight: 400, label: 'Marker, Hindi too', sample: 'Aa' },
  patrick: { family: patrick.style.fontFamily, weight: 400, label: 'Neat print', sample: 'Aa' },
  gurajada: { family: gurajada.style.fontFamily, weight: 400, label: 'Telugu', sample: 'అ' },
};

/** Waits until a font can be measured, so wrapped lines match what is drawn. */
export async function fontReady(key: FontKey, text: string) {
  const f = SHIRT_FONTS[key];
  try {
    await document.fonts.load(`${f.weight} 20px ${f.family}`, text || 'Aa');
  } catch {
    // measuring with the fallback font is still close enough to be readable
  }
}
