/**
 * Downloads new portraits from the shared Google Drive folder into media-source/portraits/.
 * Only files named `NAME - REG` are taken. The folder must be viewable by "anyone with the link".
 *
 *   npm run photos:sync              download files not seen before
 *   npm run photos:sync -- --force   download everything again (use after replacing a file in place)
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { parsePortraitName, sniff, stripImageExt } from './shared.mjs';

const FOLDER_ID =
  process.env.DRIVE_PORTRAITS_FOLDER ??
  '12VXdTN66hQlMcc5zENoZi-tI2vUUGjF-jH7PTsBsHtey-uAT7A7CQrhs-4J7SqTZEkR_2_Zd';
const OUT = path.resolve('media-source/portraits');
const STATE = path.resolve('media-source/.drive-portraits.json');
const force = process.argv.includes('--force');

const decode = (s) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

async function listFolder() {
  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${FOLDER_ID}`);
  if (!res.ok) throw new Error(`Could not read the Drive folder (HTTP ${res.status}). Is it shared by link?`);
  const html = await res.text();
  const entries = html.split('<div class="flip-entry" id="entry-').slice(1).map((part) => ({
    id: /^[\w-]+/.exec(part)?.[0],
    isFile: part.includes('/file/d/'),
    title: decode(/class="flip-entry-title">([^<]*)</.exec(part)?.[1] ?? ''),
  }));
  if (!entries.length) throw new Error('No files found. Check the folder is still shared by link.');
  return entries;
}

async function download(id) {
  const res = await fetch(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

await fs.mkdir(OUT, { recursive: true });
const state = await fs.readFile(STATE, 'utf8').then(JSON.parse, () => ({}));
const entries = await listFolder();
const ignored = [];
const failed = [];
const queue = [];

for (const entry of entries) {
  const parsed = entry.isFile && parsePortraitName(entry.title);
  if (!parsed) {
    ignored.push(entry.title);
    continue;
  }
  const known = state[entry.id];
  const present = known && (await fs.stat(path.join(OUT, known)).then(() => true, () => false));
  if (force || !present || stripImageExt(known) !== stripImageExt(entry.title).trim()) queue.push(entry);
}

let done = 0;
async function worker() {
  for (let entry; (entry = queue.shift()); ) {
    try {
      const data = await download(entry.id);
      const type = sniff(data);
      if (!type) throw new Error('not an image (sharing may be restricted)');
      const file = `${stripImageExt(entry.title).trim()}.${type}`;
      if (state[entry.id]) await fs.rm(path.join(OUT, state[entry.id]), { force: true });
      await fs.writeFile(path.join(OUT, file), data);
      state[entry.id] = file;
      done++;
      console.log(`  + ${file}`);
    } catch (err) {
      failed.push(`${entry.title}: ${err.message}`);
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));

// Remove local copies of files that were deleted from Drive.
const live = new Set(entries.map((e) => e.id));
for (const [id, file] of Object.entries(state)) {
  if (live.has(id)) continue;
  await fs.rm(path.join(OUT, file), { force: true });
  delete state[id];
  console.log(`  - ${file} (removed from Drive)`);
}

await fs.writeFile(STATE, JSON.stringify(state, null, 2));
console.log(`Downloaded ${done}. Ignored (not "NAME - REG"): ${ignored.join(', ') || 'none'}`);
if (failed.length) {
  console.error(`Failed:\n  ${failed.join('\n  ')}`);
  process.exitCode = 1;
}
