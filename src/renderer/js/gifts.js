// Подарки и Libre-NFT — порт PrizmaGifts / PrizmaGiftsSheet / PrizmaGiftCard / PrizmaGiftTransfer / PrizmaCraftPicker.
// Витрина хранится на этом компьютере (как на телефоне), NFT уходят на сервер Libre (/v1/showcase),
// чтобы их видели другие пользователи Libre. Формат полей совпадает с Android-версией.
// Это подарки Libre: их видят только пользователи Libre, в обычном Telegram их нет.
import { h, clear, toast, modal, contextMenu } from './util.js';
import { td, state, on, emit, userName, getUser } from './state.js';
import { stickerView, sweepStickers } from './sticker.js';
import { icon } from './icons.js';
import { avatar } from './chats.js';

export const MAX = 150;
export const NFT_PALETTE = [
  [0x6A5BFF, 0x3CC8FF, 0xFFFFFF, 0xFFFFFF],
  [0xFF6FD8, 0x8A5CFF, 0xFFFFFF, 0xFFFFFF],
  [0x34E0A1, 0x3FB6F0, 0xFFFFFF, 0xFFFFFF],
  [0xFF9A5A, 0xB15BFF, 0xFFFFFF, 0xFFFFFF],
  [0xFF3CAC, 0x2B86C5, 0xFFFFFF, 0xFFFFFF],
  [0xFFD24A, 0xFF7A18, 0x1A1A1A, 0xFFFFFF],
  [0x00C2A8, 0x0E8F7E, 0xFFFFFF, 0xFFFFFF],
  [0xE64B7A, 0x7A1FA2, 0xFFFFFF, 0xFFFFFF],
  [0x2E6BFF, 0x23D5C9, 0xFFFFFF, 0xFFFFFF],
  [0x9E9E9E, 0x404040, 0xFFFFFF, 0xFFFFFF],
];
export const NFT_NAMES = ['Призма', 'Аметист', 'Изумруд', 'Закат', 'Фуксия', 'Золото', 'Нефрит', 'Рубин', 'Океан', 'Графит'];
const NFT_TOTALS = [2000, 3000, 5000, 8000, 10000, 15000, 25000, 50000];
const CRAFT_CHANCE = 250; // ‰ за каждый подарок, как CRAFT_CHANCE_PERMILLE
const CARD_PROTO = 'LG1;';
const BIT0 = '‌', BIT1 = '‍';

const api = (method, path, body) => window.libre.cloud.call(method, path, body);
const big = (v) => '#big:' + String(v);
export const hex = (n) => '#' + ((Number(n) >>> 0) & 0xFFFFFF).toString(16).padStart(6, '0');

// ---------- каталог Telegram ----------

let catalog = null; // Map giftId(строка) -> gift
let catalogP = null;

export function loadCatalog() {
  if (catalog) return Promise.resolve(catalog);
  if (!catalogP) {
    catalogP = td({ _: 'getAvailableGifts' }).then((r) => {
      catalog = new Map();
      for (const a of r.gifts || []) if (a.gift?.id) catalog.set(String(a.gift.id), { ...a.gift, title: a.title || '' });
      return catalog;
    }).catch((e) => { catalogP = null; throw e; });
  }
  return catalogP;
}

export function findGift(id) {
  return catalog?.get(String(id)) || null;
}

function giftByDoc(doc) {
  if (!catalog) return null;
  for (const g of catalog.values()) if (String(g.sticker?.id) === String(doc)) return g;
  return null;
}

function supplyTotal(g, giftId) {
  const total = g?.overall_limits?.total_count;
  if (total > 0) return total;
  let seed = 0n;
  try { seed = BigInt(String(giftId || g?.id || 0)); } catch { seed = 0n; }
  if (seed < 0n) seed = -seed;
  return NFT_TOTALS[Number(seed % BigInt(NFT_TOTALS.length))];
}

export function parseNum(s, inst, g, giftId) {
  const m = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(s || '');
  if (m) return [Number(m[1]), Number(m[2])];
  const total = supplyTotal(g, giftId);
  return [(Math.abs(Number(inst) || 0) % Math.max(1, total)) + 1, total];
}

// ---------- моя витрина (на этом компьютере) ----------

let mine = null; // { list: [{giftId, inst, up, num, style, crafted, attr}], next, pins: ['p-1'] }

function key() { return 'ui.gifts.' + (state.me?.id || 0); }

export async function myGifts() {
  if (!mine) {
    const v = await window.libre.get(key());
    mine = v && Array.isArray(v.list) ? v : { list: [], next: -1, pins: [] };
    mine.pins ||= [];
  }
  return mine;
}

async function save(sync = true) {
  await window.libre.set(key(), mine);
  emit('gifts-changed');
  if (sync) syncSoon();
}

function nextInst() {
  const v = Number(mine.next) || -1;
  mine.next = v - 1;
  return v;
}

// после переноса с телефона — перечитать витрину и отправить NFT на сервер
export async function reloadGifts() {
  mine = null;
  await myGifts();
  emit('gifts-changed');
  syncSoon();
}

export async function addGift(giftId) {
  await myGifts();
  if (mine.list.length >= MAX) { toast(`На витрине уже ${MAX} подарков`, 'bad'); return null; }
  const item = { giftId: String(giftId), inst: nextInst(), up: false, num: '', style: 0, crafted: false, attr: '' };
  mine.list.unshift(item);
  await save(false);
  return item;
}

export async function removeInst(inst) {
  await myGifts();
  mine.list = mine.list.filter((x) => x.inst !== inst);
  mine.pins = mine.pins.filter((p) => p !== 'p' + inst);
  await save();
}

async function removeOne(giftId) {
  await myGifts();
  // как на телефоне: сначала убираем обычные копии, NFT — последними
  const idx = [...mine.list].reverse().findIndex((x) => x.giftId === String(giftId) && !x.up);
  const realIdx = idx >= 0 ? mine.list.length - 1 - idx : mine.list.findLastIndex((x) => x.giftId === String(giftId));
  if (realIdx < 0) return;
  const [it] = mine.list.splice(realIdx, 1);
  mine.pins = mine.pins.filter((p) => p !== 'p' + it.inst);
  await save(it.up);
}

function rollNumber(item) {
  const g = findGift(item.giftId);
  const total = supplyTotal(g, item.giftId);
  item.num = `${1 + Math.floor(Math.random() * Math.max(1, total))}/${total}`;
}

export async function upgrade(item) {
  item.up = true;
  item.style = Math.floor(Math.random() * NFT_PALETTE.length);
  rollNumber(item);
  await save();
}

// ---------- сервер Libre ----------

let syncTimer = null;
export function syncSoon() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncShowcase, 1500);
}

async function cloudOn() {
  return !!(await window.libre.get('ui.cloudConnected'));
}

export async function showcaseForCloud() {
  await myGifts();
  return mine.list.filter((x) => x.up).map((x) => ({
    inst: x.inst,
    giftId: big(x.giftId),
    attr: x.attr || '',
    num: x.num || '',
    style: x.style | 0,
    crafted: !!x.crafted,
    ...(findGift(x.giftId)?.title ? { title: findGift(x.giftId).title } : {}),
    pinned: mine.pins.indexOf('p' + x.inst),
  }));
}

async function syncShowcase() {
  if (!(await cloudOn())) return;
  try {
    await loadCatalog().catch(() => null);
    const r = await api('PUT', '/v1/showcase', { gifts: await showcaseForCloud() });
    // сервер следит, чтобы номер NFT был у одного владельца, и может выдать новый
    let changed = false;
    for (const f of r.fixes || []) {
      const it = mine.list.find((x) => String(x.inst) === String(f.inst));
      if (it && f.num) { it.num = f.num; changed = true; }
    }
    if (changed) await save(false);
  } catch { /* повторим при следующем изменении */ }
}

const showcaseCache = new Map(); // uid -> {t, gifts}
export async function showcaseOf(uid) {
  const c = showcaseCache.get(uid);
  if (c && Date.now() - c.t < 60000) return c.gifts;
  if (!(await cloudOn())) return [];
  try {
    const r = await api('GET', '/v1/showcase/' + uid);
    const gifts = Array.isArray(r.gifts) ? r.gifts : [];
    showcaseCache.set(uid, { t: Date.now(), gifts });
    return gifts;
  } catch {
    return [];
  }
}

// входящие подарки от друзей (PrizmaGiftTransfer.checkInbox)
let inboxBusy = false;
export async function checkInbox() {
  if (inboxBusy || !state.me || !(await cloudOn())) return;
  inboxBusy = true;
  lastInbox = Date.now();
  try {
    const r = await api('GET', '/v1/gift/inbox');
    const items = r.gifts || [];
    if (!items.length) return;
    await myGifts();
    const rx = new Set((await window.libre.get('ui.giftsRx')) || []);
    let got = 0, lastFrom = null, lastTitle = null;
    const fresh = [];
    for (const it of items) {
      const g = it.gift || {};
      if (g.card) rememberCard(g.card, g);
      if (rx.has(it.id)) { api('POST', '/v1/gift/ack/' + it.id).catch(() => {}); continue; }
      if (mine.list.length >= MAX) { toast('Витрина заполнена — освободите место, чтобы получить подарки друзей', 'bad'); break; }
      const item = { giftId: String(g.giftId), inst: nextInst(), up: !!g.upgraded, num: g.upgraded ? g.num || '' : '', style: g.upgraded ? (g.style | 0) : 0, crafted: !!g.crafted, attr: g.attr || '', title: g.title || '' };
      mine.list.unshift(item);
      rx.add(it.id);
      api('POST', '/v1/gift/ack/' + it.id).catch(() => {});
      got++;
      const from = await getUser(it.from).catch(() => null);
      lastFrom = from ? from.first_name : null;
      lastTitle = g.title || 'подарок';
      fresh.push({ item, from });
    }
    await window.libre.set('ui.giftsRx', [...rx].slice(-500));
    if (got) {
      await save();
      emit('gifts-changed');
      celebrate(fresh);
    }
  } catch { /* сервер недоступен — проверим позже */ } finally {
    inboxBusy = false;
  }
}

// ---------- карточки подарков в сообщениях (PrizmaGiftCard) ----------

const cards = new Map(); // cardId -> gift json | Promise

function rememberCard(id, gift) {
  if (!id || !gift) return;
  cards.set(String(id), gift);
  window.libre.get('ui.giftCards').then((all) => {
    const o = all || {};
    o[String(id)] = gift;
    const keys = Object.keys(o);
    if (keys.length > 300) for (const k of keys.slice(0, keys.length - 300)) delete o[k];
    window.libre.set('ui.giftCards', o);
  });
}

export function hideCard(cardId) {
  let out = '';
  for (const ch of CARD_PROTO + cardId) {
    const b = ch.charCodeAt(0);
    for (let i = 7; i >= 0; i--) out += ((b >> i) & 1) ? BIT1 : BIT0;
  }
  return out;
}

export function cardIdOf(text) {
  if (!text || text.length < 40) return 0;
  const last = text[text.length - 1];
  if (last !== BIT0 && last !== BIT1) return 0;
  let start = text.length;
  while (start > 0 && (text[start - 1] === BIT0 || text[start - 1] === BIT1)) start--;
  const bits = text.length - start;
  if (bits % 8 || bits > 256) return 0;
  let s = '';
  for (let i = start; i < text.length; i += 8) {
    let v = 0;
    for (let k = 0; k < 8; k++) v = (v << 1) | (text[i + k] === BIT1 ? 1 : 0);
    s += String.fromCharCode(v);
  }
  if (!s.startsWith(CARD_PROTO)) return 0;
  const id = s.slice(CARD_PROTO.length);
  return /^\d{1,18}$/.test(id) ? id : 0;
}

export function stripCard(text) {
  return text.replace(/[‌‍]+$/, '');
}

async function cardGift(id) {
  if (cards.has(id)) return cards.get(id);
  const p = (async () => {
    const saved = (await window.libre.get('ui.giftCards')) || {};
    if (saved[id]) return saved[id];
    if (!(await cloudOn())) return null;
    const r = await api('GET', '/v1/card/' + id).catch(() => null);
    if (r?.gift) { rememberCard(id, r.gift); return r.gift; }
    return null;
  })();
  cards.set(id, p);
  return p;
}

// карточка подарка под текстом сообщения «🎁 Дарю тебе…»
export function giftCardFor(cardId, m = null) {
  const box = h('div', { class: 'gift-msg-card' });
  Promise.all([cardGift(String(cardId)), loadCatalog().catch(() => null)]).then(async ([g]) => {
    if (!g) { box.remove(); return; }
    const item = { giftId: String(g.giftId), inst: -1e15 - Number(cardId), up: !!g.upgraded, num: g.num, style: g.style | 0, crafted: !!g.crafted, title: g.title };
    const fromId = m?.sender_id?.user_id;
    const from = fromId ? (state.users.get(fromId) || await getUser(fromId).catch(() => null)) : null;
    const out = !!m?.is_outgoing;
    box.append(
      h('div', { class: 'gmc-head' }, from ? avatar(from, 24) : icon('gift', 20), h('span', {}, out ? 'Вы подарили' : `Подарок от ${from ? from.first_name : 'друга'}`)),
      giftTile(item, { big: true, onclick: () => viewOnly(item) }),
      h('div', { class: 'gmc-title' }, titleOf(item)),
      ...(item.up ? [h('div', { class: 'gmc-nft' }, 'Коллекционный NFT' + ' · #' + parseNum(item.num, item.inst, findGift(item.giftId), item.giftId)[0].toLocaleString('ru-RU'))] : []),
      h('div', { class: 'gift-msg-sub' }, out ? 'Уже в витрине получателя' : 'Уже в вашей витрине Libre'));
  });
  return box;
}

// ---------- отрисовка ----------

export function titleOf(item) {
  return item.title || findGift(item.giftId)?.title || 'Подарок Libre';
}

export function styleOf(item) {
  const i = Number.isInteger(item.style) ? item.style : Math.abs(Number(item.inst) || 0) % NFT_PALETTE.length;
  return Math.max(0, Math.min(NFT_PALETTE.length - 1, i));
}

// плитка подарка: NFT — с фоном коллекции и номером, обычный — как в Telegram
export function giftTile(item, { big = false, onclick = null, count = 0, pinned = false, still = false } = {}) {
  const g = findGift(item.giftId);
  const tile = h('div', { class: 'gift-tile' + (item.up ? ' nft' : '') + (big ? ' big' : '') + (onclick ? ' click' : ''), onclick });
  if (item.up) {
    const [c, e] = NFT_PALETTE[styleOf(item)];
    tile.style.background = `radial-gradient(circle at 50% 42%, ${hex(c)} 0%, ${hex(e)} 78%)`;
    tile.append(h('div', { class: 'gift-pattern' }));
  } else if (g?.background) {
    tile.style.background = `radial-gradient(circle at 50% 42%, ${hex(g.background.center_color)} 0%, ${hex(g.background.edge_color)} 85%)`;
  }
  // в больших сетках (каталог) анимация только при наведении — иначе сотня Lottie съедает память
  tile.append(g?.sticker ? stickerView(g.sticker, { cls: 'gift-st', animate: !still }) : h('div', { class: 'gift-st' }, h('div', { class: 'st-emoji' }, '🎁')));
  if (still && g?.sticker) {
    let anim = null;
    const st = tile.querySelector('.gift-st');
    let mo = null;
    tile.addEventListener('mouseenter', () => {
      if (anim) return;
      anim = stickerView(g.sticker, { cls: 'gift-st gift-st-live' });
      mo = new MutationObserver(() => { if (anim?.classList.contains('has-tgs')) st.style.visibility = 'hidden'; });
      mo.observe(anim, { attributes: true, attributeFilter: ['class'] });
      st.after(anim);
    });
    tile.addEventListener('mouseleave', () => { if (!anim) return; mo?.disconnect(); anim.remove(); anim = null; sweepStickers(); st.style.visibility = ''; });
  }
  if (item.up) {
    const [n] = parseNum(item.num, item.inst, g, item.giftId);
    tile.append(h('div', { class: 'gift-num' }, '#' + n.toLocaleString('ru-RU')));
    if (item.crafted) tile.append(h('div', { class: 'gift-ribbon' }, 'крафт'));
  } else if (g?.star_count) tile.append(h('div', { class: 'gift-price' }, '⭐ ' + g.star_count.toLocaleString('ru-RU')));
  if (count > 1) tile.append(h('div', { class: 'gift-count' }, '×' + count));
  if (pinned) tile.append(h('div', { class: 'gift-pin' }, icon('pin', 12)));
  if (big) tile.append(h('div', { class: 'gift-title' }, titleOf(item)));
  return tile;
}

// подарок из Telegram (получен по-настоящему)
function tgGiftTile(rg) {
  const sg = rg.gift;
  if (sg?._ === 'sentGiftUpgraded') {
    const u = sg.gift;
    const tile = h('div', { class: 'gift-tile nft tg' });
    const c = u.backdrop?.colors;
    if (c) tile.style.background = `radial-gradient(circle at 50% 42%, ${hex(c.center_color)} 0%, ${hex(c.edge_color)} 78%)`;
    tile.append(h('div', { class: 'gift-pattern' }));
    if (u.model?.sticker) tile.append(stickerView(u.model.sticker, { cls: 'gift-st' }));
    tile.append(h('div', { class: 'gift-num' }, '#' + (u.number || 0).toLocaleString('ru-RU')));
    tile.title = `${u.title} #${u.number} · ${u.model?.name || ''} · ${u.backdrop?.name || ''}`;
    return tile;
  }
  const g = sg?.gift;
  const tile = h('div', { class: 'gift-tile tg' });
  if (g?.background) tile.style.background = `radial-gradient(circle at 50% 42%, ${hex(g.background.center_color)} 0%, ${hex(g.background.edge_color)} 85%)`;
  if (g?.sticker) tile.append(stickerView(g.sticker, { cls: 'gift-st' }));
  if (g?.star_count) tile.append(h('div', { class: 'gift-price' }, '⭐ ' + g.star_count.toLocaleString('ru-RU')));
  return tile;
}

// ---------- окна ----------

function popup(title, ...content) {
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(); } });
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  back.append(h('div', { class: 'modal gifts-modal' },
    h('div', { class: 'gm-head' }, h('h2', {}, title), h('button', { class: 'icon-btn', title: 'Закрыть', onclick: close }, icon('close'))),
    ...content));
  document.body.append(back);
  return { back, close };
}

// витрина подарков: каталог Telegram, клик — добавить копию, ПКМ — убрать одну (PrizmaGiftsSheet)
export async function openStore() {
  const grid = h('div', { class: 'gift-grid store' }, h('div', { class: 'empty' }, 'Загрузка подарков…'));
  const counter = h('span', { class: 'muted' });
  popup('Витрина подарков',
    h('p', { class: 'muted small' }, 'Нажмите на подарок — копия появится в вашем профиле. Правая кнопка — убрать одну. Чтобы улучшить подарок в NFT, откройте его в профиле. NFT видны другим пользователям Libre.'),
    h('div', { class: 'gm-bar' }, counter),
    grid);
  const draw = async () => {
    await myGifts();
    counter.textContent = `На витрине: ${mine.list.length} из ${MAX}`;
    const counts = new Map();
    for (const x of mine.list) counts.set(x.giftId, (counts.get(x.giftId) || 0) + 1);
    clear(grid);
    for (const g of catalog.values()) {
      const item = { giftId: String(g.id), inst: 0, up: false };
      const tile = giftTile(item, { still: true, count: counts.get(String(g.id)) || 0, onclick: async () => { if (await addGift(g.id)) { toast(`«${g.title || 'Подарок'}» добавлен в профиль`); draw(); } } });
      if (counts.get(String(g.id))) tile.classList.add('owned');
      tile.addEventListener('contextmenu', async (e) => { e.preventDefault(); await removeOne(g.id); draw(); });
      tile.title = (g.title || 'Подарок') + (g.star_count ? ` · ⭐ ${g.star_count}` : '');
      grid.append(tile);
    }
    if (!catalog.size) grid.append(h('div', { class: 'empty' }, 'Telegram не прислал список подарков.'));
  };
  try { await loadCatalog(); draw(); } catch (e) { clear(grid).append(h('div', { class: 'empty' }, 'Не удалось загрузить подарки: ' + e.message)); }
}

// карточка своего подарка: улучшить, фон, закрепить, надеть, передать, крафт, убрать
export async function openGift(item) {
  await myGifts();
  await loadCatalog().catch(() => null);
  const g = findGift(item.giftId);
  const body = h('div', { class: 'gift-detail' });
  const { close } = popup(titleOf(item), body);
  const draw = () => {
    const [n, total] = parseNum(item.num, item.inst, g, item.giftId);
    const pinned = mine.pins.includes('p' + item.inst);
    clear(body).append(
      giftTile(item, { big: true }),
      h('div', { class: 'gift-facts' },
        item.up ? fact('Номер', `${n.toLocaleString('ru-RU')} из ${total.toLocaleString('ru-RU')}`) : fact('Тип', 'Обычный подарок'),
        item.up ? fact('Фон', NFT_NAMES[styleOf(item)]) : null,
        item.crafted ? fact('Происхождение', 'Создан крафтом') : null,
        g?.star_count ? fact('Цена в Telegram', '⭐ ' + g.star_count.toLocaleString('ru-RU')) : null,
        fact('Где видно', item.up ? 'В профиле — всем пользователям Libre' : 'В профиле — на этом компьютере')),
      h('div', { class: 'gift-actions' }, ...[
        !item.up ? h('button', { class: 'btn primary', onclick: async () => { await upgrade(item); toast('Подарок улучшен в Libre-NFT'); draw(); } }, 'Улучшить в NFT') : null,
        item.up ? h('button', { class: 'btn', onclick: () => pickStyle(item, draw) }, 'Сменить фон') : null,
        h('button', { class: 'btn', onclick: async () => {
          if (pinned) mine.pins = mine.pins.filter((p) => p !== 'p' + item.inst);
          else mine.pins.unshift('p' + item.inst);
          await save(item.up);
          draw();
        } }, pinned ? 'Открепить' : 'Закрепить сверху'),
        item.up ? h('button', { class: 'btn', onclick: () => wearGift(item) }, 'Надеть у имени') : null,
        item.up ? h('button', { class: 'btn', onclick: () => craft(item, close) }, 'Крафт') : null,
        h('button', { class: 'btn', onclick: () => transfer(item, close) }, 'Передать другу'),
        h('button', { class: 'btn danger', onclick: async () => { await removeInst(item.inst); close(); } }, 'Убрать с витрины'),
      ].filter(Boolean)));
  };
  draw();
}

function fact(label, value) {
  return h('div', { class: 'gift-fact' }, h('span', { class: 'muted' }, label), h('b', {}, value));
}

function pickStyle(item, done) {
  const { close } = popup('Фон NFT', h('div', { class: 'gift-grid styles' }, NFT_PALETTE.map((p, i) => {
    const b = h('button', { class: 'style-chip' + (styleOf(item) === i ? ' on' : ''), style: { background: `radial-gradient(circle, ${hex(p[0])}, ${hex(p[1])})` }, onclick: async () => {
      item.style = i;
      await save();
      close();
      done();
    } }, h('span', {}, NFT_NAMES[i]));
    return b;
  })));
}

// «надеть» NFT у имени — видно другим пользователям Libre (PrizmaPresence.setMyWear)
export async function wearGift(item) {
  const g = findGift(item.giftId);
  if (!g?.sticker?.id) { toast('Подарок ещё не загрузился', 'bad'); return; }
  const [n] = parseNum(item.num, item.inst, g, item.giftId);
  const p = NFT_PALETTE[styleOf(item)];
  const wear = { id: big(item.inst), doc: big(g.sticker.id), pattern: big(g.sticker.id), colors: p.slice(), title: titleOf(item), num: n };
  await window.libre.set('ui.giftWear.' + state.me.id, { giftId: item.giftId, inst: item.inst, doc: String(g.sticker.id), title: titleOf(item), num: n, style: styleOf(item) });
  emit('wear-changed');
  if (await cloudOn()) {
    try { await api('PUT', '/v1/wear', wear); toast('Подарок у имени — его видят пользователи Libre'); } catch (e) { toast('Сохранено здесь, но сервер Libre не ответил: ' + e.message, 'bad'); }
  } else toast('Подарок у имени. Чтобы его видели другие, подключите Libre Cloud');
}

export async function takeOffWear() {
  await window.libre.set('ui.giftWear.' + state.me.id, null);
  emit('wear-changed');
  if (await cloudOn()) api('PUT', '/v1/wear', {}).catch(() => {});
}

let wearCache = null;
export async function myWear() {
  wearCache = state.me ? (await window.libre.get('ui.giftWear.' + state.me.id)) || null : null;
  return wearCache;
}
export function myWearSync() {
  return wearCache;
}

// значок «надетого» подарка у имени: сначала из каталога, иначе как кастомный эмодзи
export function wearIcon(wear, size = 18) {
  const box = h('span', { class: 'wear-badge', title: (wear.title || 'Подарок Libre') + (wear.num ? ' #' + wear.num : '') });
  box.style.width = box.style.height = size + 'px';
  loadCatalog().then(() => {
    const g = giftByDoc(wear.doc);
    if (g?.sticker) box.append(stickerView(g.sticker, { cls: 'wear-st', animate: false }));
  }).catch(() => {});
  return box;
}

// передача подарка другу через сервер Libre (PrizmaGiftTransfer)
// кто из этих людей пользуется Libre: сервер отвечает только про своих пользователей
const libreKnown = new Map(); // uid -> {t, yes}
export async function libreUsers(ids) {
  const out = new Set();
  const ask = [];
  for (const id of ids) {
    const k = libreKnown.get(id);
    if (k && Date.now() - k.t < 10 * 60000) { if (k.yes) out.add(id); } else ask.push(id);
  }
  for (let i = 0; i < ask.length; i += 200) {
    const part = ask.slice(i, i + 200);
    try {
      const r = await api('POST', '/v1/presence', { ids: part });
      for (const id of part) {
        const yes = !!r.users?.[String(id)];
        libreKnown.set(id, { t: Date.now(), yes });
        if (yes) out.add(id);
      }
    } catch { /* сервер недоступен — отметок не будет */ }
  }
  return out;
}

function pickRow(uid, name, isLibre, onclick) {
  const u = state.users.get(uid) || { id: uid, first_name: name };
  return h('button', { class: 'pick-row' + (isLibre ? ' libre' : ' off'), onclick, title: isLibre ? 'Пользуется Libre' : 'Не пользуется Libre' },
    avatar(u, 36), h('span', { class: 'pr-name' }, name), isLibre ? h('span', { class: 'pr-libre' }, icon('sparkle', 14), 'Libre') : h('span', { class: 'pr-off muted small' }, 'нет Libre'));
}

async function transfer(item, closeParent) {
  const chats = [...state.chats.values()].filter((c) => c.type?._ === 'chatTypePrivate' && c.type.user_id !== state.me.id && state.users.get(c.type.user_id)?.type?._ === 'userTypeRegular');
  if (!chats.length) { toast('Нет личных чатов, кому можно передать', 'bad'); return; }
  const list = h('div', { class: 'pick-list' });
  const search = h('input', { class: 'search-in', placeholder: 'Поиск', oninput: () => draw() });
  const { close } = popup('Кому передать «' + titleOf(item) + '»?', h('div', { class: 'pick-gift' }, giftTile(item, {}), h('div', { class: 'muted small' }, 'Подарок можно передать только тому, у кого стоит Libre — такие люди отмечены значком.')), search, list);
  const libre = await libreUsers(chats.map((c) => c.type.user_id));
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const shown = chats.filter((c) => !q || c.title.toLowerCase().includes(q))
      .sort((a, b) => Number(libre.has(b.type.user_id)) - Number(libre.has(a.type.user_id))).slice(0, 120);
    clear(list).append(...shown.map((c) => pickRow(c.type.user_id, c.title, libre.has(c.type.user_id), () => send(c.type.user_id, c.title))));
  };
  const send = async (to, name) => {
    if (!(await cloudOn())) { toast('Сначала подключите Libre Cloud (Настройки → Libre Cloud)', 'bad'); return; }
    if (!libre.has(to)) { toast(`${name} пока не пользуется Libre — передать подарок нельзя. Пусть установит Libre, и подарок можно будет передать.`, 'bad'); return; }
    const ok = await modal({ title: 'Передать подарок?', text: `«${titleOf(item)}» уйдёт ${name} и исчезнет из вашей витрины. ${name} должен пользоваться Libre.`, ok: 'Передать' });
    if (!ok) return;
    const gift = { giftId: big(item.giftId), upgraded: !!item.up, attr: item.attr || '', num: item.num || '', style: styleOf(item), crafted: !!item.crafted, title: titleOf(item) };
    try {
      const r = await api('POST', '/v1/gift/send', { to, gift });
      rememberCard(r.card, { ...gift, giftId: item.giftId });
      await removeInst(item.inst);
      const chat = await td({ _: 'createPrivateChat', user_id: to, force: false });
      const text = `🎁 Дарю тебе «${titleOf(item)}» — подарок уже в твоей витрине Libre` + (r.card ? hideCard(r.card) : '');
      await td({ _: 'sendMessage', chat_id: chat.id, input_message_content: { _: 'inputMessageText', text: { _: 'formattedText', text, entities: [] } } }).catch(() => {});
      toast(`Подарок передан — ${name} увидит его в своей витрине`);
      close();
      closeParent?.();
    } catch (e) {
      toast(e.status === 404 || /not a libre user/i.test(e.message) ? `${name} пока не пользуется Libre — подарок остаётся у вас` : e.status === 409 ? `Витрина ${name} переполнена` : 'Не удалось передать: ' + e.message + '. Подарок остаётся у вас', 'bad');
    }
  };
  draw();
  search.focus();
}

// крафт: несколько NFT одной коллекции превращаются в один особый (шанс 25% за каждый)
async function craft(item, closeParent) {
  const same = mine.list.filter((x) => x.up && x.giftId === item.giftId && !x.crafted);
  if (same.length < 2) { toast('Для крафта нужно минимум 2 NFT этого подарка без крафта', 'bad'); return; }
  const chosen = new Set([item.inst]);
  const grid = h('div', { class: 'gift-grid' });
  const info = h('p', { class: 'muted small' });
  const go = h('button', { class: 'btn primary' }, 'Скрафтить');
  const { close } = popup('Крафт', h('p', { class: 'muted small' }, 'Выберите от 2 до 4 NFT. Они сгорят; с шансом 25% за каждый получится новый NFT с пометкой «крафт».'), grid, info, go);
  const draw = () => {
    clear(grid).append(...same.map((x) => {
      const t = giftTile(x, { still: true, onclick: () => { if (chosen.has(x.inst)) chosen.delete(x.inst); else if (chosen.size < 4) chosen.add(x.inst); draw(); } });
      if (chosen.has(x.inst)) t.classList.add('chosen');
      return t;
    }));
    info.textContent = `Выбрано: ${chosen.size} · шанс ${Math.min(100, chosen.size * CRAFT_CHANCE / 10)}%`;
    go.disabled = chosen.size < 2;
  };
  go.onclick = async () => {
    const inputs = mine.list.filter((x) => chosen.has(x.inst));
    const ok = await modal({ title: 'Скрафтить?', text: `${inputs.length} NFT сгорят в любом случае. Шанс успеха ${Math.min(100, inputs.length * CRAFT_CHANCE / 10)}%.`, ok: 'Крафт', danger: true });
    if (!ok) return;
    mine.list = mine.list.filter((x) => !chosen.has(x.inst));
    mine.pins = mine.pins.filter((p) => !inputs.some((x) => p === 'p' + x.inst));
    const win = Math.random() * 1000 < Math.min(1000, inputs.length * CRAFT_CHANCE);
    if (win) {
      const it = { giftId: item.giftId, inst: nextInst(), up: true, num: '', style: inputs[Math.floor(Math.random() * inputs.length)].style | 0, crafted: true, attr: '' };
      rollNumber(it);
      mine.list.unshift(it);
    }
    await save();
    close();
    closeParent?.();
    toast(win ? 'Получилось! Новый NFT уже в витрине' : 'Не повезло — подарки сгорели', win ? '' : 'bad');
  };
  draw();
}

// ---------- блок подарков в профиле ----------

function arrange(items, pins) {
  const pinned = items.filter((x) => pins.includes('p' + x.inst)).sort((a, b) => pins.indexOf('p' + a.inst) - pins.indexOf('p' + b.inst));
  return [...pinned, ...items.filter((x) => !pins.includes('p' + x.inst))];
}

export function giftsSection(uid) {
  const isMe = uid === state.me?.id;
  const grid = h('div', { class: 'gift-grid profile' }, h('div', { class: 'empty small' }, 'Загрузка подарков…'));
  const head = h('div', { class: 'info-sec-head' }, h('span', {}, 'Подарки'),
    isMe ? h('button', { class: 'btn small', onclick: openStore }, 'Витрина') : null);
  const box = h('div', { class: 'gifts-section' }, head, grid);
  const draw = async () => {
    await loadCatalog().catch(() => null);
    const tiles = [];
    if (isMe) {
      await myGifts();
      for (const x of arrange(mine.list, mine.pins)) tiles.push(giftTile(x, { onclick: () => openGift(x), pinned: mine.pins.includes('p' + x.inst) }));
    } else {
      const list = await showcaseOf(uid);
      const pins = list.filter((x) => x.pinned >= 0).sort((a, b) => a.pinned - b.pinned).map((x) => 'p' + x.inst);
      for (const x of arrange(list.map((r) => ({ giftId: String(r.giftId), inst: r.inst, up: true, num: r.num, style: r.style | 0, crafted: !!r.crafted, title: r.title })), pins)) {
        tiles.push(giftTile(x, { pinned: pins.includes('p' + x.inst), onclick: () => viewOnly(x) }));
      }
    }
    // настоящие подарки Telegram, сохранённые в профиле
    try {
      const r = await td({ _: 'getReceivedGifts', business_connection_id: '', owner_id: { _: 'messageSenderUser', user_id: uid }, collection_id: 0, exclude_unsaved: !isMe, offset: '', limit: 60 });
      for (const rg of r.gifts || []) tiles.push(tgGiftTile(rg));
    } catch { /* подарки скрыты или недоступны */ }
    clear(grid);
    if (!tiles.length) grid.append(h('div', { class: 'empty small' }, isMe ? 'Пока нет подарков. Откройте «Витрину», чтобы добавить.' : 'Подарков нет'));
    else grid.append(...tiles);
  };
  draw();
  if (isMe) {
    const off = on('gifts-changed', () => { if (!box.isConnected) { off?.(); return; } draw(); });
  }
  return box;
}

function viewOnly(item) {
  const g = findGift(item.giftId);
  const [n, total] = parseNum(item.num, item.inst, g, item.giftId);
  popup(titleOf(item), h('div', { class: 'gift-detail' }, giftTile(item, { big: true }),
    h('div', { class: 'gift-facts' },
      fact('Номер', `${n.toLocaleString('ru-RU')} из ${total.toLocaleString('ru-RU')}`),
      fact('Фон', NFT_NAMES[styleOf(item)]),
      item.crafted ? fact('Происхождение', 'Создан крафтом') : null,
      fact('Что это', 'Libre-NFT — подарок внутри Libre'))));
}

// ---------- запуск ----------

export function initGifts() {
  on('wear-changed', () => myWear().then(() => emit('user', state.me)));
  on('ready', () => {
    mine = null;
    myWear().then((w) => { if (w) emit('user', state.me); });
    setTimeout(() => { checkInbox(); syncSoon(); }, 8000);
  });
  setInterval(() => checkInbox(), 2 * 60 * 1000);
  // пришла открытка с подарком — забираем подарок в витрину сразу, не дожидаясь проверки по таймеру
  on('updateNewMessage', ({ message: m }) => {
    if (m.is_outgoing || m.content?._ !== 'messageText' || !cardIdOf(m.content.text.text)) return;
    setTimeout(() => checkInbox(), 1500);
  });
  window.addEventListener('focus', () => { if (Date.now() - lastInbox > 30000) checkInbox(); });
}
let lastInbox = 0;

// Подарить подарок другому человеку из каталога (как PrizmaGiftTransfer, но новый подарок, а не из своей витрины).
// Подарки Libre бесплатные: звёзды Telegram не списываются, подарок увидят пользователи Libre.
export async function sendGiftTo(uid, name, startMode = 'libre') {
  if (startMode !== 'tg' && !(await cloudOn())) { toast('Сначала подключите Libre Cloud (Настройки → Libre Cloud) — или подарите настоящий подарок за звёзды', 'bad'); startMode = 'tg'; }
  const grid = h('div', { class: 'gift-grid store' }, h('div', { class: 'empty' }, 'Загрузка подарков…'));
  const nft = h('input', { type: 'checkbox' });
  const hint = h('p', { class: 'muted small' });
  const nftRow = h('label', { class: 'wp-toggle' }, nft, h('span', {}, 'Сразу коллекционный NFT (случайные номер и фон)'));
  const who = state.users.get(uid) || { id: uid, first_name: name };
  let mode = startMode;
  const tabs = h('div', { class: 'wp-tabs gift-mode' });
  const { close } = popup(`Подарок для ${name}`, h('div', { class: 'pick-gift' }, avatar(who, 44), h('div', {}, h('b', {}, name), h('div', { class: 'muted small' }, 'получатель'))), tabs, hint, nftRow, grid);
  try { await loadCatalog(); } catch (e) { clear(grid).append(h('div', { class: 'empty' }, 'Не удалось загрузить подарки: ' + e.message)); return; }
  const { loadBalance, starsText } = await import('./wallet.js');
  await loadBalance().catch(() => null);
  const draw = () => {
    clear(tabs).append(
      h('button', { class: 'wp-tab' + (mode === 'libre' ? ' on' : ''), onclick: () => { mode = 'libre'; draw(); } }, 'Libre — бесплатно'),
      h('button', { class: 'wp-tab' + (mode === 'tg' ? ' on' : ''), onclick: () => { mode = 'tg'; draw(); } }, 'Telegram — за звёзды'));
    hint.textContent = mode === 'libre'
      ? 'Подарок появится в витрине Libre у получателя, а в чат уйдёт открытка. Звёзды не тратятся; увидят пользователи Libre.'
      : `Настоящий подарок Telegram: его увидят все, даже без Libre. Цена списывается с вашего баланса звёзд (сейчас ⭐ ${starsText()}).`;
    nftRow.hidden = mode !== 'libre';
    clear(grid);
    for (const g of catalog.values()) {
      if (mode === 'tg' && !g.star_count) continue;
      const tile = giftTile({ giftId: String(g.id), inst: 0, up: false }, { still: true, onclick: () => (mode === 'libre' ? send(g) : sendReal(g)) });
      tile.title = (g.title || 'Подарок') + (g.star_count ? ` · ⭐ ${g.star_count}` : '');
      grid.append(tile);
    }
    if (!grid.children.length) grid.append(h('div', { class: 'empty' }, 'Telegram не прислал список подарков.'));
  };
  draw();
  // настоящий подарок Telegram: списывает звёзды с баланса, поэтому спрашиваем явно
  async function sendReal(g) {
    const title = g.title || 'Подарок';
    const can = await td({ _: 'canSendGift', gift_id: String(g.id) }).catch((e) => ({ _: 'canSendGiftResultFail', reason: { text: e.message } }));
    if (can._ === 'canSendGiftResultFail') { toast('Этот подарок сейчас нельзя отправить: ' + (can.reason?.text || ''), 'bad'); return; }
    const r = await modal({ title: 'Отправить подарок Telegram?', text: `«${title}» для ${name}. С вашего баланса спишется ⭐ ${g.star_count.toLocaleString('ru-RU')} (сейчас ⭐ ${starsText()}). Отменить отправку нельзя.`,
      fields: [{ name: 'text', label: 'Подпись (необязательно)', max: 255 }, { name: 'priv', label: 'Скрыть моё имя от других', type: 'checkbox', value: false }], ok: `Отправить за ⭐ ${g.star_count}` });
    if (!r) return;
    try {
      await td({ _: 'sendGift', gift_id: String(g.id), owner_id: { _: 'messageSenderUser', user_id: uid }, text: { _: 'formattedText', text: r.text || '', entities: [] }, is_private: !!r.priv, pay_for_upgrade: false });
      toast(`Подарок отправлен — ${name} увидит его в Telegram`);
      loadBalance(true).catch(() => {});
      close();
    } catch (e) {
      toast(/BALANCE_TOO_LOW|not enough/i.test(e.message) ? 'Не хватает звёзд на балансе' : 'Не удалось отправить: ' + e.message, 'bad');
    }
  }
  async function send(g) {
    const item = { giftId: String(g.id), inst: -1, up: false, num: '', style: 0 };
    if (nft.checked) { item.up = true; item.style = Math.floor(Math.random() * NFT_PALETTE.length); rollNumber(item); }
    const title = g.title || 'Подарок';
    if (!(await modal({ title: 'Подарить?', text: `«${title}»${item.up ? ' (NFT)' : ''} получит ${name}. ${name} должен пользоваться Libre, чтобы увидеть подарок.`, ok: 'Подарить' }))) return;
    const gift = { giftId: big(item.giftId), upgraded: item.up, attr: '', num: item.num || '', style: styleOf(item), crafted: false, title };
    try {
      const r = await api('POST', '/v1/gift/send', { to: uid, gift });
      rememberCard(r.card, { ...gift, giftId: item.giftId });
      const chat = await td({ _: 'createPrivateChat', user_id: uid, force: false });
      const text = `🎁 Дарю тебе «${title}» — подарок уже в твоей витрине Libre` + (r.card ? hideCard(r.card) : '');
      await td({ _: 'sendMessage', chat_id: chat.id, input_message_content: { _: 'inputMessageText', text: { _: 'formattedText', text, entities: [] } } }).catch(() => {});
      toast(`Подарок отправлен — ${name} увидит его в витрине`);
      close();
    } catch (e) {
      toast(e.status === 404 || /not a libre user/i.test(e.message) ? `${name} пока не пользуется Libre — подарок не отправлен` : e.status === 409 ? `Витрина ${name} переполнена` : 'Не удалось подарить: ' + e.message, 'bad');
    }
  }
}

// Окно «Вам подарили» — как экран получения подарка в Telegram: крупный подарок, конфетти, от кого.
export function celebrate(list) {
  if (!list?.length) return;
  const { item, from } = list[0];
  const back = h('div', { class: 'modal-back gift-celebrate-back', onmousedown: (e) => { if (e.target === back) close(); } });
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  const confetti = h('div', { class: 'confetti' }, Array.from({ length: 36 }, (_, i) => h('i', { style: {
    left: (Math.random() * 100).toFixed(1) + '%', background: ['#ff4d6d', '#ffd166', '#06d6a0', '#4cc9f0', '#a66bff', '#ff9f1c'][i % 6],
    animationDelay: (Math.random() * 0.8).toFixed(2) + 's', animationDuration: (2.2 + Math.random() * 1.6).toFixed(2) + 's', transform: `rotate(${Math.floor(Math.random() * 360)}deg)` } })));
  const who = from ? userName(from) : 'Друг';
  back.append(h('div', { class: 'modal gift-celebrate' }, confetti,
    h('div', { class: 'gc-glow' }), giftTile(item, { big: true }),
    h('h2', {}, list.length > 1 ? `Вам подарили ${list.length} подарка` : `«${titleOf(item)}»`),
    h('div', { class: 'gc-from' }, from ? avatar(from, 28) : null, h('span', {}, list.length > 1 ? 'Подарки уже в вашей витрине' : `Подарок от ${who}`)),
    item.up ? h('div', { class: 'gc-nft' }, 'Коллекционный NFT' + ' · #' + parseNum(item.num, item.inst, findGift(item.giftId), item.giftId)[0].toLocaleString('ru-RU')) : null,
    h('p', { class: 'muted small' }, 'Подарок уже в вашем профиле — его видят пользователи Libre.'),
    h('div', { class: 'modal-actions' },
      h('button', { class: 'btn ghost', onclick: () => { close(); wearGift(item).catch(() => {}); } }, 'Надеть у имени'),
      h('button', { class: 'btn primary', onclick: () => { close(); emit('user-info', state.me.id); } }, 'Открыть профиль'))));
  document.body.append(back);
}

// стикеры подарков для шапки профиля (как подарки вокруг аватарки в Telegram): сначала закреплённые
export async function profileGiftStickers(uid, max = 6) {
  await loadCatalog().catch(() => null);
  const out = [];
  const add = (st) => { if (st && out.length < max && !out.some((x) => x.id === st.id)) out.push(st); };
  if (uid === state.me?.id) {
    await myGifts();
    for (const x of arrange(mine.list, mine.pins)) add(findGift(x.giftId)?.sticker);
  } else {
    const list = await showcaseOf(uid).catch(() => []);
    for (const r of list.sort((a, b) => (b.pinned >= 0) - (a.pinned >= 0))) add(findGift(String(r.giftId))?.sticker);
  }
  if (out.length < max) {
    try {
      const r = await td({ _: 'getReceivedGifts', business_connection_id: '', owner_id: { _: 'messageSenderUser', user_id: uid }, collection_id: 0, exclude_unsaved: true, offset: '', limit: 20 });
      for (const rg of r.gifts || []) add(rg.gift?._ === 'sentGiftUpgraded' ? rg.gift.gift?.model?.sticker : rg.gift?.gift?.sticker);
    } catch { /* скрыто */ }
  }
  return out;
}
