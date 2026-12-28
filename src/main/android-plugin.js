// Плагины из Libre для Android: API 1 (JavaScript с функцией run), API 2 (описание JSON) и Libre Script.
// Проверки — как в LibrePlugin, LibreLocal, LibreRules и LibreScript. Здесь файл только читается, код не выполняется.
const crypto = require('crypto');

const bad = (t) => { throw new Error(t); };
const label = (s) => typeof s === 'string' && s.trim().length > 0 && s.length <= 48 && !/[\p{Cc}\p{Cf}]/u.test(s);
const color = (o, k) => (/^#[0-9a-f]{6}$/i.test(o?.[k] || '') ? o[k].toLowerCase() : bad(`Цвет ${k} нужен в виде #RRGGBB`));
const obj = (s, what) => { let o; try { o = JSON.parse(s); } catch { bad(`Ошибка в JSON: ${what}`); } return o && typeof o === 'object' && !Array.isArray(o) ? o : bad(`Ошибка в JSON: ${what}`); };
const RULES = ['theme', 'profile', 'motion', 'feed', 'player', 'menu', 'screen', 'tab', 'chat', 'animation', 'layout'];
// чего на компьютере нет: честно пишем об этом перед установкой
const SKIP = { profile: 'цвет профиля', motion: 'анимации', feed: 'сортировка ленты', player: 'вид плеера', tab: 'вкладка внизу', animation: 'анимация экрана', layout: 'порядок блоков профиля' };
const BLOCKS = /^(title|text|stats|events|track|controls|seek|tool|feed|settings|player)$/;

function clean(text) {
  let s = text.replace(/\r\n?/g, '\n').trim().replace(/^\uFEFF/, '').trim();
  if (s.startsWith('```') && s.endsWith('```') && s.indexOf('\n') > 0 && s.indexOf('\n') < s.length - 3) s = s.slice(s.indexOf('\n') + 1, -3).trim();
  return s;
}
function looksLike(text) {
  const s = clean(text);
  if (s.startsWith('libre 1\nname ')) return true;
  if (s.startsWith('{') && s.endsWith('}')) return s.includes('"name"') && !s.includes('"colors"') && /"(api|text|transform|buttons|screen|theme|chat|menu|tab|player|profile|feed)"\s*:/.test(s);
  const end = s.indexOf('\n');
  return s.startsWith('// {') && end > 4 && end <= 2048 && /"api"\s*:\s*1\s*[,}]/.test(s.slice(0, end));
}

function script(s) {
  const lines = s.split('\n');
  if (lines.length < 3 || lines.length > 32 || s.length > 2048) bad('Libre Script: нужны libre 1, название и команды — до 32 строк');
  const out = { ops: [], color: '#4875ce' };
  let name = '';
  lines.slice(1).forEach((raw, i) => {
    const l = raw.trim();
    if (!l) return;
    let m;
    if (l.length > 128 || /[\p{Cc}\p{Cf}]/u.test(l)) bad('Проверьте строку ' + (i + 2));
    if (i === 0 && l.startsWith('name ') && l.length <= 45) name = l.slice(5).trim();
    else if ((m = /^color (#[0-9a-f]{6})$/i.exec(l))) out.color = m[1];
    else if (l.startsWith('text ')) out.ops.push({ kind: 'text', label: l.slice(5) });
    else if (l === 'clock') out.ops.push({ kind: 'clock' });
    else if ((m = /^bar ([1-9]\d{0,4})$/.exec(l))) out.ops.push({ kind: 'bar', arg: +m[1] });
    else if ((m = /^button (add|set|mul|div) (-?\d{1,5}) (.+)$/.exec(l)) && !(m[1] === 'div' && +m[2] === 0)) out.ops.push({ kind: m[1], arg: +m[2], label: m[3] });
    else bad('Проверьте строку ' + (i + 2));
  });
  if (!name || !out.ops.length || out.ops.length > 16) bad('Libre Script: вторая строка — name Название, дальше от 1 до 16 элементов');
  return { name, script: out, source: s };
}

function local(o, draft) {
  for (const k of Object.keys(o)) if (!/^(text|buttons|actions|transform)$/.test(k)) bad('Неизвестное поле ' + k);
  const l = { text: o.text === undefined ? '' : String(o.text), transform: o.transform || '', buttons: o.buttons || [], actions: o.actions || [] };
  if (l.text.length > 4096 || (draft ? !/^(clean|upper|lower|trim)$/.test(l.transform) : o.transform !== undefined)) bad('Проверьте text и transform');
  if (!Array.isArray(l.buttons) || !Array.isArray(l.actions) || l.buttons.length !== l.actions.length || l.buttons.length > 8) bad('Нужно по одному действию на кнопку, до восьми кнопок');
  l.buttons.forEach((b, i) => { if (!label(b) || !/^(inc|dec|reset)$/.test(l.actions[i])) bad('Проверьте кнопку ' + (i + 1)); });
  return l;
}

function rules(o) {
  const r = { skip: [] };
  for (const k of Object.keys(o)) if (!RULES.includes(k) && k !== 'widget') bad('Неизвестная настройка ' + k);
  if (o.theme) r.accent = color(o.theme, 'accent');
  if (o.chat) {
    const n = o.chat.radius ?? 17;
    if (!(n >= 4 && n <= 20)) bad('chat.radius — от 4 до 20');
    r.chat = { incoming: color(o.chat, 'incoming'), outgoing: color(o.chat, 'outgoing'), radius: Math.floor(n), noTail: o.chat.noTail !== false };
  }
  if (o.menu !== undefined) r.menu = label(o.menu) ? o.menu.trim() : bad('Проверьте menu');
  if (o.screen) {
    if (!Array.isArray(o.screen) || !o.screen.length || o.screen.length > 16) bad('В screen нужно от 1 до 16 блоков');
    r.screen = o.screen.map((b) => {
      if (!BLOCKS.test(b?.type || '')) bad('Неизвестный блок ' + b?.type);
      if (b.title !== undefined && !label(b.title)) bad('Проверьте title');
      const text = String(b.text ?? '');
      return text.length > 320 ? bad('Слишком длинный текст') : { type: b.type, title: b.title || '', text };
    });
    if (r.screen.some((b) => b.type === 'stats' || b.type === 'events')) r.skip.push('итоги прослушивания');
  }
  for (const [k, t] of Object.entries(SKIP)) if (o[k] !== undefined) r.skip.push(t);
  return r;
}

function parseAndroid(text) {
  let s = clean(text);
  if (s.length > 16384) bad('Плагин для Android может быть не длиннее 16 384 символов');
  let p;
  if (s.startsWith('libre 1\n')) p = { ...script(s), draft: false, options: [], rules: { skip: [] } };
  else {
    if (s.startsWith('{')) {
      const o = obj(s, 'описание плагина');
      if (o.api !== undefined && o.api !== 2) bad('В описании JSON ожидается "api": 2');
      const head = { api: 1, name: o.name, draft: o.transform !== undefined }, r = {};
      delete o.api; delete o.name;
      for (const k of RULES) if (o[k] !== undefined) { r[k] = o[k]; delete o[k]; }
      s = `// ${JSON.stringify(head)}\n// libre ${JSON.stringify(r)}\n// local ${JSON.stringify(o)}`;
    }
    const lines = s.split('\n');
    const m = obj(lines[0].slice(3), 'первая строка');
    if (m.api !== 1 || !label(m.name)) bad('Проверьте api и name в первой строке');
    const options = m.options ?? [];
    if (!Array.isArray(options) || options.length > 8 || !options.every(label)) bad('options — до восьми подписей');
    const draft = m.draft === true, tail = lines.slice(2).join('\n');
    p = { name: m.name.trim(), draft, options, source: s, rules: rules(lines[1]?.startsWith('// libre ') ? obj(lines[1].slice(9), 'вторая строка') : {}) };
    if (tail.startsWith('// local ')) p.local = lines.length === 3 ? local(obj(lines[2].slice(9), 'описание'), draft) : bad('После локального описания нельзя добавлять код');
    else if (!/\bfunction\s+run\s*\(|\brun\s*=/.test(s)) bad('В плагине нет функции run');
  }
  const allow = [p.draft && 'draft', p.rules.accent && 'theme', p.rules.chat && 'chat', p.rules.screen?.some((b) => /^(track|seek|controls)$/.test(b.type)) && 'music'].filter(Boolean);
  return {
    kind: 'android', id: 'a-' + crypto.createHash('sha1').update(p.name).digest('hex').slice(0, 16), name: p.name, author: '', version: 'из Android',
    about: p.local?.text.replace('{n}', '0').slice(0, 200) || (p.draft ? 'Обрабатывает текст в поле ввода' : 'Инструмент с кнопками'), icon: '🧩',
    allow, options: p.options, draft: p.draft, rules: p.rules, local: p.local || null, script: p.script || null, code: p.source,
  };
}

module.exports = { parseAndroid, looksLike };
