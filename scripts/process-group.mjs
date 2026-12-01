/**
 * Turns media-source/group/ (the group photographs) into web images in public/media/group/
 * at three widths, and writes data/group.json. Metadata (including GPS location) is stripped.
 * Originals stay in media-source/, which is not published.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SRC = path.resolve('media-source/group');
const OUT = path.resolve('public/media/group');
const MANIFEST = path.resolve('data/group.json');
/** Shown on the bottom row (about 360 css px) and in the full-size view (up to ~1800 px). */
const WIDTHS = [800, 1200, 1800];
const VERSION = 'g1'; // bump to regenerate every image
const IMAGE = /\.(jpe?g|png|webp|avif|heic|heif)$/i;

await fs.mkdir(OUT, { recursive: true });
const files = (await fs.readdir(SRC)).filter((f) => IMAGE.test(f) && !f.startsWith('.')).sort((a, b) =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }),
);
const manifest = [];
const keep = new Set();

for (const file of files) {
  const original = await fs.readFile(path.join(SRC, file));
  const hash = createHash('sha1').update(VERSION).update(original).digest('hex').slice(0, 8);
  const base = `${file.replace(IMAGE, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-|-$/g, '')}-${hash}`;
  // rotate() applies the photo's orientation; raw() keeps every resize starting from full quality
  const upright = await sharp(original).rotate().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = upright.info;
  const widths = [...new Set(WIDTHS.map((w) => Math.min(w, width)))];
  for (const w of widths) {
    const name = `${base}-${w}.webp`;
    keep.add(name);
    const target = path.join(OUT, name);
    const exists = await fs.stat(target).then(() => true, () => false);
    if (!exists) await sharp(upright.data, { raw: upright.info }).resize({ width: w }).webp({ quality: 74 }).toFile(target);
  }
  const tiny = await sharp(upright.data, { raw: upright.info }).resize({ width: 16 }).webp({ quality: 40 }).toBuffer();
  manifest.push({ file, base, widths, width, height, blur: `data:image/webp;base64,${tiny.toString('base64')}` });
  console.log(`  ${file}: ${width}x${height} → ${widths.join(', ')} px`);
}

for (const name of await fs.readdir(OUT)) if (!keep.has(name)) await fs.rm(path.join(OUT, name));
await fs.writeFile(MANIFEST, `${JSON.stringify(manifest, null, 1)}\n`);
console.log(`Processed ${manifest.length} group photo(s).`);
