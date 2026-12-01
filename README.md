# CSE-D Memory Wall

A single full-screen memory page for SRKR CSE-D (2023–2027): a wall of classmates' college ID cards on lanyards,
the class badge at the centre, and the group photos along the bottom. It opens with a short scene of the campus
gate. Built with Next.js 15, React 19 and Motion, exported as a static site for Cloudflare Pages.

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

## Deploying

The site is built to plain files (`output: 'export'`), so it runs on Cloudflare Pages without a server.
Cache and security headers are in `public/_headers`.

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Build output directory | `out` |
| Environment variable | `NODE_VERSION` = `20` |

The site is also marked as not to be indexed by search engines.
