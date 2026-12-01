import type { Photo } from './types';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface Crop {
  /** Image size and offset, in % of the frame, for an absolutely positioned <img>. */
  width: number;
  height: number;
  left: number;
  top: number;
  /** Image width ÷ frame width, to pick the right file size. */
  scale: number;
}

/**
 * Crops a photo into a frame of the given aspect ratio so the face lands at a consistent
 * size, about 40% of the way down. Falls back to the photo's `focus` when no face is known.
 */
export function faceCrop(
  photo: Photo,
  frameAspect: number,
  { faceShare = 0.3, anchor = 0.42, maxZoom = 2.8 } = {},
): Crop {
  const ratio = (photo.width ?? 4) / (photo.height ?? 5);
  let cw = 1;
  let ch = 1;
  if (ratio > frameAspect) cw = frameAspect / ratio;
  else ch = ratio / frameAspect;

  let left: number;
  let top: number;
  if (photo.face) {
    const [fx, fy, fw, fh] = photo.face;
    const zoom = clamp(faceShare / (fh / ch), 1, maxZoom);
    cw /= zoom;
    ch /= zoom;
    left = clamp(fx + fw / 2 - cw / 2, 0, 1 - cw);
    top = clamp(fy + fh / 2 - anchor * ch, 0, 1 - ch);
  } else {
    const [px, py] = (photo.focus ?? '50% 25%').split(/\s+/).map((v) => parseFloat(v) / 100);
    left = (1 - cw) * (Number.isFinite(px) ? px : 0.5);
    top = (1 - ch) * (Number.isFinite(py) ? py : 0.25);
  }
  return { width: 100 / cw, height: 100 / ch, left: (-left / cw) * 100, top: (-top / ch) * 100, scale: 1 / cw };
}
