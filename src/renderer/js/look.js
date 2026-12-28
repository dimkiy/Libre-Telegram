// Свой интерфейс: цвет акцента, цвет своих сообщений, скругление, плотность списка,
// форма аватарок, шрифт, ширина списка чатов, анимации. Хранится в settings.look
// и уходит в Libre Cloud вместе с остальными настройками.
import { state, on, setSetting } from './state.js';
import { glassOn, feat, perf } from './features.js';
import { applyUserTheme, userThemeBase } from './usertheme.js';

export const THEMES = [
  ['night', 'Ночная'],
  ['darkblue', 'Тёмно-синяя'],
  ['day', 'Дневная'],
  ['blue', 'Классическая'],
  ['arctic', 'Арктическая'],
  ['amoled', 'Чёрная (AMOLED)'],
  ['tg', 'Telegram Desktop — ночная'],
  ['tg-light', 'Telegram Desktop — дневная'],
];
const LIGHT_THEMES = ['day', 'blue', 'arctic', 'tg-light', 'light'];
export const ACCENTS = ['#5288c1', '#3390ec', '#ff4d6d', '#4cc764', '#a66bff', '#f5a623', '#34c6d6', '#e8534b', '#ff6fb0'];
export const BUBBLES = ['#2b5278', '#3e6d9c', '#2f6f57', '#5b3a8c', '#7a3550', '#2f6f73', '#7a5a1f', '#3a3f47', '#effdde'];
export const FONTS = [
  ['Roboto', 'Roboto (как в Android)'],
  ['Segoe UI', 'Segoe UI (как в Windows)'],
  ['Open Sans', 'Open Sans (как в Telegram Desktop)'],
  ['system-ui', 'Системный'],
];
export const DEFAULT_LOOK = { accent: '', outBubble: '', radius: 17, density: 'normal', avatars: 'round', font: 'Roboto', listWidth: 360, bubbleTails: true, animations: true };

export const look = () => ({ ...DEFAULT_LOOK, ...(state.settings.look || {}) });

function luminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

export function applyLook() {
  syncTitlebar();
  const L = look();
  const st = document.documentElement.style;
  const set = (k, v) => (v ? st.setProperty(k, v) : st.removeProperty(k));
  for (const k of ['--libre', '--blue-text', '--counter', '--send', '--switch', '--fab', '--online', '--link-in', '--reply-in', '--name-message', '--tab-sel', '--folder-on', '--folder-line']) set(k, L.accent);
  for (const k of ['--on-libre', '--on-tab']) set(k, L.accent ? (luminance(L.accent) > 0.45 ? '#111114' : '#fff') : '');
  set('--out', L.outBubble);
  set('--out-user', L.outBubble);
  document.body.classList.toggle('own-out', !!L.outBubble);
  if (L.outBubble) {
    const light = luminance(L.outBubble) > 0.45;
    set('--text-out', light ? '#000000' : '#ffffff');
    set('--text-out-user', light ? '#000000' : '#ffffff');
    set('--time-out', light ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.62)');
    set('--check-out', light ? '#4fae4e' : 'rgba(255,255,255,.88)');
    set('--reply-out', light ? '#3a8a35' : '#ffffff');
    set('--fwd-out', light ? '#3a8a35' : '#ffffff');
    set('--file-out', light ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.14)');
  } else for (const k of ['--text-out', '--time-out', '--check-out', '--reply-out', '--fwd-out', '--file-out']) set(k, '');
  set('--radius', Math.max(2, Math.min(24, Number(L.radius) || 17)) + 'px');
  set('--list-w', Math.max(260, Math.min(520, Number(L.listWidth) || 360)) + 'px');
  set('--font', L.font && L.font !== 'Roboto' ? `"${L.font}", Roboto, "Segoe UI", system-ui, sans-serif` : '');
  const b = document.body.dataset;
  b.density = L.density === 'compact' ? 'compact' : 'normal';
  b.avatars = L.avatars === 'square' ? 'square' : 'round';
  b.tails = L.bubbleTails === false ? 'off' : 'on';
  b.anim = L.animations === false || !perf().anim ? 'off' : 'on';
  document.body.classList.toggle('glass', glassOn());
  document.body.classList.toggle('rail', !!feat('sideRail'));
  document.body.classList.toggle('bold-text', !!state.settings.boldText);
}

// цвет полосы окна под тему (кнопки свернуть/развернуть/закрыть рисует Windows)
export function syncTitlebar() {
  requestAnimationFrame(() => {
    const bar = document.getElementById('titlebar');
    if (!bar) return;
    const toHex = (c) => { const m = c.match(/\d+(\.\d+)?/g); return m && m.length >= 3 ? '#' + m.slice(0, 3).map((x) => Math.round(+x).toString(16).padStart(2, '0')).join('') : null; };
    const st = getComputedStyle(bar);
    const bg = toHex(st.backgroundColor), fg = toHex(st.color);
    if (bg && fg) window.libre.win.titlebar(bg, fg).catch(() => {});
  });
}

export async function setLook(patch) {
  await setSetting('look', { ...look(), ...patch });
  applyLook();
}

// какая тема показана на самом деле: «Стекло» всегда тёмное, своя тема опирается на одну из встроенных
export function applyTheme() {
  document.documentElement.dataset.theme = glassOn() ? 'night' : userThemeBase() || state.settings.theme || 'night';
  applyUserTheme();
  syncTitlebar();
}

export function initLook() {
  applyTheme();
  applyLook();
  on('settings', ({ k }) => { if (k === 'theme' || k === 'glass' || k === 'userTheme') applyTheme(); if (['look', 'glass', 'sideRail', 'boldText', 'perf'].includes(k)) applyLook(); });
}

export async function setTheme(v) {
  if (state.settings.userTheme) await setSetting('userTheme', '');
  await setSetting('theme', v); // показ — через applyTheme по событию settings
  applyTheme();
}

export const isNight = (t = document.documentElement.dataset.theme || state.settings.theme) => !LIGHT_THEMES.includes(t);

// Иконки приложения (PrizmaAppIcon): перекрашиваем основную иконку фильтрами, как варианты в Android
export const APP_ICONS = [
  ['classic', 'Классическая', 'none'],
  ['night', 'Ночная', 'invert(1) hue-rotate(180deg)'],
  ['blue', 'Синяя', 'sepia(1) saturate(5) hue-rotate(175deg)'],
  ['pink', 'Розовая', 'sepia(1) saturate(5) hue-rotate(290deg)'],
  ['green', 'Зелёная', 'sepia(1) saturate(4) hue-rotate(60deg)'],
  ['violet', 'Фиолетовая', 'sepia(1) saturate(5) hue-rotate(220deg)'],
  ['gold', 'Золотая', 'sepia(1) saturate(3) brightness(1.05)'],
];

export function appIconFilter(id) {
  return (APP_ICONS.find((x) => x[0] === id) || APP_ICONS[0])[2];
}

export async function applyAppIcon(id = state.settings.appIcon || 'classic') {
  if (id === 'classic') { await window.libre.win.icon('').catch(() => {}); return; }
  const img = new Image();
  img.src = 'icon.png';
  await img.decode().catch(() => null);
  if (!img.naturalWidth) return;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.filter = appIconFilter(id);
  g.drawImage(img, 0, 0, 256, 256);
  await window.libre.win.icon(c.toDataURL('image/png')).catch(() => {});
}
