// Форматирование текста, как в Telegram: жирный, курсив, подчёркнутый, зачёркнутый, моноширинный,
// спойлер, блок кода, цитата (и сворачиваемая), ссылка. Горячие клавиши — как в Telegram Desktop.
// В поле ввода форматирование хранится разметкой (**жирный**, __курсив__ …), под полем видно,
// как будет выглядеть сообщение; при отправке разметка превращается в настоящие entities Telegram.
// При изменении своего сообщения и в черновиках entities превращаются обратно в разметку — форматирование не теряется.
import { h, clear, formatted, modal, contextMenu, toast } from './util.js';

const PAIRS = [['**', 'textEntityTypeBold'], ['__', 'textEntityTypeItalic'], ['++', 'textEntityTypeUnderline'], ['~~', 'textEntityTypeStrikethrough'], ['||', 'textEntityTypeSpoiler']];
const MARK_OF = Object.fromEntries(PAIRS.map(([m, t]) => [t, m]));
const ESCAPABLE = '*_+~|`[]\\>';
const URL_RE = /^(https?:\/\/|tg:\/\/|www\.)[^\s]+/i;

// ---------- разметка → formattedText ----------

export function parseMarkup(src) {
  let out = '';
  const ents = [];
  const add = (type, from) => { if (out.length > from) ents.push({ _: 'textEntity', offset: from, length: out.length - from, type }); };

  const inline = (s) => {
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      // \* — символ как есть
      if (ch === '\\' && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) { out += s[i + 1]; i += 2; continue; }
      // ссылки копируем целиком: в них бывают __ и ~~
      if ((i === 0 || /[\s(]/.test(s[i - 1])) && /[htw]/i.test(ch)) {
        const m = URL_RE.exec(s.slice(i));
        if (m) { out += m[0]; i += m[0].length; continue; }
      }
      if (s.startsWith('```', i)) {
        const end = s.indexOf('```', i + 3);
        if (end > i + 3) {
          let body = s.slice(i + 3, end);
          let lang = '';
          const nl = body.indexOf('\n');
          if (nl > 0 && /^[\w+#.-]{1,20}$/.test(body.slice(0, nl))) { lang = body.slice(0, nl); body = body.slice(nl + 1); } else if (nl === 0) body = body.slice(1);
          if (body.endsWith('\n')) body = body.slice(0, -1);
          const from = out.length;
          out += body;
          add(lang ? { _: 'textEntityTypePreCode', language: lang } : { _: 'textEntityTypePre' }, from);
          i = end + 3;
          continue;
        }
      }
      if (ch === '`') {
        const end = s.indexOf('`', i + 1);
        if (end > i + 1 && !s.slice(i + 1, end).includes('\n')) {
          const from = out.length;
          out += s.slice(i + 1, end);
          add({ _: 'textEntityTypeCode' }, from);
          i = end + 1;
          continue;
        }
      }
      // премиум-эмодзи: ![👍](tg://emoji?id=…) — так же, как в Markdown Telegram
      if (ch === '!' && s[i + 1] === '[') {
        const m = /^!\[([^\]\n]{1,16})\]\(tg:\/\/emoji\?id=(\d+)\)/.exec(s.slice(i));
        if (m) {
          const from = out.length;
          out += m[1];
          ents.push({ _: 'textEntity', offset: from, length: out.length - from, type: { _: 'textEntityTypeCustomEmoji', custom_emoji_id: m[2] } });
          i += m[0].length;
          continue;
        }
      }
      if (ch === '[') {
        const close = findClose(s, i + 1, ']');
        if (close > i + 1 && s[close + 1] === '(') {
          const paren = s.indexOf(')', close + 2);
          const url = paren > 0 ? s.slice(close + 2, paren).trim() : '';
          if (url && !/\s/.test(url)) {
            const from = out.length;
            inline(s.slice(i + 1, close));
            const uid = /^tg:\/\/user\?id=(\d+)$/i.exec(url);
            add(uid ? { _: 'textEntityTypeMentionName', user_id: Number(uid[1]) } : { _: 'textEntityTypeTextUrl', url: /^[a-z][\w+.-]*:/i.test(url) ? url : 'https://' + url }, from);
            i = paren + 1;
            continue;
          }
        }
      }
      const pair = PAIRS.find(([m]) => s.startsWith(m, i));
      if (pair) {
        const [m, type] = pair;
        const end = findClose(s, i + m.length, m);
        if (end > i + m.length) {
          const from = out.length;
          inline(s.slice(i + m.length, end));
          add({ _: type }, from);
          i = end + m.length;
          continue;
        }
      }
      out += ch;
      i++;
    }
  };

  // цитаты — строки, начинающиеся с «> » (сворачиваемая — «>> »); блоки кода внутри не трогаем
  const lines = src.split('\n');
  let k = 0;
  while (k < lines.length) {
    const q = /^(>>?)(?: |$)/.exec(lines[k]);
    if (q && !insideCode(lines, k)) {
      const kind = q[1];
      const from = out.length;
      let first = true;
      while (k < lines.length) {
        const m = /^(>>?)(?: |$)/.exec(lines[k]);
        if (!m || m[1] !== kind) break;
        if (!first) out += '\n';
        inline(lines[k].slice(m[0].length));
        first = false;
        k++;
      }
      add({ _: kind === '>>' ? 'textEntityTypeExpandableBlockQuote' : 'textEntityTypeBlockQuote' }, from);
      if (k < lines.length) out += '\n';
      continue;
    }
    // обычные строки до следующей цитаты разбираем вместе: блок ``` может занимать несколько строк
    let j = k;
    while (j < lines.length && !(/^>>?(?: |$)/.test(lines[j]) && !insideCode(lines, j))) j++;
    inline(lines.slice(k, j).join('\n'));
    k = j;
    if (k < lines.length) out += '\n';
  }
  ents.sort((a, b) => a.offset - b.offset || b.length - a.length);
  return { _: 'formattedText', text: out, entities: ents };
}

// закрывающий маркер на том же уровне, с учётом \экранирования
function findClose(s, from, m) {
  for (let i = from; i <= s.length - m.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s.startsWith(m, i)) return i;
  }
  return -1;
}

function insideCode(lines, k) {
  let n = 0;
  for (let i = 0; i < k; i++) n += (lines[i].match(/```/g) || []).length;
  return n % 2 === 1;
}

// ---------- formattedText → разметка (для изменения сообщения и черновиков) ----------

export function toMarkup(ft) {
  const text = ft?.text || '';
  const ents = (ft?.entities || []).filter((e) => e.length > 0);
  if (!ents.length && !/[*_+~|`[\\>]/.test(text)) return text;
  const open = new Map(), close = new Map();
  const push = (map, at, s, order) => { if (!map.has(at)) map.set(at, []); map.get(at).push([order, s]); };
  const quotes = [];
  for (const e of ents) {
    const t = e.type;
    const end = e.offset + e.length;
    let a = null, b = null;
    if (MARK_OF[t._]) a = b = MARK_OF[t._];
    else if (t._ === 'textEntityTypeCode') a = b = '`';
    else if (t._ === 'textEntityTypePre') { a = '```\n'; b = '\n```'; }
    else if (t._ === 'textEntityTypePreCode') { a = '```' + (t.language || '') + '\n'; b = '\n```'; }
    else if (t._ === 'textEntityTypeTextUrl') { a = '['; b = '](' + t.url + ')'; }
    else if (t._ === 'textEntityTypeMentionName') { a = '['; b = '](tg://user?id=' + t.user_id + ')'; }
    else if (t._ === 'textEntityTypeCustomEmoji') { a = '!['; b = '](tg://emoji?id=' + t.custom_emoji_id + ')'; }
    else if (t._ === 'textEntityTypeBlockQuote' || t._ === 'textEntityTypeExpandableBlockQuote') quotes.push(e);
    if (a == null) continue;
    // внешние открываются раньше и закрываются позже
    push(open, e.offset, a, -e.length);
    push(close, end, b, e.length);
  }
  const code = ents.filter((e) => /Code$|Pre$/.test(e.type._) || e.type._ === 'textEntityTypePre');
  const inCode = (i) => code.some((e) => i >= e.offset && i < e.offset + e.length);
  // ссылки в тексте разбор копирует как есть — внутри них ничего не экранируем
  const urls = [];
  for (const m of text.matchAll(/(^|[\s(])((?:https?:\/\/|tg:\/\/|www\.)[^\s]+)/gi)) urls.push([m.index + m[1].length, m.index + m[0].length]);
  const inUrl = (i) => urls.some(([x, y]) => i >= x && i < y);
  const needEscape = (i) => {
    const ch = text[i];
    if (inCode(i) || inUrl(i)) return false;
    if (ch === '\\') return ESCAPABLE.includes(text[i + 1] || '');
    if (ch === '`') return text.indexOf('`', i + 1) > i || text.lastIndexOf('`', i - 1) >= 0;
    if (ch === '[') return text.indexOf('](', i) > i;
    if (ch === '>') return (i === 0 || text[i - 1] === '\n') && /^>?(?: |$|\n)/.test(text.slice(i + 1, i + 3)) && !quotes.some((e) => i >= e.offset && i < e.offset + e.length);
    return '*_+~|'.includes(ch) && (text[i + 1] === ch || text[i - 1] === ch);
  };
  let out = '';
  // цитаты: каждой строке в цитате — префикс «> » («>> » у сворачиваемой); позиции — по исходному тексту
  const qmark = (i) => { const q = quotes.find((e) => i >= e.offset && i < e.offset + e.length); return q ? (q.type._ === 'textEntityTypeExpandableBlockQuote' ? '>> ' : '> ') : ''; };
  for (let i = 0; i <= text.length; i++) {
    if (close.has(i)) out += close.get(i).sort((x, y) => x[0] - y[0]).map((x) => x[1]).join('');
    if (i < text.length && (i === 0 || text[i - 1] === '\n')) out += qmark(i);
    if (open.has(i)) out += open.get(i).sort((x, y) => x[0] - y[0]).map((x) => x[1]).join('');
    if (i === text.length) break;
    const ch = text[i];
    // символы, которые иначе станут разметкой, экранируем
    if (needEscape(i)) out += '\\';
    out += ch;
  }
  return out;
}

// ---------- поле ввода: горячие клавиши, меню, панель, предпросмотр ----------

const ACTIONS = [
  { id: 'bold', label: 'Жирный', keys: 'Ctrl+B', m: '**', show: h.bind(null, 'b', {}, 'Ж') },
  { id: 'italic', label: 'Курсив', keys: 'Ctrl+I', m: '__', show: h.bind(null, 'i', {}, 'К') },
  { id: 'underline', label: 'Подчёркнутый', keys: 'Ctrl+U', m: '++', show: h.bind(null, 'u', {}, 'П') },
  { id: 'strike', label: 'Зачёркнутый', keys: 'Ctrl+Shift+X', m: '~~', show: h.bind(null, 's', {}, 'З') },
  { id: 'mono', label: 'Моноширинный', keys: 'Ctrl+Shift+M', m: '`', show: h.bind(null, 'code', {}, 'M') },
  { id: 'spoiler', label: 'Скрытый (спойлер)', keys: 'Ctrl+Shift+P', m: '||', show: () => h('span', { class: 'fmt-sp' }, '▒') },
  { id: 'quote', label: 'Цитата', keys: 'Ctrl+Shift+.', show: () => h('span', {}, '❝') },
  { id: 'pre', label: 'Блок кода', keys: 'Ctrl+Shift+C', show: () => h('span', {}, '{ }') },
  { id: 'link', label: 'Ссылка', keys: 'Ctrl+K', show: () => h('span', {}, '🔗') },
  { id: 'clear', label: 'Без форматирования', keys: 'Ctrl+Shift+N', show: () => h('span', {}, '⌫') },
];

function keyOf(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const k = e.code;
  if (!e.shiftKey) return k === 'KeyB' ? 'bold' : k === 'KeyI' ? 'italic' : k === 'KeyU' ? 'underline' : k === 'KeyK' ? 'link' : null;
  return k === 'KeyX' ? 'strike' : k === 'KeyM' ? 'mono' : k === 'KeyP' ? 'spoiler' : k === 'Period' ? 'quote' : k === 'KeyC' ? 'pre' : k === 'KeyN' ? 'clear' : null;
}

function changed(input) { input.dispatchEvent(new Event('input', { bubbles: true })); }

function replaceRange(input, a, b, text, selA, selB) {
  input.focus();
  input.setSelectionRange(a, b);
  // execCommand сохраняет Ctrl+Z, как в обычном редактировании
  if (!document.execCommand('insertText', false, text)) input.setRangeText(text, a, b, 'end');
  input.setSelectionRange(selA, selB);
  changed(input);
}

export async function applyFormat(input, id) {
  const v = input.value;
  let a = input.selectionStart ?? v.length, b = input.selectionEnd ?? v.length;
  // выделенные пробелы по краям оставляем снаружи, как Telegram
  while (a < b && /\s/.test(v[a])) a++;
  while (b > a && /\s/.test(v[b - 1])) b--;
  const sel = v.slice(a, b);
  const act = ACTIONS.find((x) => x.id === id);
  if (act?.m) {
    const m = act.m;
    // повторное нажатие снимает форматирование
    if (v.slice(a - m.length, a) === m && v.slice(b, b + m.length) === m) return replaceRange(input, a - m.length, b + m.length, sel, a - m.length, b - m.length);
    if (sel.startsWith(m) && sel.endsWith(m) && sel.length >= m.length * 2) { const inner = sel.slice(m.length, -m.length); return replaceRange(input, a, b, inner, a, a + inner.length); }
    return replaceRange(input, a, b, m + sel + m, a + m.length, b + m.length);
  }
  if (id === 'quote') {
    // целые строки выделения
    const ls = v.lastIndexOf('\n', a - 1) + 1;
    let le = v.indexOf('\n', b);
    if (le < 0) le = v.length;
    const block = v.slice(ls, le);
    const quoted = block.split('\n').every((l) => /^>/.test(l));
    const next = quoted ? block.split('\n').map((l) => l.replace(/^>>? ?/, '')).join('\n') : block.split('\n').map((l) => '> ' + l).join('\n');
    return replaceRange(input, ls, le, next, ls, ls + next.length);
  }
  if (id === 'pre') {
    const wrapped = '```\n' + sel + '\n```';
    return replaceRange(input, a, b, wrapped, a + 4, a + 4 + sel.length);
  }
  if (id === 'clear') {
    const plain = parseMarkup(sel).text;
    return replaceRange(input, a, b, plain, a, a + plain.length);
  }
  if (id === 'link') {
    const isUrl = URL_RE.test(sel);
    const r = await modal({ title: 'Ссылка', fields: [
      { name: 'text', label: 'Текст', value: isUrl ? '' : sel },
      { name: 'url', label: 'Адрес', value: isUrl ? sel : '', placeholder: 'https://…' },
    ], ok: 'Готово' });
    if (!r) { input.focus(); return; }
    const url = r.url.trim();
    const text = r.text.trim() || url;
    if (!url) { toast('Укажите адрес ссылки', 'bad'); input.focus(); return; }
    if (/\s/.test(url)) { toast('В адресе не должно быть пробелов', 'bad'); input.focus(); return; }
    const md = '[' + text.replace(/[[\]]/g, '\\$&') + '](' + url + ')';
    return replaceRange(input, a, b, md, a + md.length, a + md.length);
  }
}

// подключить форматирование к полю ввода; preview — элемент, где показать, как будет выглядеть сообщение
export function attachFormatting(input, { preview = null } = {}) {
  let bar = null;
  const hideBar = () => { bar?.remove(); bar = null; };
  input.addEventListener('keydown', (e) => {
    const id = keyOf(e);
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    hideBar();
    applyFormat(input, id);
  });
  // панель над выделением, как всплывающее меню форматирования в Telegram
  const showBar = () => {
    if (document.activeElement !== input || input.selectionStart === input.selectionEnd) return hideBar();
    if (bar) return;
    bar = h('div', { class: 'fmt-bar', onmousedown: (e) => e.preventDefault() },
      ACTIONS.filter((x) => x.id !== 'clear' && x.id !== 'pre').map((x) => h('button', { type: 'button', title: `${x.label} (${x.keys})`, onclick: () => { hideBar(); applyFormat(input, x.id); } }, x.show())));
    const host = input.closest('#composer, .cm-composer') || input.parentElement;
    host.append(bar);
  };
  input.addEventListener('mouseup', () => setTimeout(showBar, 0));
  input.addEventListener('keyup', (e) => { if (e.shiftKey || e.key === 'Shift' || (e.ctrlKey && e.code === 'KeyA')) showBar(); else if (input.selectionStart === input.selectionEnd) hideBar(); });
  input.addEventListener('blur', hideBar);
  input.addEventListener('input', hideBar);
  // правый щелчок: обычные действия и «Форматирование»
  input.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    hideBar();
    const has = input.selectionStart !== input.selectionEnd;
    contextMenu(e.clientX, e.clientY, [
      has ? { label: 'Вырезать', icon: 'copy', action: () => { input.focus(); document.execCommand('cut'); } } : null,
      has ? { label: 'Копировать', icon: 'copy', action: () => { input.focus(); document.execCommand('copy'); } } : null,
      { label: 'Вставить', icon: 'copy', action: async () => { input.focus(); const t = await navigator.clipboard.readText().catch(() => ''); if (t) document.execCommand('insertText', false, t); } },
      { label: 'Выделить всё', icon: 'check', action: () => { input.focus(); input.select(); } },
      ...ACTIONS.filter((x) => has || x.id === 'link' || x.id === 'quote').map((x) => ({ label: x.label, hint: x.keys, icon: 'edit', action: () => applyFormat(input, x.id) })),
    ].filter(Boolean));
  });
  if (preview) {
    let t = 0;
    const upd = () => {
      const v = input.value;
      // предпросмотр нужен, только если в тексте есть разметка
      const ft = /[*_+~|`[>]/.test(v) ? parseMarkup(v.trim()) : null;
      const show = ft && ft.entities.length > 0;
      preview.hidden = !show;
      if (show) clear(preview).append(h('span', { class: 'fmt-label' }, 'Так увидят: '), formatted(ft));
    };
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(upd, 120); });
    input.__fmtPreview = upd;
  }
}

export const FORMAT_HELP = '**жирный**  __курсив__  ++подчёркнутый++  ~~зачёркнутый~~  `код`  ||спойлер||  > цитата  [текст](ссылка)';
