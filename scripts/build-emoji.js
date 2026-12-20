// Готовит цветные эмодзи Noto (как на Android) для окна Libre:
// копирует картинки 64×64 в src/renderer/emoji и пишет карту «эмодзи → файл».
// Веб-шрифт Noto Color Emoji в Chromium на Windows рисуется пустым, поэтому — картинки.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'node_modules', 'emoji-datasource-google');
const OUT = path.join(__dirname, '..', 'src', 'renderer', 'emoji');
const data = require(path.join(SRC, 'emoji.json'));

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const map = {};
const key = (unified) => unified.split('-').filter((c) => c.toUpperCase() !== 'FE0F').map((c) => String.fromCodePoint(parseInt(c, 16))).join('');
const add = (e) => {
  if (!e.has_img_google) return;
  const file = e.image.replace(/\.png$/, '');
  const from = path.join(SRC, 'img', 'google', '64', e.image);
  if (!fs.existsSync(from)) return;
  fs.copyFileSync(from, path.join(OUT, e.image));
  map[key(e.unified)] = file;
  if (e.non_qualified) map[key(e.non_qualified)] = file;
};
for (const e of data) {
  add(e);
  for (const v of Object.values(e.skin_variations || {})) add(v);
}
fs.writeFileSync(path.join(OUT, 'map.js'), '// создано scripts/build-emoji.js\nexport default ' + JSON.stringify(map) + ';\n');
fs.copyFileSync(path.join(SRC, 'LICENSE'), path.join(OUT, 'LICENSE-emoji-datasource.txt'));
fs.writeFileSync(path.join(OUT, 'NOTICE.txt'), 'Эмодзи: Noto Emoji (c) Google, лицензия Apache 2.0 — https://github.com/googlefonts/noto-emoji\nНабор и карта: emoji-datasource (MIT) — https://github.com/iamcal/emoji-data\n');
console.log('эмодзи:', Object.keys(map).length, 'ключей,', fs.readdirSync(OUT).length - 3, 'картинок');
