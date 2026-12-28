// the drawings for tomzhe.ng and health.tomzhe.ng. run with: node scripts/draw-site.cjs
const path = require('node:path');
const { accents, draw, oval } = require('./crayon.cjs');

// colors come from the tokens in app/globals.css.
const light = { line: '#1f1e1d', ink: '#1f1e1d', white: '#faf8f2', clay: '#d97757', blush: '#f0b7a0', blue: '#2688a8', green: '#6f9a6a' };
const dark = { ...light, line: '#f0eee6', white: '#f0eee6' };

const heart = (c) => [
  ['M30 180C80 174 170 174 234 180', null, c.line, 4.5],
  ['M22 78C34 80 44 79 56 76M12 104C24 106 34 105 46 102M24 130C34 132 42 130 52 128', null, c.line, 4.5],
  // back arm and leg
  ['M82 92C68 98 60 110 70 122', null, c.line, 6],
  ['M112 142C100 152 88 154 74 150', null, c.line, 6],
  ['M76 138C70 142 64 154 66 164C74 168 82 164 82 158L84 146Z', c.blue, c.line, 5],
  ['M132 156C104 138 72 110 76 74C80 42 118 36 134 64C150 34 192 42 194 76C196 112 160 140 132 156Z', c.clay, c.line, 6.5],
  ['M81 62C96 54 112 53 126 56C132 60 140 60 146 54C162 50 176 52 189 60L193 75C176 67 162 65 146 70C140 75 130 75 122 70C108 67 92 70 77 78Z', c.white, c.ink, 4.5],
  [oval(132, 92, 4.2, 5), c.ink, null], [oval(164, 91, 4.2, 5), c.ink, null],
  [oval(120, 104, 7, 4.5), c.blush, null], [oval(176, 103, 7, 4.5), c.blush, null],
  ['M142 102C146 108 152 108 156 102', null, c.ink, 4],
  // front arm and leg
  ['M186 104C202 106 210 98 208 84', null, c.line, 6],
  ['M152 144C166 148 176 154 178 164', null, c.line, 6],
  ['M170 162C180 158 188 162 196 168C206 170 210 174 208 180L170 180Z', c.blue, c.line, 5],
];
const tube = (c) => [
  ['M40 178C90 172 180 172 224 178', null, c.line, 4.5],
  ['M84 40L88 144C90 172 130 172 131 144L133 38Z', c.white, c.line, 6],
  ['M87 92C100 86 116 98 131 91L129 144C126 164 94 164 91 144Z', c.clay, null, 0, true],
  ['M88 92C100 86 116 98 130 91', null, c.ink, 4],
  ['M76 28C96 24 120 24 142 27L141 42C120 45 96 45 77 43Z', c.blue, c.line, 6],
  [oval(101, 124, 3.8, 4.6), c.ink, null], [oval(119, 124, 3.8, 4.6), c.ink, null],
  ['M105 134C108 139 112 139 115 134', null, c.ink, 3.6],
  ['M152 88L155 150C158 170 188 168 188 148L190 86Z', c.white, c.line, 6],
  ['M154 122C164 117 178 127 189 120L187 148C184 163 160 163 157 148Z', c.green, null, 0, true],
  ['M154 122C164 117 178 127 189 120', null, c.ink, 4],
  ['M145 78C162 74 180 74 198 77L197 90C180 93 162 93 146 91Z', c.blue, c.line, 6],
];

const jobs = [
  ...Object.entries({ heart, tube }).flatMap(([name, make], i) =>
    [['', light], ['-dark', dark]].map(([tail, c]) => ({ name: name + tail, w: 250, h: 190, seed: 31 + i * 19, shapes: make(c) }))),
  accents.stroke,
  accents.button,
  // link underlines wrap with the text, so they are backgrounds and need real colors
  ...Object.entries({ clay: light.clay, ink: light.ink, paper: dark.line }).map(([name, color]) =>
    ({ ...accents.stroke, name: `stroke-${name}`, shapes: [[accents.stroke.shapes[0][0], null, color, 5]] })),
  { name: 'swatch', w: 24, h: 24, seed: 14, bend: 1.6, grain: 0.5, shapes: [['M4 4.4L20 3.6L20.4 20L3.8 20.4Z', '#000', '#000', 3]] },
];
draw(path.join(__dirname, '../public/sketch'), jobs);
