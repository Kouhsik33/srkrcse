/** `NAME - REG` (e.g. `SAI KIRAN - R0`). Anything else is ignored. */
export const NAME_PATTERN = /^\s*([\p{L}][\p{L} .']*?)\s*-\s*([A-Z]\d{1,2})\s*$/u;

export const stripImageExt = (s) => s.replace(/\.(jpe?g|png|webp|heic|heif|avif|pdf)\s*$/i, '');

export function parsePortraitName(fileOrTitle) {
  const match = NAME_PATTERN.exec(stripImageExt(fileOrTitle));
  if (!match) return null;
  const name = match[1]
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/(^|[ .'])\p{L}/gu, (c) => c.toUpperCase());
  return { name, reg: match[2] };
}

/** File type from the first bytes — Drive names and MIME types can't be trusted. */
export function sniff(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.subarray(0, 4).toString('latin1') === '\x89PNG') return 'png';
  if (buf.subarray(0, 4).toString('latin1') === '%PDF') return 'pdf';
  if (buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') {
    return /^(avif|avis)/.test(buf.subarray(8, 12).toString('latin1')) ? 'avif' : 'heic';
  }
  return null;
}
