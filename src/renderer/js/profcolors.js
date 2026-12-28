// Цвета профилей Telegram: шапка профиля и подложка строк в списке чатов.
import { on } from './state.js';

let colors = new Map(); // id -> profileAccentColor
on('updateProfileAccentColors', (u) => { colors = new Map((u.colors || []).map((c) => [c.id, c])); });
const hex = (n) => '#' + (n >>> 0 & 0xffffff).toString(16).padStart(6, '0');

// цвета шапки пользователя или чата: [верх, низ] или null
export function coverColors(obj, light = false) {
  const id = obj?.profile_accent_color_id;
  const c = id >= 0 ? colors.get(id) : null;
  const bg = (light ? c?.light_theme_colors : c?.dark_theme_colors)?.background_colors || [];
  return bg.length ? [hex(bg[0]), hex(bg[1] ?? bg[0])] : null;
}

// баннер Libre выбранного собеседника — запоминаем, чтобы строка не мигала при перерисовке
const banners = new Map(); // userId -> url | ''
export function bannerOf(uid) { return banners.get(uid) || ''; }
export function noteBanner(uid, p) {
  const b = p?.banner;
  const url = b?.url && !b.video && /^https:\/\/[^"\\\s)]+$/.test(b.url) ? `${b.url}?v=${Number(b.ver) || 0}` : '';
  const changed = (banners.get(uid) || '') !== url;
  banners.set(uid, url);
  return changed;
}
