// crayon renderer: bend the points, press each line three times, then let the paper show through.
// everything is seeded, so a rebuild gives the same drawings. run with: node trips/draw.cjs
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const out = path.join(__dirname, 'sketch/art');

// colors come from the site: ink, focus and the price movement tones.
const light = { line: '#252529', ink: '#252529', white: '#f8f8f9', navy: '#203d72', blue: '#adcbff', rust: '#914423', peach: '#f0b197' };
const dark = { ...light, line: '#efefec', white: '#efefec', navy: '#5f86c9', rust: '#c4683f' };

const oval = (x, y, a, b = a) => `M${x - a} ${y}a${a} ${b} 0 1 0 ${a * 2} 0a${a} ${b} 0 1 0 ${-a * 2} 0Z`;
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
// accents are masks. css gives them the current color.
const K = '#000';
const jobs = [
  ...Object.entries({ plane, suitcase, signpost }).flatMap(([name, make], i) =>
    [['', light], ['-dark', dark]].map(([tail, c]) => ({ name: name + tail, w: 260, h: 190, seed: 11 + i * 17, shapes: make(c) }))),
  { name: 'stroke', w: 180, h: 12, seed: 5, bend: 1.6, shapes: [['M5 7C44 4 84 8 116 5S160 6 175 5', null, K, 5]] },
  { name: 'bar', w: 10, h: 72, seed: 8, bend: 1.6, shapes: [['M5 4C4 22 6 44 5 68', null, K, 4.6]] },
  { name: 'dot', w: 12, h: 12, seed: 3, bend: 1, grain: 0, shapes: [[oval(6, 6, 3), K, K, 2.4]] },
  { name: 'button', w: 380, h: 44, seed: 21, bend: 2, grain: 0.5, shapes: [['M5 5C100 3 280 4 375 4C377 16 376 30 375 40C260 41 120 40 5 40C3 28 4 16 5 5Z', K, K, 4]] },
];

function render({ w, h, seed, shapes, bend = 4.5, grain = 1 }, scale) {
  const hash = (x, y, s) => {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1103515245);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const ease = (t) => t * t * (3 - 2 * t);
  const noise = (x, y, s) => {
    const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j);
    const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const canvas = Object.assign(document.createElement('canvas'), { width: w * scale, height: h * scale });
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  g.lineCap = g.lineJoin = 'round';
  const tool = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const sample = (d) => d.match(/M[^M]*/g).map((part) => {
    tool.setAttribute('d', part);
    const size = tool.getTotalLength(), n = Math.ceil(size / 1.5);
    return Array.from({ length: n + 1 }, (_, i) => {
      const { x, y } = tool.getPointAtLength((size * i) / n);
      return [x + (noise(x / 26, y / 26, seed) - 0.5) * bend, y + (noise(x / 26, y / 26, seed + 1) - 0.5) * bend];
    });
  });
  const press = (points, color, width, s) => {
    g.strokeStyle = color;
    for (let pass = 0; pass < 3; pass++) {
      const q = s + pass * 9, off = width * 0.38;
      const at = ([x, y]) => [x + (noise(x / 13, y / 13, q) - 0.5) * off * 2, y + (noise(x / 13, y / 13, q + 1) - 0.5) * off * 2];
      for (let i = 1; i < points.length; i++) {
        g.lineWidth = width * (0.46 + 0.5 * noise(i / 9, pass, q + 2));
        g.beginPath();
        g.moveTo(...at(points[i - 1]));
        g.lineTo(...at(points[i]));
        g.stroke();
      }
    }
  };
  shapes.forEach(([d, fill, line, width, scribble], n) => {
    const lines = sample(d);
    if (fill) {
      const shape = new Path2D();
      for (const points of lines) points.forEach((p, i) => (i ? shape.lineTo(...p) : shape.moveTo(...p)));
      g.save();
      g.fillStyle = fill;
      if (scribble) {
        g.globalAlpha = 0.72;
        g.fill(shape);
        g.globalAlpha = 1;
        g.clip(shape);
        const slope = Math.tan((-38 * Math.PI) / 180);
        for (let y = 0, i = 0; y < h + w; y += 7, i++) {
          const row = Array.from({ length: 60 }, (_, k) => [(w * k) / 59, y + ((w * k) / 59) * slope]);
          press(row, fill, 4.6, seed + 200 + i);
        }
      } else g.fill(shape);
      g.restore();
    }
    if (line) lines.forEach((points, i) => press(points, line, width, seed + 40 + n * 31 + i * 7));
  });
  if (grain) {
    const data = g.getImageData(0, 0, canvas.width, canvas.height);
    for (let py = 0; py < canvas.height; py++) for (let px = 0; px < canvas.width; px++) {
      const x = px / scale, y = py / scale;
      const v = noise(x * 1.1 + y * 0.5, y * 1.1 - x * 0.5, seed + 90) * 0.62 + noise(x * 2.1, y * 2.1, seed + 91) * 0.38;
      const patch = noise(x / 18, y / 18, seed + 92) * 0.1;
      const cut = Math.min(1, Math.max(0, (v + patch - 0.74) * 9)) * 0.8 * grain;
      data.data[(py * canvas.width + px) * 4 + 3] *= 1 - cut;
    }
    g.putImageData(data, 0, 0);
  }
  return canvas.toDataURL('image/png').split(',')[1];
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const tab = await browser.newPage();
  for (const job of jobs) for (const scale of [2, 3]) {
    const png = await tab.evaluate(`(${render})(${JSON.stringify(job)}, ${scale})`);
    fs.writeFileSync(path.join(out, `${job.name}@${scale}x.png`), Buffer.from(png, 'base64'));
  }
  await browser.close();
})();
