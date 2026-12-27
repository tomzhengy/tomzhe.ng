# trips.tomzhe.ng

Hand drawn layer for the departures boards. The boards themselves (pages, fare data and the
`/api/fares` and `/api/bookmarks` endpoints) are hosted on ChatGPT Sites, not in this repo.
Colors, fonts and layout stay with the site; this only changes how things are drawn.

- `sketch/sketch.css`: crayon underlines, markers, main button and drawing placement
- `sketch/sketch.js`: `SketchIcon` and `CrayonDrawing`
- `sketch/art/`: rendered drawings, 2x and 3x, light and dark
- `draw.cjs`: the crayon renderer. Needs Playwright. `node trips/draw.cjs` rebuilds the art
- `preview.ts`: `bun trips/preview.ts` shows the live site with these files on top, read only

## Install

1. Serve `sketch/` at `/sketch/`.
2. In both `index.html` and `august/index.html`, add this as the last line of `<head>`:
   `<link rel="stylesheet" href="/sketch/sketch.css">`
3. In both, add this as the last line of `<body>`:
   `<script src="/sketch/sketch.js"></script>`
