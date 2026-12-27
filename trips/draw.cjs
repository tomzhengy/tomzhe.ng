// the drawings for trips.tomzhe.ng. run with: node trips/draw.cjs
const path = require('node:path');
const { accents, draw, oval } = require('../scripts/crayon.cjs');

// colors come from the site: ink, focus and the price movement tones.
const light = { line: '#252529', ink: '#252529', white: '#f8f8f9', navy: '#203d72', blue: '#adcbff', rust: '#914423', peach: '#f0b197' };
const dark = { ...light, line: '#efefec', white: '#efefec', navy: '#5f86c9', rust: '#c4683f' };

const cloud = (x, y, k) =>
  `M${x} ${y}c${-16 * k} ${-2 * k} ${-14 * k} ${-24 * k} ${6 * k} ${-22 * k}c${2 * k} ${-22 * k} ${34 * k} ${-24 * k} ${40 * k} ${-6 * k}c${16 * k} ${-8 * k} ${34 * k} ${4 * k} ${28 * k} ${16 * k}c${14 * k} ${2 * k} ${12 * k} ${13 * k} 0 ${12 * k}Z`;

// [path, fill, line color, line width, scribble]
const plane = (c) => [
  [cloud(22, 178, 1), c.blue, c.line, 5, true],
  [cloud(176, 56, 0.72), c.white, c.line, 4.5],
  ['M10 132C24 136 36 134 48 128M4 112C18 116 28 114 36 110', null, c.line, 4.5],
  ['M150 92L112 44C108 38 122 36 128 40L190 84Z', c.blue, c.line, 6],
  ['M62 116L38 74C35 68 50 66 55 71L88 104Z', c.rust, c.line, 6],
  ['M58 116C78 100 150 88 200 80C226 76 246 82 248 92C249 104 228 114 204 120C156 132 92 142 70 136C58 132 52 124 58 116Z', c.white, c.line, 6.5],
  ['M214 84C218 92 230 96 246 94', null, c.ink, 4.5],
  [oval(110, 113, 4.5), c.navy, null], [oval(132, 109, 4.5), c.navy, null], [oval(154, 105, 4.5), c.navy, null], [oval(176, 101, 4.5), c.navy, null],
  ['M168 116L118 168C113 174 128 177 135 173L208 114Z', c.navy, c.line, 6, true],
];
const suitcase = (c) => [
  ['M20 176C70 170 190 170 240 176', null, c.line, 4.5],
  ['M62 92L50 28C49 20 54 17 62 17L198 17C206 17 211 20 210 28L198 92Z', c.blue, c.line, 6.5, true],
  ['M76 80L68 35L192 35L184 80Z', c.white, c.ink, 4],
  ['M44 94C90 90 170 90 216 94C221 118 220 146 214 166C160 171 100 171 46 166C40 146 39 118 44 94Z', c.navy, c.line, 6.5],
  ['M106 95C104 118 156 118 154 95', null, c.line, 5.5],
  ['M70 95L72 166M190 95L188 166', null, c.line, 4.5],
  ['M112 134L144 131L147 152L115 155Z', c.peach, c.ink, 4],
];
const signpost = (c) => [
  ['M24 178C70 170 190 170 238 178', null, c.line, 4.5],
  ['M121 16C126 12 134 12 139 16L141 174L119 174Z', c.peach, c.line, 6],
  ['M62 34L188 28L218 50L190 73L64 72C60 58 59 46 62 34Z', c.navy, c.line, 6.5, true],
  ['M200 88L74 84L42 107L72 130L198 128C202 114 203 100 200 88Z', c.white, c.line, 6.5],
  ['M66 180C62 164 70 156 76 150M78 180C80 166 88 162 94 160', null, c.line, 4.5],
];
const jobs = [
  ...Object.entries({ plane, suitcase, signpost }).flatMap(([name, make], i) =>
    [['', light], ['-dark', dark]].map(([tail, c]) => ({ name: name + tail, w: 260, h: 190, seed: 11 + i * 17, shapes: make(c) }))),
  ...Object.values(accents),
];

draw(path.join(__dirname, 'sketch/art'), jobs);
