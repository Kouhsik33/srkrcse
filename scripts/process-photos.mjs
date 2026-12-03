/**
 * Turns media-source/portraits/ into small web images in public/media/portraits/
 * and writes data/portraits.json. Metadata (including GPS location) is stripped.
 * Unchanged photos are skipped, so it is quick to re-run.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { parsePortraitName, sniff } from './shared.mjs';

const SRC = path.resolve('media-source/portraits');
const OUT = path.resolve('public/media/portraits');
const MANIFEST = path.resolve('data/portraits.json');
const WIDTHS = [240, 480, 960, 1440];
const VERSION = 'v1'; // bump to regenerate every image
const run = promisify(execFile);

/** sharp can't read iPhone HEIC or PDF files; macOS `sips` can. */
async function readable(file, buf, tmp) {
  const type = sniff(buf);
  if (type !== 'heic' && type !== 'pdf') return buf;
  const out = path.join(tmp, `${path.basename(file)}.png`);
  const resize = type === 'pdf' ? ['--resampleWidth', '1440'] : [];
  await run('sips', ['-s', 'format', 'png', ...resize, file, '--out', out]);
  const converted = await fs.readFile(out);
  // a photo saved as a PDF sits on a white page: cut those margins off
  if (type !== 'pdf') return converted;
  // two steps, because sharp trims before it flattens and the page margins are transparent
  const onWhite = await sharp(converted).flatten({ background: '#ffffff' }).png().toBuffer();
  return sharp(onWhite).trim({ background: '#ffffff', threshold: 12 }).png().toBuffer();
}

await fs.mkdir(OUT, { recursive: true });
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'cse-photos-'));
const files = (await fs.readdir(SRC)).filter((f) => !f.startsWith('.')).sort();
const manifest = [];
const keep = new Set();
const problems = [];
const seen = new Map();

for (const file of files) {
  const parsed = parsePortraitName(file);
  if (!parsed) {
    problems.push(`ignored (name is not "NAME - REG"): ${file}`);
    continue;
  }
  if (seen.has(parsed.reg)) {
    problems.push(`ignored (registration ${parsed.reg} already used by ${seen.get(parsed.reg)}): ${file}`);
    continue;
  }
  try {
    const full = path.join(SRC, file);
    const original = await fs.readFile(full);
    const recipe = sniff(original) === 'pdf' ? `${VERSION}-trim2` : VERSION;
    const hash = createHash('sha1').update(recipe).update(original).digest('hex').slice(0, 8);
    const input = await readable(full, original, tmp);
    const upright = await sharp(input).rotate().flatten({ background: '#ffffff' }).raw().toBuffer({ resolveWithObject: true });
    const { width, height } = upright.info;
    const widths = [...new Set(WIDTHS.map((w) => Math.min(w, width)))];
    const base = `${parsed.reg.toLowerCase()}-${hash}`;

    for (const w of widths) {
      const name = `${base}-${w}.webp`;
      keep.add(name);
      const target = path.join(OUT, name);
      if (await fs.stat(target).then(() => true, () => false)) continue;
      await sharp(upright.data, { raw: upright.info }).resize({ width: w }).webp({ quality: 78 }).toFile(target);
    }
    const tiny = await sharp(upright.data, { raw: upright.info }).resize({ width: 16 }).webp({ quality: 40 }).toBuffer();

    seen.set(parsed.reg, file);
    manifest.push({ ...parsed, base, widths, width, height, blur: `data:image/webp;base64,${tiny.toString('base64')}` });
  } catch (err) {
    problems.push(`could not process ${file}: ${err.message}`);
  }
}

// Face positions let the site crop every portrait around the face (macOS only; skipped elsewhere).
try {
  const files = manifest.map((m) => path.join(OUT, `${m.base}-${m.widths[Math.min(1, m.widths.length - 1)]}.webp`));
  const { stdout } = await run('swift', [path.resolve('scripts/detect-faces.swift'), ...files], { maxBuffer: 1 << 24 });
  const byFile = new Map(stdout.trim().split('\n').map((line) => line.split('\t')));
  for (const [i, m] of manifest.entries()) {
    const boxes = (byFile.get(files[i]) || '').split(';').filter(Boolean).map((b) => b.split(',').map(Number));
    if (!boxes.length) { problems.push(`no face found in ${m.reg}; it will use the default crop`); continue; }
    m.face = boxes.sort((a, b) => b[2] * b[3] - a[2] * a[3])[0].map((v) => Math.round(v * 1000) / 1000);
  }
} catch (err) {
  problems.push(`face detection skipped (${err.code ?? err.message})`);
}

for (const file of await fs.readdir(OUT)) if (!keep.has(file)) await fs.rm(path.join(OUT, file));
manifest.sort((a, b) => a.reg.localeCompare(b.reg, undefined, { numeric: true }));
await fs.writeFile(MANIFEST, `${JSON.stringify(manifest, null, 1)}\n`);
await fs.rm(tmp, { recursive: true, force: true });

console.log(`Processed ${manifest.length} portraits.`);
if (problems.length) console.warn(problems.map((p) => `  ! ${p}`).join('\n'));
