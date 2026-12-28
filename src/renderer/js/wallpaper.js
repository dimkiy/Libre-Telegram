// Фон чатов — порт PrizmaWallpaper / PrizmaChatWallpaper / PrizmaVideoWallpaper.
// Общий фон в настройках и свой фон для отдельного чата; снег рисуется поверх.
import { h, clear, fileUrl, toast } from './util.js';
import { onActive } from './active.js';
import { state, on, setSetting } from './state.js';
import { STYLES, mountLive, unmount, thumb } from './livewall.js';
import { glassOn, EMBEDDED } from './features.js';

// живые градиенты Android-версии (PALETTES / PALETTE_NAMES)
export const PALETTES = [
  ['#FF6FD8', '#8A5CFF', '#3CC8FF', '#5B6CFF'],
  ['#34E0A1', '#2AC9D6', '#6FE7A8', '#3FB6F0'],
  ['#FF9A5A', '#FF5E8A', '#B15BFF', '#FF7E6B'],
  ['#2E6BFF', '#28B6FF', '#5E3CFF', '#23D5C9'],
  ['#FF3CAC', '#784BA0', '#2B86C5', '#2BE0C5'],
];
export const PALETTE_NAMES = ['Призма', 'Аврора', 'Закат', 'Океан', 'Неон'];
export const DEFAULT_WALL = { type: 'default', palette: 0, style: 0, tint: '#ffffff', color: '#1f2a36', color2: '#3b2a4f', path: '', dim: 0, blur: 0, motion: true };

let layer = null;
let currentChat = 0;
let perChat = {};

export function globalWall() {
  return { ...DEFAULT_WALL, ...(state.settings.wallpaper || {}) };
}

export function wallFor(chatId) {
  const own = chatId ? perChat[String(chatId)] : null;
  return own ? { ...DEFAULT_WALL, ...own } : globalWall();
}

export function hasOwnWall(chatId) {
  return !!perChat[String(chatId)];
}

// элемент фона: используется и в окне чата, и в превью в настройках
export function paint(el, w) {
  clear(el);
  // класс типа — «wpt-…», чтобы не совпасть с классами внутренних слоёв (.wp-live, .wp-media)
  el.className = (el.className.split(' ').filter((c) => c && !c.startsWith('wpt-')).join(' ') + ' wpt-' + w.type).trim();
  el.style.background = '';
  el.style.filter = '';
  el.style.removeProperty('--wp-dim');
  if (el === layer && w.type !== 'style') unmount();
  if (w.type === 'style') {
    if (el === layer) mountLive(el, w); else el.append(thumb(w.style, w.tint, 580, 240));
  } else if (w.type === 'live') {
    const p = PALETTES[Math.max(0, Math.min(PALETTES.length - 1, w.palette | 0))];
    el.append(h('div', { class: 'wp-live' + (w.motion === false ? ' still' : ''), style: { '--c1': p[0], '--c2': p[1], '--c3': p[2], '--c4': p[3] } }));
  } else if (w.type === 'color') {
    el.style.background = w.color;
  } else if (w.type === 'gradient') {
    el.style.background = `linear-gradient(160deg, ${w.color}, ${w.color2})`;
  } else if (w.type === 'image' && w.path) {
    el.append(h('div', { class: 'wp-media', style: { backgroundImage: `url("${fileUrl(w.path)}")`, filter: w.blur ? `blur(${w.blur}px)` : '' } }));
  } else if (w.type === 'video' && w.path) {
    el.append(h('video', { class: 'wp-media', src: fileUrl(w.path), autoplay: true, loop: true, muted: true, playsinline: true, style: { filter: w.blur ? `blur(${w.blur}px)` : '' } }));
  }
  if (w.type !== 'default' && w.dim > 0) el.append(h('div', { class: 'wp-dim', style: { opacity: String(Math.min(0.85, w.dim / 100)) } }));
  return el;
}

function apply() {
  if (!layer) return;
  let w = wallFor(currentChat);
  const glass = glassOn();
  // «Стекло»: обои лежат под всем окном; стандартного узора там нет — вместо него первый живой стиль
  const home = glass ? document.body : document.querySelector('.messages-wrap');
  if (layer.parentNode !== home) { home.prepend(layer); delete layer.dataset.key; }
  if (glass && w.type === 'default') w = { ...w, type: 'style', style: 0 };
  // светлые картинки притемняем, иначе текст на полупрозрачных панелях не прочитать
  if (glass && w.type !== 'style') w = { ...w, dim: Math.max(35, w.dim | 0) };
  if (EMBEDDED && glass) { layer.remove(); return; }
  if (layer.dataset.key === JSON.stringify(w)) return;
  layer.dataset.key = JSON.stringify(w);
  paint(layer, w);
  document.body.classList.toggle('has-wallpaper', w.type !== 'default');
}

export async function setGlobalWall(w) {
  const old = globalWall();
  await setSetting('wallpaper', { ...DEFAULT_WALL, ...w });
  if (old.path && old.path !== w.path && !Object.values(perChat).some((x) => x.path === old.path)) window.libre.wallRemove(old.path).catch(() => {});
  apply();
}

export async function setChatWall(chatId, w) {
  const old = perChat[String(chatId)];
  if (w) perChat[String(chatId)] = { ...DEFAULT_WALL, ...w };
  else delete perChat[String(chatId)];
  await window.libre.set('ui.chatWallpapers', perChat);
  const stillUsed = (p) => globalWall().path === p || Object.values(perChat).some((x) => x.path === p);
  if (old?.path && !stillUsed(old.path)) window.libre.wallRemove(old.path).catch(() => {});
  apply();
}

// выбрать картинку или видео с компьютера и скопировать в папку Libre
export async function pickMedia() {
  const files = await window.libre.pickFiles({ wallpaper: true });
  if (!files?.length) return null;
  try {
    return await window.libre.wallImport(files[0]);
  } catch (e) {
    toast(e.message, 'bad');
    return null;
  }
}

export async function initWallpaper() {
  perChat = (await window.libre.get('ui.chatWallpapers')) || {};
  layer = h('div', { id: 'wallpaper', 'aria-hidden': 'true' });
  if (EMBEDDED) layer.classList.add('in-pane'); // под второй половиной экрана в «Стекле» — обои главного окна
  on('chat-opened', (id) => { currentChat = id; apply(); });
  on('settings', ({ k }) => { if (k === 'wallpaper' || k === 'glass') apply(); });
  apply();
}

// окно выбора фона: chatId = 0 — для всех чатов, иначе только для этого чата
export async function openWallpaperPicker(chatId = 0) {
  const own = chatId ? perChat[String(chatId)] : null;
  let w = { ...(own ? { ...DEFAULT_WALL, ...own } : globalWall()) };
  const preview = h('div', { class: 'wp-preview' });
  const previewBox = h('div', { class: 'wp-preview-box' }, preview,
    h('div', { class: 'wp-demo' }, h('div', { class: 'wp-bubble in' }, 'Привет! Как тебе новый фон?'), h('div', { class: 'wp-bubble out' }, 'Красота ❄️')));
  const controls = h('div', { class: 'wp-controls' });
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(); } });
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  const types = [['default', 'Стандартный'], ['style', 'Живые обои'], ['live', 'Градиент в движении'], ['color', 'Цвет'], ['gradient', 'Градиент'], ['image', 'Картинка'], ['video', 'Видео']];
  const tabs = h('div', { class: 'wp-tabs' });
  const draw = () => {
    paint(preview, w);
    clear(tabs).append(...types.map(([t, label]) => h('button', { class: 'wp-tab' + (w.type === t ? ' on' : ''), onclick: async () => {
      if ((t === 'image' || t === 'video') && !(w.path && w.type === t)) {
        const m = await pickMedia();
        if (!m) return;
        w = { ...w, type: m.video ? 'video' : 'image', path: m.path };
      } else w = { ...w, type: t };
      draw();
    } }, label)));
    clear(controls);
    if (w.type === 'style') {
      controls.append(h('div', { class: 'wp-styles' }, STYLES.map((name, i) => h('button', { class: 'wp-style' + ((w.style | 0) === i ? ' on' : ''), title: name, onclick: () => { w.style = i; draw(); } }, thumb(i, w.tint, 180, 100), h('span', {}, name)))),
        colorField('Оттенок', w.tint, (v) => { w.tint = v; paint(preview, w); }),
        toggleRow('Движение', w.motion !== false, (v) => { w.motion = v; }));
    }
    if (w.type === 'live') {
      controls.append(h('div', { class: 'wp-palettes' }, PALETTES.map((p, i) => h('button', { class: 'wp-pal' + ((w.palette | 0) === i ? ' on' : ''), title: PALETTE_NAMES[i],
        style: { background: `linear-gradient(135deg, ${p[0]}, ${p[1]}, ${p[2]}, ${p[3]})` }, onclick: () => { w.palette = i; draw(); } }, h('span', {}, PALETTE_NAMES[i])))),
      toggleRow('Движение', w.motion !== false, (v) => { w.motion = v; draw(); }));
    }
    if (w.type === 'color' || w.type === 'gradient') {
      controls.append(h('div', { class: 'wp-colors' },
        colorField('Цвет', w.color, (v) => { w.color = v; paint(preview, w); }),
        w.type === 'gradient' ? colorField('Второй цвет', w.color2, (v) => { w.color2 = v; paint(preview, w); }) : null));
    }
    if (w.type === 'image' || w.type === 'video') {
      controls.append(h('button', { class: 'btn small', onclick: async () => { const m = await pickMedia(); if (m) { w = { ...w, type: m.video ? 'video' : 'image', path: m.path }; draw(); } } }, 'Выбрать другой файл'),
        h('p', { class: 'muted small' }, 'Подойдёт своё видео (mp4, webm, mov), GIF или картинка. Видео стоит на паузе, пока окно неактивно.'),
        rangeRow('Размытие', w.blur | 0, 0, 20, (v) => { w.blur = v; paint(preview, w); }));
    }
    if (w.type !== 'default') controls.append(rangeRow('Затемнение', w.dim | 0, 0, 80, (v) => { w.dim = v; paint(preview, w); }));
  };
  back.append(h('div', { class: 'modal wp-modal' },
    h('div', { class: 'gm-head' }, h('h2', {}, chatId ? 'Фон этого чата' : 'Фон чатов'), h('button', { class: 'icon-btn', title: 'Закрыть', onclick: close }, h('span', {}, '✕'))),
    tabs, previewBox, controls,
    h('div', { class: 'modal-actions' },
      chatId && own ? h('button', { class: 'btn ghost', onclick: async () => { await setChatWall(chatId, null); close(); toast('Фон как у всех чатов'); } }, 'Как у всех') : null,
      h('button', { class: 'btn ghost', onclick: close }, 'Отмена'),
      h('button', { class: 'btn primary', onclick: async () => {
        if (chatId) await setChatWall(chatId, w); else await setGlobalWall(w);
        close();
        toast('Фон установлен');
      } }, 'Применить'))));
  document.body.append(back);
  draw();
}

export function rangeRow(label, value, min, max, onInput) {
  const out = h('span', { class: 'muted' }, String(value));
  return h('label', { class: 'wp-range' }, h('span', {}, label),
    h('input', { type: 'range', min, max, value, oninput: (e) => { out.textContent = e.target.value; onInput(Number(e.target.value)); } }), out);
}

export function colorField(label, value, onInput) {
  return h('label', { class: 'wp-color' }, h('input', { type: 'color', value, oninput: (e) => onInput(e.target.value) }), h('span', {}, label));
}

export function toggleRow(label, on2, onChange) {
  return h('label', { class: 'wp-toggle' }, h('input', { type: 'checkbox', checked: on2, onchange: (e) => onChange(e.target.checked) }), h('span', {}, label));
}

// видео-фон не декодируем, пока окно не активно
onActive((on) => document.querySelectorAll('#wallpaper video').forEach((v) => (on ? v.play().catch(() => {}) : v.pause())));
