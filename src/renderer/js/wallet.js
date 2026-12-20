// Кошелёк: баланс звёзд и TON из Telegram и карта Libre, которую можно оформить по-своему.
// Баланс берётся у Telegram (getStarTransactions / getTonTransactions) и не меняется из Libre:
// пополнить и вывести звёзды можно только в официальном Telegram.
import { h, clear, toast, fileUrl, modal } from './util.js';
import { avatar } from './chats.js';
import { td, state, on, emit, userName } from './state.js';
import { icon } from './icons.js';
import { myGifts, giftTile } from './gifts.js';
import { pickMedia, rangeRow, colorField, toggleRow, PALETTES, PALETTE_NAMES } from './wallpaper.js';

const KEY = 'ui.walletCard';
export const CARD_PRESETS = [
  ['Telegram', '#2a9df4', '#1c5fa8'],
  ...PALETTES.map((p, i) => [PALETTE_NAMES[i], p[0], p[1]]),
  ['Графит', '#3a3f47', '#15171b'],
  ['Золото', '#f7d774', '#b8860b'],
  ['Изумруд', '#1fbf8f', '#0b5d4b'],
];
const PATTERNS = [['none', 'Без узора'], ['waves', 'Волны'], ['dots', 'Точки'], ['lines', 'Полосы'], ['stars', 'Звёзды']];
export const DEFAULT_CARD = { preset: 0, c1: '', c2: '', image: '', pattern: 'waves', title: 'Libre Card', hideBalance: false, inProfile: true, dim: 20, gifts: [] };

let card = { ...DEFAULT_CARD };
let stars = null;   // { count, nano }
let ton = null;     // в нанотонах
let loaded = 0;
let lists = { starList: [], tonList: [] };

export async function loadCard() {
  card = { ...DEFAULT_CARD, ...((await window.libre.get(KEY)) || {}) };
  return card;
}
export const cardSettings = () => card;
async function saveCard(c) {
  card = { ...DEFAULT_CARD, ...c };
  await window.libre.set(KEY, card);
  emit('wallet-changed');
}

export function starsText() {
  if (!stars) return '—';
  return Number(stars.count).toLocaleString('ru-RU');
}
const tonText = () => (ton === null ? '—' : (Number(ton) / 1e9).toLocaleString('ru-RU', { maximumFractionDigits: 2 }));

export async function loadBalance(force = false) {
  if (!force && Date.now() - loaded < 60000 && stars) return { stars, ton, ...lists };
  loaded = Date.now();
  const me = { _: 'messageSenderUser', user_id: state.me.id };
  const [s, t] = await Promise.all([
    td({ _: 'getStarTransactions', owner_id: me, subscription_id: '', direction: null, offset: '', limit: 30 }).catch(() => null),
    td({ _: 'getTonTransactions', direction: null, offset: '', limit: 30 }).catch(() => null),
  ]);
  if (s) stars = { count: s.star_amount?.star_count || 0, nano: s.star_amount?.nanostar_count || 0, list: s.transactions || [] };
  if (t) ton = t.gram_amount || 0;
  lists = { starList: s?.transactions || lists.starList, tonList: t?.transactions || lists.tonList };
  emit('wallet-changed');
  return { stars, ton, ...lists };
}

export function initWallet() {
  on('updateOwnedStarCount', (u) => {
    stars = { ...(stars || {}), count: u.star_amount?.star_count || 0, nano: u.star_amount?.nanostar_count || 0 };
    emit('wallet-changed');
  });
  on('ready', () => { loadCard(); loadBalance().catch(() => {}); });
}

// ---------- карта ----------

function colorsOf(c) {
  const p = CARD_PRESETS[c.preset] || CARD_PRESETS[0];
  return [c.c1 || p[1], c.c2 || p[2]];
}

export function walletCard(c = card, { big = false, onclick = null } = {}) {
  const [c1, c2] = colorsOf(c);
  const me = state.users.get(state.me?.id) || state.me;
  const el = h('div', { class: 'wcard' + (big ? ' big' : '') + (onclick ? ' click' : '') + ' pat-' + (c.pattern || 'none'), onclick,
    style: { '--c1': c1, '--c2': c2, '--dim': String((c.dim | 0) / 100) } });
  if (c.image) el.append(h('div', { class: 'wc-img', style: { backgroundImage: `url("${fileUrl(c.image)}")` } }));
  el.append(
    h('div', { class: 'wc-top' }, h('span', { class: 'wc-title' }, c.title || 'Libre Card'), h('span', { class: 'wc-logo' }, icon('sparkle', 20), 'Libre')),
    h('div', { class: 'wc-mid' }, h('div', { class: 'wc-chip' }),
      (c.gifts || []).length ? h('div', { class: 'wc-gifts' }, c.gifts.slice(0, 3).map((g) => giftTile(g, {}))) : null),
    h('div', { class: 'wc-bal' },
      h('div', { class: 'wc-stars' }, '⭐ ', c.hideBalance ? '•••' : starsText()),
      h('div', { class: 'wc-ton' }, '💎 ', c.hideBalance ? '•••' : tonText(), ' TON')),
    h('div', { class: 'wc-foot' }, h('span', {}, (me ? userName(me) : '').toUpperCase()), h('span', { class: 'wc-id' }, state.settings.streamer ? '' : 'ID ' + (state.me?.id || ''))));
  return el;
}

export async function openCardEditor() {
  await loadCard();
  let c = { ...card };
  const preview = h('div', { class: 'wce-preview' });
  const controls = h('div', { class: 'wp-controls' });
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(); } });
  const close = () => { back.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  const repaint = () => clear(preview).append(walletCard(c, { big: true }));
  const draw = () => {
    repaint();
    clear(controls).append(
      h('div', { class: 'wp-palettes card-pal' }, CARD_PRESETS.map(([name, a, b], i) => h('button', {
        class: 'wp-pal' + (c.preset === i && !c.c1 ? ' on' : ''), title: name, style: { background: `linear-gradient(135deg, ${a}, ${b})` },
        onclick: () => { c = { ...c, preset: i, c1: '', c2: '' }; draw(); } }, h('span', {}, name)))),
      h('div', { class: 'wp-colors' },
        colorField('Свой цвет 1', colorsOf(c)[0], (v) => { c.c1 = v; c.c2 = c.c2 || colorsOf(c)[1]; repaint(); }),
        colorField('Свой цвет 2', colorsOf(c)[1], (v) => { c.c2 = v; c.c1 = c.c1 || colorsOf(c)[0]; repaint(); })),
      h('div', { class: 'wp-tabs' }, PATTERNS.map(([p, label]) => h('button', { class: 'wp-tab' + (c.pattern === p ? ' on' : ''), onclick: () => { c.pattern = p; draw(); } }, label))),
      h('label', { class: 'wce-field' }, h('span', {}, 'Надпись на карте'),
        h('input', { value: c.title, maxlength: 24, oninput: (e) => { c.title = e.target.value; repaint(); } })),
      h('div', { class: 'wce-row' },
        h('button', { class: 'btn small', onclick: async () => { const m = await pickMedia(); if (m && !m.video) { c.image = m.path; draw(); } else if (m?.video) toast('Для карты нужна картинка', 'bad'); } }, c.image ? 'Другая картинка' : 'Своя картинка'),
        c.image ? h('button', { class: 'btn small ghost', onclick: () => { c.image = ''; draw(); } }, 'Убрать картинку') : null),
      h('div', { class: 'wce-row' },
        h('button', { class: 'btn small', onclick: () => pickCardGifts(c, (list) => { c.gifts = list; draw(); }) }, icon('gift', 16), (c.gifts || []).length ? ` Подарки на карте: ${c.gifts.length}` : ' Поставить подарки на карту'),
        (c.gifts || []).length ? h('button', { class: 'btn small ghost', onclick: () => { c.gifts = []; draw(); } }, 'Убрать подарки') : null),
      c.image ? rangeRow('Затемнение картинки', c.dim | 0, 0, 80, (v) => { c.dim = v; repaint(); }) : null,
      toggleRow('Скрывать баланс на карте', !!c.hideBalance, (v) => { c.hideBalance = v; repaint(); }),
      toggleRow('Показывать карту в моём профиле', c.inProfile !== false, (v) => { c.inProfile = v; }));
  };
  back.append(h('div', { class: 'modal wp-modal' },
    h('div', { class: 'gm-head' }, h('h2', {}, 'Оформление карты'), h('button', { class: 'icon-btn', title: 'Закрыть', onclick: close }, icon('close'))),
    preview, controls,
    h('div', { class: 'modal-actions' },
      h('button', { class: 'btn ghost', onclick: () => { c = { ...DEFAULT_CARD }; draw(); } }, 'Сбросить'),
      h('button', { class: 'btn ghost', onclick: close }, 'Отмена'),
      h('button', { class: 'btn primary', onclick: async () => { await saveCard(c); close(); toast('Карта сохранена'); } }, 'Сохранить'))));
  document.body.append(back);
  draw();
}

// подарки из своей витрины на карту (до трёх)
async function pickCardGifts(c, done) {
  const mine = await myGifts();
  if (!mine.list.length) { toast('В витрине пока нет подарков — добавьте их в «Подарки и NFT»', 'bad'); return; }
  const chosen = new Map((c.gifts || []).map((g) => [g.inst, g]));
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(); } });
  const close = () => back.remove();
  const grid = h('div', { class: 'gift-grid' });
  const info = h('div', { class: 'muted small' });
  const draw = () => {
    info.textContent = `Выбрано: ${chosen.size} из 3`;
    clear(grid).append(...mine.list.map((x) => {
      const t = giftTile(x, { still: true, onclick: () => { if (chosen.has(x.inst)) chosen.delete(x.inst); else if (chosen.size < 3) chosen.set(x.inst, { giftId: x.giftId, inst: x.inst, up: x.up, num: x.num, style: x.style, crafted: x.crafted, title: x.title }); draw(); } });
      if (chosen.has(x.inst)) t.classList.add('chosen');
      return t;
    }));
  };
  back.append(h('div', { class: 'modal gifts-modal' }, h('div', { class: 'gm-head' }, h('h2', {}, 'Подарки на карту'), h('button', { class: 'icon-btn', onclick: close }, icon('close'))),
    info, grid, h('div', { class: 'modal-actions' }, h('button', { class: 'btn ghost', onclick: close }, 'Отмена'), h('button', { class: 'btn primary', onclick: () => { done([...chosen.values()]); close(); } }, 'Готово'))));
  document.body.append(back);
  draw();
}

// ---------- страница кошелька ----------

const STAR_TYPES = {
  starTransactionTypePremiumBotDeposit: 'Покупка звёзд', starTransactionTypeAppStoreDeposit: 'Покупка звёзд', starTransactionTypeGooglePlayDeposit: 'Покупка звёзд',
  starTransactionTypeFragmentDeposit: 'Пополнение через Fragment', starTransactionTypeUserDeposit: 'Подарок звёзд', starTransactionTypeGiveawayDeposit: 'Розыгрыш',
  starTransactionTypeFragmentWithdrawal: 'Вывод через Fragment', starTransactionTypeGiftPurchase: 'Покупка подарка', starTransactionTypeGiftSale: 'Продажа подарка',
  starTransactionTypeGiftUpgrade: 'Улучшение подарка', starTransactionTypeGiftUpgradePurchase: 'Улучшение подарка', starTransactionTypeGiftTransfer: 'Передача подарка',
  starTransactionTypeUpgradedGiftPurchase: 'Покупка коллекционного подарка', starTransactionTypeUpgradedGiftSale: 'Продажа коллекционного подарка',
  starTransactionTypeChannelPaidReactionSend: 'Платная реакция', starTransactionTypeChannelPaidReactionReceive: 'Платная реакция',
  starTransactionTypeBotInvoicePurchase: 'Покупка у бота', starTransactionTypeBotPaidMediaPurchase: 'Платный контент', starTransactionTypeChannelPaidMediaPurchase: 'Платный контент',
  starTransactionTypeBotSubscriptionPurchase: 'Подписка', starTransactionTypeChannelSubscriptionPurchase: 'Подписка на канал', starTransactionTypePremiumPurchase: 'Telegram Premium',
  starTransactionTypePaidMessageSend: 'Платное сообщение', starTransactionTypePaidMessageReceive: 'Платное сообщение',
};
const TON_TYPES = { tonTransactionTypeFragmentDeposit: 'Пополнение через Fragment', tonTransactionTypeFragmentWithdrawal: 'Вывод через Fragment', tonTransactionTypeUpgradedGiftPurchase: 'Покупка коллекционного подарка', tonTransactionTypeUpgradedGiftSale: 'Продажа коллекционного подарка', tonTransactionTypeSuggestedPostPayment: 'Оплата поста' };

function txRow(kind, t) {
  const amount = kind === 'star' ? t.star_amount?.star_count || 0 : (t.gram_amount || 0) / 1e9;
  const name = (kind === 'star' ? STAR_TYPES : TON_TYPES)[t.type?._] || 'Операция';
  return h('div', { class: 'tx-row' },
    h('span', { class: 'tx-ic' }, kind === 'star' ? '⭐' : '💎'),
    h('div', { class: 'grow' }, h('div', {}, name + (t.is_refund ? ' · возврат' : '')), h('div', { class: 'muted small' }, new Date(t.date * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))),
    h('b', { class: 'tx-sum ' + (amount >= 0 ? 'plus' : 'minus') }, (amount > 0 ? '+' : '') + amount.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + (kind === 'star' ? '' : ' TON')));
}

// выбрать человека и отправить ему настоящий подарок Telegram за звёзды
async function spendOnGift() {
  const order = (c) => BigInt(c.positions?.find((p) => p.list._ === 'chatListMain')?.order || '0');
  const people = [...state.chats.values()].filter((c) => c.type._ === 'chatTypePrivate' && order(c) > 0n && c.type.user_id !== state.me?.id && state.users.get(c.type.user_id)?.type?._ === 'userTypeRegular')
    .sort((a, b) => (order(b) > order(a) ? 1 : -1));
  const search = h('input', { class: 'pick-search', placeholder: 'Кому подарить', autocomplete: 'off' });
  const list = h('div', { class: 'pick-list' });
  const fillList = () => {
    const q = search.value.trim().toLowerCase();
    clear(list).append(...people.filter((c) => !q || c.title.toLowerCase().includes(q)).slice(0, 100).map((c) => h('button', { type: 'button', class: 'pick-item', onclick: async () => {
      document.querySelector('.modal-back')?.remove();
      const { sendGiftTo } = await import('./gifts.js');
      sendGiftTo(c.type.user_id, c.title, 'tg');
    } }, avatar(c, 40), h('span', { class: 'pick-name' }, c.title))));
  };
  search.addEventListener('input', fillList);
  modal({ title: 'Подарок за звёзды', body: h('div', { class: 'picker' }, search, list), ok: 'Отмена', cancel: null });
  fillList();
  setTimeout(() => search.focus(), 30);
}

export async function walletPage(box) {
  await loadCard();
  const cardBox = h('div', { class: 'wallet-card-box' }, walletCard(card, { big: true, onclick: openCardEditor }));
  const bal = h('div', { class: 'set-group' });
  const hist = h('div', { class: 'set-group tx-list' }, h('div', { class: 'muted small info-more' }, 'Загрузка…'));
  box.append(cardBox,
    h('div', { class: 'wallet-actions' },
      h('button', { class: 'btn primary', onclick: openCardEditor }, icon('brush', 18), ' Оформить карту'),
      h('button', { class: 'btn', onclick: () => window.libre.openLink('https://fragment.com/stars/buy') }, '⭐ Пополнить'),
      h('button', { class: 'btn', onclick: () => spendOnGift() }, icon('gift', 18), ' Подарить за звёзды'),
      h('button', { class: 'btn ghost', onclick: () => fill(true) }, 'Обновить')),
    bal, h('h3', {}, 'История операций'), hist,
    h('p', { class: 'muted small set-hint' }, 'Это ваш настоящий баланс в Telegram. Пополнить его можно на Fragment — официальной площадке Telegram (там же можно купить звёзды другу по @username). Потратить звёзды из Libre можно на настоящие подарки Telegram: «Подарить за звёзды» или кнопка «Подарить» в профиле. Начислить звёзды «из воздуха» не может ни одно приложение — их выдаёт только Telegram. Оформление карты хранится в Libre и в Libre Cloud.'));
  const off = on('wallet-changed', () => { if (!cardBox.isConnected) return off(); clear(cardBox).append(walletCard(card, { big: true, onclick: openCardEditor })); });
  async function fill(force) {
    const r = await loadBalance(force);
    if (!box.isConnected) return;
    clear(bal).append(
      h('div', { class: 'set-row' }, h('div', {}, '⭐ Звёзды Telegram'), h('b', {}, starsText())),
      h('div', { class: 'set-row' }, h('div', {}, '💎 TON'), h('b', {}, tonText())));
    const list = [...(r.starList || []).map((t) => ['star', t]), ...(r.tonList || []).map((t) => ['ton', t])].sort((a, b) => b[1].date - a[1].date);
    clear(hist).append(...(list.length ? list.map(([k, t]) => txRow(k, t)) : [h('div', { class: 'muted small info-more' }, 'Операций пока не было')]));
  }
  fill(false);
}
