// Блок Libre в профиле — порт PrizmaProfileCard: плашка создателя/команды, «в Telegram с»,
// «в Libre с», просмотры, клан, достижения и баннер профиля с сервера Libre.
import { h } from './util.js';
import { state, emit } from './state.js';
import { isCreator, isTeam } from './chats.js';
import { icon } from './icons.js';
import { ACH } from './social.js';

// таблица «номер аккаунта → день регистрации» из PrizmaSocial.telegramSince
const TG_IDS = [0, 2768409, 7679610, 11538514, 15835244, 23646077, 38015510, 44634663, 46145305, 54845238, 63263518, 101260938, 101323197, 103204956, 110306839, 117597704, 124872445, 127929227, 133909606, 143445125, 152956184, 171295414, 181783990, 222021233, 225034354, 278941742, 285253072, 294851037, 297621225, 328594461, 337808429, 341546272, 352940995, 369669043, 400169472, 805158066, 1974255900, 5027173742, 5045293264, 5058656439, 5115611149, 5146957707, 5182233002, 5266729977, 5308260177, 5387226589, 5434011049, 5474282362, 5531378275, 5578621357, 5601951167, 5681497337, 5767004208, 5832370132, 5926866061, 6136110037, 6326011828, 6462226143, 6540611293, 6694418617, 6854829938, 6909688956, 7002435197, 7091188196, 7233152998, 7248991615, 7283525500, 7375779833, 7454492493, 7692193285, 7824631473, 7866754510, 8043215005, 8179125032, 8284801005, 8423113779, 8480708838, 8559682245];
const TG_DAYS = [15931, 16010, 16070, 16102, 16121, 16127, 16130, 16196, 16205, 16333, 16370, 16500, 16507, 16586, 16600, 16647, 16664, 16697, 16715, 16770, 16792, 16869, 16901, 16960, 16970, 17054, 17092, 17124, 17151, 17194, 17218, 17219, 17221, 17256, 17378, 18092, 18912, 18969, 19005, 19049, 19050, 19051, 19064, 19079, 19107, 19163, 19172, 19195, 19216, 19264, 19267, 19274, 19336, 19382, 19408, 19477, 19545, 19664, 19722, 19744, 19754, 19764, 19819, 19886, 19904, 19922, 19949, 19976, 19998, 20097, 20121, 20252, 20258, 20278, 20337, 20371, 20397, 20403];
const TG_IDS_PER_DAY = 2670000;

export function telegramSince(userId) {
  if (!(userId > 0)) return 0;
  const n = TG_IDS.length;
  let day;
  if (userId <= TG_IDS[0]) day = TG_DAYS[0];
  else if (userId >= TG_IDS[n - 1]) day = TG_DAYS[n - 1] + (userId - TG_IDS[n - 1]) / TG_IDS_PER_DAY;
  else {
    let k = 1;
    while (TG_IDS[k] < userId) k++;
    const t = (userId - TG_IDS[k - 1]) / (TG_IDS[k] - TG_IDS[k - 1]);
    day = TG_DAYS[k - 1] + (TG_DAYS[k] - TG_DAYS[k - 1]) * t;
  }
  return Math.min(day * 86400000, Date.now());
}

export function telegramYear(userId) {
  const ms = telegramSince(userId);
  return ms ? new Date(ms).getFullYear() : 0;
}

const profileCache = new Map(); // uid -> {t, p}
export function forgetProfile(uid) { profileCache.delete(uid); }
export async function libreProfile(uid) {
  const c = profileCache.get(uid);
  if (c && Date.now() - c.t < 60000) return c.p;
  if (!(await window.libre.get('ui.cloudConnected'))) return null;
  try {
    const p = await window.libre.cloud.call('GET', '/v1/profile/' + uid);
    profileCache.set(uid, { t: Date.now(), p });
    return p;
  } catch {
    profileCache.set(uid, { t: Date.now(), p: null });
    return null;
  }
}

function plate(creator) {
  return h('div', { class: 'libre-plate' + (creator ? ' creator' : ' team') },
    h('div', { class: 'lp-badge' }, icon('shieldCheck', 20)),
    h('div', { class: 'lp-texts' },
      h('b', {}, creator ? 'Создатель Libre' : 'Команда Libre'),
      h('div', { class: 'muted small' }, creator ? 'Этот человек сделал Libre. Такой значок только один' : 'Помогал создавать Libre')));
}

function fact(label, value, onclick = null) {
  return h('div', { class: 'lp-fact' + (onclick ? ' click' : ''), onclick }, h('b', {}, value), h('span', { class: 'muted small' }, label));
}

// p — профиль с сервера Libre (может быть null: человек не пользуется Libre или сервер выключен)
export function libreCard(user, p) {
  const uid = user.id;
  const box = h('div', { class: 'libre-card' });
  box.append(h('div', { class: 'info-sec-head' }, h('span', {}, 'Libre')));
  if (isCreator(uid)) box.append(plate(true));
  else if (isTeam(uid)) box.append(plate(false));
  const facts = [];
  const year = telegramYear(uid);
  if (year) facts.push(fact('В Telegram с', '≈ ' + year));
  if (p?.since) facts.push(fact('В Libre с', new Date(p.since * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '')));
  if (p?.views) facts.push(fact('Просмотры', Number(p.views).toLocaleString('ru-RU')));
  if (p?.clan) facts.push(fact('Клан', `[${p.clan.tag}] ${p.clan.name}`, () => emit('libre-profile', uid)));
  if (facts.length) box.append(h('div', { class: 'lp-facts' }, facts));
  const ach = [];
  if (isCreator(uid)) ach.push(['Создатель Libre', '🛡', '#3b6fd8']);
  else if (isTeam(uid)) ach.push(['Команда Libre', '👥', '#5fae8b']);
  if (user.is_premium) ach.push(['Премиум', '⭐', '#d9732b']);
  if (user.verification_status?.is_verified && !isCreator(uid) && !isTeam(uid)) ach.push(['Подтверждён', '✔', '#3d9be0']);
  for (const a of p?.ach || []) {
    const d = ACH[a.id];
    if (d) ach.push([d[0], d[2], d[3], a.desc || d[1]]);
  }
  if (ach.length) box.append(h('div', { class: 'lp-ach' }, ach.map(([name, ic, color, desc]) => h('span', { class: 'lp-chip', style: { '--ach': color }, title: desc || name }, h('span', { class: 'lp-ic' }, ic), name))));
  if (!p && !isCreator(uid) && !isTeam(uid) && !facts.length) return null;
  if (!p) box.append(h('div', { class: 'muted small lp-note' }, uid === state.me?.id ? 'Подключите Libre Cloud (Настройки → Libre Cloud), чтобы появились баннер, статус, достижения и стена.' : 'Пользуется обычным Telegram — баннер, стена и достижения Libre появятся, когда установит Libre.'));
  return box;
}
