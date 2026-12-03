// Draws the college logo sizes, the tab icon and the lanyard print from media-source/logo.png.
// Run with `node scripts/make-brand.mjs`. Files under /media are cached for a year: bump V after changing a design.
import fs from 'node:fs/promises';
import sharp from 'sharp';

const V = 'v4';
const LOGO = 'media-source/logo.png';
const OUT = 'public/media/brand';
const clear = { r: 0, g: 0, b: 0, alpha: 0 };

await fs.mkdir(OUT, { recursive: true });
await sharp(LOGO).resize({ width: 240 }).webp({ quality: 90 }).toFile(`${OUT}/logo-${V}.webp`);
await sharp(LOGO).resize(192, 192, { fit: 'contain', background: clear }).png().toFile('app/icon.png');

// A print is drawn lying flat (40 units across the strap), then turned so it reads from top to bottom.
const SCALE = 3;
// the logo is turned the other way first, so that it ends up upright on the hanging strap
const mark = await sharp(LOGO).resize(34 * SCALE, 34 * SCALE, { fit: 'contain', background: clear }).rotate(-90).png().toBuffer();
const tile = `<rect width="40" height="40" fill="#f4f2ec"/>`;
const stripes = (x) =>
  [0, 15].map((d) => `<path d="M${x + d + 13} 0h8l-13 40h-8z" fill="#fff" opacity=".45"/>`).join('');
/** One piece of lettering, cut to its inked width, so that spacing comes from real measurements. */
async function word(text, size, style = '') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${1000 * SCALE}" height="${40 * SCALE}" viewBox="0 0 1000 40">
    <text x="10" y="${20 + size * 0.36}" font-family="Arial, Helvetica" font-size="${size}" ${style} fill="#fff">${text}</text></svg>`;
  const full = await sharp(Buffer.from(svg)).png().toBuffer();
  // trim the sides only: keeping the full height keeps every word on the same baseline
  const { info } = await sharp(full).trim().toBuffer({ resolveWithObject: true });
  const box = { left: -info.trimOffsetLeft, top: 0, width: info.width, height: 40 * SCALE };
  return { input: await sharp(full).extract(box).png().toBuffer(), width: info.width };
}

// every strap carries the full printed sequence, as on the real lanyard
const words = [
  await word('SRKR', 25, 'font-weight="800" font-style="italic"'),
  await word('ENGINEERING COLLEGE', 22),
  await word('(Autonomous)', 19),
];
const gaps = [16, 8]; // the wider one separates SRKR from the rest
let x = 48 * SCALE;
const placed = words.map((w, i) => {
  const at = { input: w.input, left: x, top: 0 };
  x += w.width + (gaps[i] ?? 0) * SCALE;
  return at;
});
const stripesAt = Math.ceil(x / SCALE) + 10;
const length = stripesAt + 48;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${length * SCALE}" height="${40 * SCALE}" viewBox="0 0 ${length} 40">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#0e6283"/><stop offset=".3" stop-color="#1580a8"/>
    <stop offset=".7" stop-color="#1580a8"/><stop offset="1" stop-color="#0e6283"/>
  </linearGradient></defs>
  <rect width="${length}" height="40" fill="url(#g)"/>${tile}${stripes(stripesAt)}</svg>`;
const flat = await sharp(Buffer.from(svg))
  .composite([{ input: mark, left: 3 * SCALE, top: 3 * SCALE }, ...placed])
  .png()
  .toBuffer();
await sharp(flat).rotate(90).webp({ quality: 90 }).toFile(`${OUT}/strap-full-${V}.webp`);
console.log(`Brand images written. Strap print is ${(length / 40).toFixed(2)} times as long as it is wide.`);
