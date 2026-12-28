// Темы оформления из файла. Тема — это только цвета, скругление и обои: никакого кода в ней нет и не выполняется.
import { state, setSetting } from './state.js';

// какие цвета можно менять: имя в файле -> что это
export const COLORS = {
  window: 'Список чатов', 'window-gray': 'Фон разделов', actionbar: 'Шапка', 'ab-title': 'Текст в шапке', 'ab-sub': 'Подпись в шапке', name: 'Имена чатов', message: 'Текст в списке',
  selected: 'Выбранный чат', selector: 'Наведение', divider: 'Разделители', wallpaper: 'Фон переписки', in: 'Входящие', out: 'Мои сообщения', 'text-in': 'Текст входящих', 'text-out': 'Текст моих',
  'time-in': 'Время входящих', 'time-out': 'Время моих', panel: 'Поле ввода', 'panel-hint': 'Подсказка в поле', libre: 'Акцент', 'blue-text': 'Ссылки и кнопки', counter: 'Счётчики', cardsolid: 'Карточки',
  'glass-tabs': 'Панель вкладок', 'glass-top': 'Поиск и папки', 'search-bg': 'Поиск', 'gray-text': 'Второстепенный текст', 'libre-bg': 'Фон разделов Libre', send: 'Кнопка отправки', online: 'В сети',
};
const BASES = ['night', 'darkblue', 'day', 'blue', 'arctic', 'amoled', 'tg', 'tg-light'];
const COLOR = /^(#[0-9a-f]{6}([0-9a-f]{2})?|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d{1,4}))?\s*\))$/i;
let themes = [];

// разбираем строго: лишние поля отбрасываем, неверный цвет — ошибка с понятным текстом
export function parseTheme(text) {
  let j;
  try { j = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('Это не файл темы: внутри не JSON'); }
  if (!j || typeof j !== 'object' || !j.colors || typeof j.colors !== 'object') throw new Error('В файле нет раздела colors — это не тема Libre');
  const colors = {};
  for (const [k, v] of Object.entries(j.colors)) {
    if (!Object.hasOwn(COLORS, k)) continue;
    if (typeof v !== 'string' || !COLOR.test(v.trim())) throw new Error(`Неверный цвет «${k}»: нужен вид #rrggbb или rgba(…)`);
    colors[k] = v.trim();
  }
  if (!Object.keys(colors).length) throw new Error('В теме нет ни одного знакомого цвета');
  const out = { id: 't' + Date.now().toString(36), name: String(j.name || 'Без названия').slice(0, 60), author: String(j.author || '').slice(0, 60), base: BASES.includes(j.base) ? j.base : 'night', colors };
  if (Number(j.radius) >= 2 && Number(j.radius) <= 24) out.radius = Number(j.radius);
  const w = j.wallpaper;
  const hex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  if (w && ['style', 'live', 'color', 'gradient'].includes(w.type)) {
    out.wallpaper = { type: w.type, style: Math.max(0, Math.min(5, w.style | 0)), palette: Math.max(0, Math.min(4, w.palette | 0)), tint: hex(w.tint) ? w.tint : '#ffffff', color: hex(w.color) ? w.color : '#1f2a36', color2: hex(w.color2) ? w.color2 : '#3b2a4f', dim: Math.max(0, Math.min(80, w.dim | 0)) };
  }
  return out;
}

export const userThemes = () => themes;
const current = () => (state.settings.userTheme ? themes.find((t) => t.id === state.settings.userTheme) : null);
export const userThemeBase = () => current()?.base || '';

export function applyUserTheme() {
  const t = current();
  let el = document.getElementById('user-theme');
  if (!t || state.settings.glass) { el?.remove(); return; }
  if (!el) { el = document.createElement('style'); el.id = 'user-theme'; document.head.append(el); }
  el.textContent = `:root[data-theme][data-theme][data-theme] { ${Object.entries(t.colors).filter(([k, v]) => Object.hasOwn(COLORS, k) && COLOR.test(v)).map(([k, v]) => `--${k}: ${v};`).join(' ')} }`;
}

export async function loadThemes() { themes = (await window.libre.get('ui.themes')) || []; }
const save = () => window.libre.set('ui.themes', themes);

export async function installTheme(given = null) {
  const text = given ?? await window.libre.theme.load();
  if (!text) return null;
  const t = parseTheme(text);
  const same = themes.findIndex((x) => x.name === t.name && x.author === t.author);
  if (same >= 0) { t.id = themes[same].id; themes[same] = t; } else themes.push(t);
  await save();
  return t;
}
export async function useTheme(t) {
  await setSetting('userTheme', t.id);
  if (t.radius) await setSetting('look', { ...(state.settings.look || {}), radius: t.radius });
}
export async function removeTheme(id) {
  themes = themes.filter((t) => t.id !== id);
  await save();
  if (state.settings.userTheme === id) await setSetting('userTheme', '');
}
// текущее оформление — в файл: его можно поправить и отдать другому
export async function exportTheme(name) {
  const st = getComputedStyle(document.documentElement);
  const c = document.createElement('canvas').getContext('2d');
  const colors = {};
  for (const k of Object.keys(COLORS)) {
    const v = st.getPropertyValue('--' + k).trim();
    if (!v || !CSS.supports('color', v)) continue;
    c.fillStyle = v;
    if (COLOR.test(c.fillStyle)) colors[k] = c.fillStyle;
  }
  const w = state.settings.wallpaper || {};
  const out = { libreTheme: 1, name, author: '', base: document.documentElement.dataset.theme, colors, radius: state.settings.look?.radius || 17 };
  if (['style', 'live', 'color', 'gradient'].includes(w.type)) out.wallpaper = { type: w.type, style: w.style | 0, palette: w.palette | 0, tint: w.tint, color: w.color, color2: w.color2, dim: w.dim | 0 };
  return window.libre.theme.save(name, JSON.stringify(out, null, 2));
}
