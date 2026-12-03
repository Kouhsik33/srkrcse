# CSE-D Memory Wall

A single full-screen memory page for SRKR CSE-D (2023–2027): a wall of classmates' college ID cards on lanyards,
the class badge at the centre, and the group photos along the bottom. It opens with a short scene of the campus
gate. Built with Next.js 15, React 19 and Motion, exported as a static site on Cloudflare, with a small Worker and D1
database for the signature shirts.

## Run locally

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # static site in out/
```

## Photos

Photos are resized once, ahead of time, into WebP files in `public/media/`. The originals stay in
`media-source/` and `zzzz/`, which are never published.

**Portraits** (`NAME - REG`, e.g. `KOUSHIK - T8`), from the shared Google Drive folder:

```bash
npm run photos           # download new ones, resize, record face positions, update data/portraits.json
```

Files with other names are ignored. The folder must stay viewable by "anyone with the link". HEIC and PDF
files are converted with macOS `sips`, and face detection uses macOS Vision, so run this on a Mac.

**Group photos** (1–5 wide photos): put the originals in `media-source/group/`, then:

```bash
npm run photos:build     # resize to 800, 1200 and 1800 px WebP and update data/group.json
```

Photos are shown in file-name order.

**Captions and crop positions** go in `data/photo-details.ts`. If a portrait's face is cropped badly, set its
`focus` there by registration number.

After changing photos, run `npm run build` and redeploy.

## Settings

- The opening scene's pace is `SLOW_MOTION` in `lib/intro.ts`. Beat timings are in the same file.
- Wall physics (swing, twist, breeze) and the drop-in are at the top of `components/IdWall.tsx`.
- The badge and gate are `components/CentralTitle.tsx` and `components/GateIntro.tsx`.

## Signature shirts

Every classmate has a virtual T-shirt: a honeycomb of the class on the front (built from the portraits, with the
owner in the middle and everyone else shuffled per shirt), and their name and register number on the back.
Classmates sign in with their name and a 4-digit PIN, draw their signature once, and leave a message on any other
shirt. Two leaderboards count signatures received and given.

- Shared layout rules: `lib/shirt/geometry.ts` (used by both the browser and the server).
- Honeycomb: `lib/shirt/honeycomb.ts`. Screens: `components/shirts/`. API: `worker/index.ts`.
- Admin page: `/admin`. Set or reset PINs, change the class code, preview any shirt, erase messages or a whole shirt,
  remove a signature, pause or remove a classmate, set the closing date, check print sharpness, download print files.
  A class code saved there replaces the `CLASS_CODE` secret.

### One-time setup on Cloudflare

1. Cloudflare dashboard → **Storage & Databases → D1 → Create database**, named `srkr-cse-d`.
2. Copy its **Database ID** into `wrangler.jsonc` in place of `PASTE-YOUR-D1-DATABASE-ID`, then commit and push.
   The tables are created automatically on the first request.
3. Workers & Pages → **srkr-cse-d → Settings → Variables and Secrets**, add two **Secrets**:
   - `CLASS_CODE`: the code classmates need to sign in (share it in the class group).
   - `ADMIN_KEY`: a long password for `/admin`. Without it the admin page stays locked.

Until step 2 is done, deploys fail, because the Worker has no database to attach to.

### Trying it locally

```bash
printf 'CLASS_CODE=cse-d\nADMIN_KEY=test-admin\n' > .dev.vars   # local only, ignored by git
npm run preview      # builds, then serves site + API at http://localhost:8787 with a local database
```

`npm run dev` still works for the wall itself; shirts there show "Signing opens soon", because the API only runs
under `npm run preview` (or set `NEXT_PUBLIC_API_BASE=http://localhost:8787` while `npm run preview` runs).

### Printing

On `/admin`, open a classmate's **Preview**; **Download … print file** saves the side being shown at print size: 12 × 16 in at 300 dpi
(3600 × 4800 px, transparent background), for DTG or DTF printing on white shirts. The print check lists photos that
would look soft at that size.

## Deploying

The site is built to plain files (`output: 'export'`) in `out/`. Cloudflare serves them, and sends only `/api/*` to
the Worker. Cache and security headers are in `public/_headers`.

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Environment variable | `NODE_VERSION` = `20` |

The site is also marked as not to be indexed by search engines.
