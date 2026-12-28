// Мелкие помощники для интерфейса.

import { isActive, onActive } from './active.js';

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sv === undefined || sv === null) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; // CSS-переменные — только через setProperty
      }
    }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'muted') { el.muted = true; el.setAttribute('muted', ''); } // свойство, а не только атрибут: иначе видео играет со звуком
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.firstChild.remove();
  return el;
}

export function fileUrl(p) {
  if (!p) return '';
  return 'tgfile://local/' + encodeURIComponent(p);
}

export function minithumb(m) {
  return m?.data ? `data:image/jpeg;base64,${m.data}` : '';
}

const pad = (n) => String(n).padStart(2, '0');

export function time(ts) {
  const d = new Date(ts * 1000);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function shortDate(ts) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return time(ts);
  const diff = (now - d) / 86400000;
  if (diff < 6) return d.toLocaleDateString('ru-RU', { weekday: 'short' });
  if (d.getFullYear() === now.getFullYear()) return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  return d.toLocaleDateString('ru-RU');
}

export function dayTitle(ts) {
  const d = new Date(ts * 1000);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Сегодня';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

// «идёт загрузка» — вместо пустоты или устаревших данных
export const loader = (text = 'Загрузка…') => h('div', { class: 'loader' }, h('span', { class: 'spin' }), text);

export function duration(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m >= 60 ? `${Math.floor(m / 60)}:${pad(m % 60)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function size(bytes) {
  if (!bytes) return '';
  const u = ['Б', 'КБ', 'МБ', 'ГБ'];
  let i = 0;
  while (bytes >= 1024 && i < u.length - 1) { bytes /= 1024; i++; }
  return `${bytes.toFixed(i ? 1 : 0)} ${u[i]}`;
}

export function initials(name) {
  return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase() || '?';
}

// Пары avatar_background*/…Bottom из Telegram для Android: красный, оранжевый, фиолетовый, зелёный, бирюзовый, синий, розовый.
const AVATAR = [['#ff845e', '#d45246'], ['#febb5b', '#f68136'], ['#b694f9', '#6c61df'], ['#9ad164', '#46ba43'], ['#53edd6', '#28c9b7'], ['#5bcbe3', '#359ad4'], ['#ff8aac', '#d95574']];
const NAMES = ['#e56555', '#f28c48', '#8e85ee', '#76c84d', '#5fbed5', '#549cdd', '#f2749a'];
const colorIndex = (id) => Math.abs(Number(id || 0) % 7);
export function colorFor(id) {
  return NAMES[colorIndex(id)];
}
export function gradientFor(id) {
  const [a, b] = AVATAR[colorIndex(id)];
  return `linear-gradient(180deg, ${a}, ${b})`;
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// Ответы Telegram приходят по-английски и кодами — переводим и сразу говорим, что делать.
const secs = (n) => (n < 60 ? `${n} с` : n < 3600 ? `${Math.ceil(n / 60)} мин` : `${Math.ceil(n / 3600)} ч`);
const ERRORS = [
  [/(?:Too Many Requests: retry after |FLOOD_WAIT_|FLOOD_PREMIUM_WAIT_)(\d+)/i, (m) => `Telegram просит подождать ${secs(+m[1])}, потом повторите`],
  [/SLOWMODE_WAIT_(\d+)/, (m) => `В группе медленный режим: следующее сообщение — через ${secs(+m[1])}`],
  [/PEER_FLOOD/, 'Telegram временно ограничил сообщения незнакомым людям. Подробности — в @SpamBot'],
  [/CHAT_WRITE_FORBIDDEN|have no (?:write access|rights to send)|not enough rights to send|CHAT_RESTRICTED|CHAT_SEND_\w+_FORBIDDEN/i, 'В этом чате вам нельзя такое отправлять: так решил владелец'],
  [/PRIVACY_PREMIUM_REQUIRED|PREMIUM_ACCOUNT_REQUIRED|Premium required/i, 'Для этого нужен Telegram Premium'],
  [/USER_PRIVACY_RESTRICTED|PRIVACY/, 'Собеседник запретил это в своих настройках конфиденциальности'],
  [/USER_IS_BLOCKED|YOU_BLOCKED_USER/, 'Кто-то из вас заблокировал другого — сообщение не дойдёт'],
  [/CHAT_ADMIN_REQUIRED|not enough rights|RIGHT_FORBIDDEN/i, 'Нужны права администратора'],
  [/CHANNEL_PRIVATE|INVITE_HASH_(?:EXPIRED|INVALID)/, 'Чат закрыт, или ссылка на него больше не работает'],
  [/USERNAME_NOT_OCCUPIED|USERNAME_INVALID/, 'Такого имени в Telegram нет — проверьте написание'],
  [/USERS_TOO_MUCH|CHANNELS_TOO_MUCH/, 'Достигнут предел Telegram: слишком много участников или чатов'],
  [/MESSAGE_NOT_MODIFIED/, 'Сообщение не изменилось'],
  [/MESSAGE_EDIT_TIME_EXPIRED/, 'Это сообщение уже нельзя изменить: прошло больше 48 часов'],
  [/MESSAGE_ID_INVALID|Message not found/i, 'Сообщение уже удалено'],
  [/message is too long|MESSAGE_TOO_LONG|caption is too long|MEDIA_CAPTION_TOO_LONG/i, 'Текст слишком длинный — разделите его на несколько сообщений'],
  [/REACTION_INVALID|REACTIONS_TOO_MANY/, 'В этом чате такую реакцию поставить нельзя'],
  [/PHOTO_INVALID_DIMENSIONS|PHOTO_SAVE_FILE_INVALID|IMAGE_PROCESS_FAILED|Wrong file type/i, 'Telegram не принял картинку. Отправьте её «Без сжатия (файлом)»'],
  [/file is too big|FILE_PARTS_INVALID|FILE_TOO_LARGE/i, 'Файл слишком большой: без Premium можно до 2 ГБ'],
  [/File is empty/i, 'Файл пустой'],
  [/AUTH_KEY_UNREGISTERED|SESSION_REVOKED|Unauthorized/i, 'Вход в аккаунт завершён на другом устройстве — войдите снова'],
  [/Connection (?:closed|refused|reset|timed? ?out)|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ECONNRE|ERR_INTERNET|ERR_NAME|fetch failed|Failed to fetch/i, 'Нет связи. Проверьте интернет или откройте Настройки → «Помощь и проверка»'],
  [/ENOSPC/, 'На диске закончилось место'],
  [/EACCES|EPERM|EBUSY/, 'Файл занят другой программой или закрыт для записи'],
  [/ENOENT/, 'Файл не найден: его переместили или удалили'],
];
export function human(text) {
  const s = String(text ?? '');
  for (const [re, out] of ERRORS) {
    const m = re.exec(s);
    if (!m) continue;
    const say = typeof out === 'function' ? out(m) : out;
    const lead = /^([^:]*[а-яё][^:]*):\s/i.exec(s); // «Перевод не удался: …»
    return lead ? lead[1] + '. ' + say : say;
  }
  // незнакомый код оставляем: по нему можно найти причину
  return /^[A-Z0-9_ ]{6,}$/.test(s) ? 'Telegram не разрешил это действие. Код: ' + s : s;
}

// action: {label, run} — кнопка «исправить» прямо в сообщении
export function toast(text, kind = '', action = null) {
  const box = document.getElementById('toasts');
  const say = kind === 'bad' ? human(text) : text;
  for (const old of box.children) if (old.dataset.text === say) old.remove(); // одинаковые не копятся столбиком
  const t = h('div', { class: 'toast ' + kind, role: kind === 'bad' ? 'alert' : 'status', 'data-text': say }, say,
    action ? h('button', { class: 'toast-act', onclick: () => { t.remove(); action.run(); } }, action.label) : null);
  box.append(t);
  const life = action ? 8000 : Math.max(3200, Math.min(8000, String(say).length * 65)); // длинное успеть прочитать
  setTimeout(() => t.classList.add('out'), life);
  setTimeout(() => t.remove(), life + 400);
}

// Модальное окно. fields: [{name, label, type, value, placeholder}]
export function modal({ title, text, fields = [], ok = 'Готово', cancel = 'Отмена', danger = false, body = null }) {
  return new Promise((resolve) => {
    const inputs = {};
    const close = (v) => { back.remove(); resolve(v); };
    const form = h('form', { class: 'modal', onsubmit: (e) => {
      e.preventDefault();
      const out = {};
      for (const [k, i] of Object.entries(inputs)) out[k] = i.type === 'checkbox' ? i.checked : i.value;
      close(fields.length ? out : true);
    } },
    h('h3', {}, title),
    text ? h('p', { class: 'muted' }, text) : null,
    body,
    fields.map((f) => {
      const i = f.type === 'select'
        ? h('select', { name: f.name }, f.options.map(([v, l]) => h('option', { value: v, selected: String(v) === String(f.value) }, l)))
        : f.type === 'textarea'
          ? h('textarea', { name: f.name, placeholder: f.placeholder || '', rows: 4 }, f.value || '')
          : f.type === 'checkbox'
            ? h('input', { name: f.name, type: 'checkbox', checked: !!f.value })
            : h('input', { name: f.name, type: f.type || 'text', value: f.value ?? '', placeholder: f.placeholder || '', maxlength: f.max, autocomplete: 'off' });
      inputs[f.name] = i;
      return h('label', { class: 'field' }, h('span', {}, f.label), i);
    }),
    h('div', { class: 'modal-actions' },
      cancel ? h('button', { type: 'button', class: 'btn ghost', onclick: () => close(null) }, cancel) : null,
      h('button', { type: 'submit', class: 'btn ' + (danger ? 'danger' : 'primary') }, ok)));
    const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(null); } }, form);
    document.body.append(back);
    (Object.values(inputs)[0] || form.querySelector('.btn.primary,.btn.danger'))?.focus();
  });
}

// Контекстное меню. Пункт: {label, icon, danger, action} или {reactions:[...], action(emoji)} — строка быстрых реакций.
export function contextMenu(x, y, items) {
  document.querySelector('.ctx')?.remove();
  const close = () => { menu.remove(); document.removeEventListener('mousedown', off, true); document.removeEventListener('keydown', onKey, true); };
  const menu = h('div', { class: 'ctx', role: 'menu' }, items.filter(Boolean).map((it) => {
    if (it.reactions) {
      return h('div', { class: 'ctx-reactions' }, it.reactions.map((emoji) => h('button', { class: 'ctx-r', title: emoji, onclick: () => { close(); it.action(emoji); } }, emoji)));
    }
    return h('button', { class: 'ctx-item' + (it.danger ? ' danger' : ''), role: 'menuitem', onclick: () => { close(); it.action(); } },
      it.icon ? icon(it.icon, 20) : h('span', { class: 'ctx-noic' }), h('span', {}, it.label), it.hint ? h('span', { class: 'ctx-hint' }, it.hint) : null);
  }));
  menu.style.setProperty('--n', menu.querySelectorAll('.ctx-item').length);
  [...menu.querySelectorAll('.ctx-item')].forEach((el, i) => el.style.setProperty('--i', Math.min(i, 9)));
  document.body.append(menu);
  // offset*, а не getBoundingClientRect: меню в этот момент уже «раскрывается» и сжато анимацией
  const w = menu.offsetWidth, hh = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
  menu.style.top = Math.max(36, Math.min(y, innerHeight - hh - 8)) + 'px';
  function off(e) { if (!menu.contains(e.target)) close(); }
  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
  setTimeout(() => { document.addEventListener('mousedown', off, true); document.addEventListener('keydown', onKey, true); }, 0);
  return menu;
}

import { customEmoji } from './chats.js';
import { icon } from './icons.js';
import { emit } from './state.js';

// Форматирование текста Telegram: жирный, курсив, код, ссылки, спойлеры, цитаты, кастомные эмодзи.
// Сущности могут быть вложенными (например, жирная ссылка) — строим дерево рекурсивно.
export function formatted(ft, mode = '') {
  const text = ft?.text || '';
  const ents = (ft?.entities || []).filter((e) => e.length > 0).slice().sort((a, b) => a.offset - b.offset || b.length - a.length);
  const emojiSize = mode === 'big' ? 0 : 20;
  const build = (from, to, list) => {
    const frag = document.createDocumentFragment();
    let pos = from;
    let i = 0;
    while (i < list.length) {
      const e = list[i];
      if (e.offset < pos) { i++; continue; }
      const end = Math.min(e.offset + e.length, to);
      if (e.offset > pos) frag.append(linkify(text.slice(pos, e.offset)));
      const inner = [];
      let j = i + 1;
      while (j < list.length && list[j].offset < end) { if (list[j].offset + list[j].length <= end) inner.push(list[j]); j++; }
      const part = text.slice(e.offset, end);
      const node = entityNode(e.type, part, emojiSize);
      if (inner.length && node.nodeType === 1 && !['CODE', 'PRE'].includes(node.tagName) && !node.classList.contains('cemoji')) {
        node.textContent = '';
        node.append(build(e.offset, end, inner));
      }
      frag.append(node);
      pos = end;
      i = j;
    }
    if (pos < to) frag.append(linkify(text.slice(pos, to)));
    return frag;
  };
  return build(0, text.length, ents);
}

function entityNode(type, part, emojiSize = 20) {
  switch (type._) {
    case 'textEntityTypeBold': return h('b', {}, part);
    case 'textEntityTypeItalic': return h('i', {}, part);
    case 'textEntityTypeUnderline': return h('u', {}, part);
    case 'textEntityTypeStrikethrough': return h('s', {}, part);
    case 'textEntityTypeSpoiler': return h('span', { class: 'spoiler', onclick: (e) => e.currentTarget.classList.add('shown') }, part);
    case 'textEntityTypeCode': return h('code', { title: 'Щёлкните, чтобы скопировать', onclick: () => navigator.clipboard.writeText(part).then(() => toast('Скопировано')) }, part);
    case 'textEntityTypePre':
    case 'textEntityTypePreCode': return h('pre', { class: 'code-block', title: 'Щёлкните, чтобы скопировать', onclick: () => navigator.clipboard.writeText(part).then(() => toast('Код скопирован')) }, type.language ? h('span', { class: 'code-lang' }, type.language) : null, part);
    case 'textEntityTypeUrl': return link(part, part);
    case 'textEntityTypeTextUrl': return link(part, type.url);
    case 'textEntityTypeMention': return h('a', { href: '#', class: 'mention', onclick: (e) => { e.preventDefault(); e.stopPropagation(); import('./links.js').then((l) => l.openUsername(part)); } }, part);
    case 'textEntityTypeBotCommand': return h('a', { href: '#', class: 'mention', title: 'Отправить команду', onclick: (e) => { e.preventDefault(); e.stopPropagation(); emit('bot-command', part); } }, part);
    case 'textEntityTypeHashtag': return h('span', { class: 'mention' }, part);
    case 'textEntityTypeCustomEmoji': return customEmoji(type.custom_emoji_id, emojiSize, 'cemoji', part);
    case 'textEntityTypeEmailAddress': return h('a', { href: '#', onclick: (e) => { e.preventDefault(); window.libre.openLink('mailto:' + part); } }, part);
    case 'textEntityTypePhoneNumber': return h('span', { class: 'mention' }, part);
    case 'textEntityTypeMentionName': return h('a', { href: '#', class: 'mention', onclick: (e) => { e.preventDefault(); e.stopPropagation(); emit('user-info', type.user_id); } }, part);
    case 'textEntityTypeBlockQuote':
    case 'textEntityTypeExpandableBlockQuote': return h('blockquote', { class: type._ === 'textEntityTypeExpandableBlockQuote' ? 'expandable' : '', onclick: (e) => e.currentTarget.classList.add('open') }, part);
    default: return document.createTextNode(part);
  }
}

function link(text, url) {
  const href = /^[a-z]+:\/\//i.test(url) ? url : 'https://' + url;
  return h('a', { href: '#', title: href, onclick: (e) => { e.preventDefault(); e.stopPropagation(); import('./links.js').then((l) => l.openAnyLink(href)); } }, text);
}

function linkify(s) {
  const frag = document.createDocumentFragment();
  const re = /(?:https?:\/\/|tg:\/\/)[^\s<>"]+/g;
  let last = 0;
  for (const m of s.matchAll(re)) {
    frag.append(s.slice(last, m.index));
    frag.append(link(m[0], m[0]));
    last = m.index + m[0].length;
  }
  frag.append(s.slice(last));
  return frag;
}

// Зацикленное видео без звука (GIF, видеостикеры, эмодзи-статусы), которое живёт, только пока видно:
// вне экрана декодер освобождается (src убирается) — так делает Telegram Desktop, иначе десятки видео едят сотни МБ.
let videoObserver = null;
function vObserver() {
  if (videoObserver) return videoObserver;
  videoObserver = new IntersectionObserver((entries) => {
    for (const e of entries) e.target.__vis = e.isIntersecting;
    syncVideos();
  });
  onActive(syncVideos);
  return videoObserver;
}
export function loopVideo(src, attrs = {}) {
  const v = h('video', { ...attrs, class: ((attrs.class || '') + ' lazy-loop').trim(), 'data-src': src, loop: true, muted: true, playsinline: true, preload: 'none' });
  v.muted = true;
  vObserver().observe(v);
  loopTracked.add(v);
  return v;
}
const loopTracked = new Set();
// Видеоэмодзи и видеостикеры декодирует процессор, поэтому одновременно играют не больше MAX_VIDEO видимых,
// остальные показывают первый кадр. Окно не активно — все стоят на паузе.
const MAX_VIDEO = 8;
function syncVideos() {
  let n = 0;
  const go = isActive();
  for (const v of loopTracked) {
    if (!v.isConnected) continue;
    if (!v.__vis || document.hidden) { if (v.getAttribute('src')) { v.pause(); v.removeAttribute('src'); v.load(); } continue; }
    if (!v.getAttribute('src')) { v.preload = 'auto'; v.src = v.dataset.src; }
    if (go && n < MAX_VIDEO) { n++; if (v.paused) v.play().catch(() => {}); } else if (!v.paused) v.pause();
  }
}
// отписываем удалённые из документа видео, иначе наблюдатель держит их в памяти
setInterval(() => {
  for (const v of loopTracked) if (!v.isConnected) { videoObserver?.unobserve(v); v.removeAttribute('src'); loopTracked.delete(v); }
}, 10000);
