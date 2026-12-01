# CSE — A Collection of Memories

A single full-screen page: an endless wall of classmates' college ID cards hanging on lanyards (scroll or drag in any
direction), the class badge at its centre, and the group photos along the bottom whenever the wall is at rest.
Click a card to flip it, double-click (or press O) to open it, and use "Find a classmate" to jump to anyone. Built with Next.js 15, React 19 and Motion.

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

## Adding photographs

Drop 1–5 group photos (jpg / png / webp / avif) into `public/images/group/`. They are shown in file-name order,
cropped to 3:2 on the wall and uncropped in the full-size view. Placeholders appear until you add some.

Optional captions and crop positions go in `data/photo-details.ts`. Drift speed, print size variation and the delay before the
group photos return are constants at the top of `components/InfiniteWall.tsx`; spacing is set in its `measure()` function.
The page is statically generated, so re-run `npm run build` after adding photos in production.

## Portraits (from Google Drive)

Add files named `NAME - REG` (e.g. `KOUSHIK - T8`) to the shared Drive folder, then:

```bash
npm run photos          # download new ones, resize, update data/portraits.json
```

Other file names are ignored. The folder must stay viewable by "anyone with the link".
`npm run photos:sync -- --force` re-downloads everything (after replacing a file in place).
HEIC and PDF files are converted with macOS `sips`, so run this on a Mac.
If a face is cropped badly, set its `focus` by registration number in `data/photo-details.ts`.

## ID-card wall

- `components/IdWall.tsx`: the wall, its lanyard physics (swing, twist, breeze, neighbours making room), flipping,
  opening and find. Physics constants are at the top of the file.
- `components/IdCard.tsx`: the card front and back. `components/CentralTitle.tsx`: the opening title and class badge.
- Portraits are cropped around the face automatically; `npm run photos` records face positions using macOS Vision.

## Opening scene

"Through the gate, one last time": the campus gate is shut, the class badge is held to the reader,
it scans green and the gates open onto the wall (about 26 seconds, played at a fifth of normal speed). Any click, tap, key or scroll skips it,
repeat visits see a 1.5-second version, and devices that ask for less motion get a short fade.
Beat timings are in `lib/intro.ts`; the gate is `components/GateIntro.tsx`.

