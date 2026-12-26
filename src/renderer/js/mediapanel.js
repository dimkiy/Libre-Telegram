// Стикеры и GIF в панели у поля ввода, как в Telegram: недавние, избранные, установленные наборы, поиск;
// GIF — сохранённые в облаке Telegram и поиск через бота @gif. Всё берётся из аккаунта Telegram,
// поэтому совпадает с официальным приложением (сохранили GIF тут — он есть и на телефоне).
import { h, clear, fileUrl, minithumb, toast, contextMenu, loopVideo, debounce, loader } from './util.js';
import { td, state, download } from './state.js';
import { stickerView } from './sticker.js';
import { sendFromPanel } from './chat.js';
import { customEmoji } from './chats.js';

const REGULAR = { _: 'stickerTypeRegular' };
const remote = (f) => ({ _: 'inputFileRemote', id: f.remote.id });

// плитки создаются, только когда видны: в наборе бывает 120 стикеров, а в поиске GIF — сотни видео
let lazyObs = null;
function lazy(el, make) {
  if (!lazyObs) lazyObs = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { lazyObs.unobserve(e.target); const mk = e.target.__make; e.target.__make = null; mk?.(e.target); }
  }, { rootMargin: '150px' });
  el.__make = make;
  lazyObs.observe(el);
  return el;
}

// ---------- премиум-эмодзи ----------
// Наборы кастомных эмодзи из аккаунта. Видны они всем, а вставлять в сообщение Telegram разрешает только с Premium.
// В поле ввода эмодзи хранится разметкой ![👍](tg://emoji?id=…), под полем видно, как он будет выглядеть.
export function premiumPane(box, close, input) {
  const premium = !!state.me?.is_premium;
  const body = h('div', { class: 'mp-body mp-premium' });
  clear(box).append(premium ? null : h('div', { class: 'mp-note' }, 'Премиум-эмодзи в сообщениях видны всем. Вставлять свои можно с Telegram Premium.'), body);
  const insert = (s) => {
    if (!premium) { toast('Отправлять премиум-эмодзи можно только с Telegram Premium', 'bad'); return; }
    const id = s.full_type?.custom_emoji_id;
    const md = '![' + (s.emoji || '⭐') + '](tg://emoji?id=' + id + ')';
    const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? input.value.length;
    input.focus();
    input.setSelectionRange(a, b);
    if (!document.execCommand('insertText', false, md)) input.setRangeText(md, a, b, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const tile = (s) => lazy(h('button', { class: 'mp-ce', title: s.emoji || '', onclick: () => insert(s) }), (el) => el.append(customEmoji(s.full_type?.custom_emoji_id, 30, 'cemoji', s.emoji || '')));
  td({ _: 'getInstalledStickerSets', sticker_type: { _: 'stickerTypeCustomEmoji' } }).then(async (r) => {
    const sets = r.sets || [];
    if (!sets.length) { body.append(h('div', { class: 'empty small' }, 'Наборов премиум-эмодзи пока нет. Добавьте их в Telegram — они появятся и здесь.')); return; }
    for (const info of sets) {
      const grid = h('div', { class: 'mp-grid mp-cegrid' });
      body.append(h('div', { class: 'mp-title' }, info.title), grid);
      lazy(grid, async () => {
        const set = await td({ _: 'getStickerSet', set_id: info.id }).catch(() => null);
        for (const s of set?.stickers || []) grid.append(tile(s));
      });
    }
  }).catch((e) => body.append(h('div', { class: 'empty small' }, 'Не удалось загрузить: ' + e.message)));
}

// ---------- стикеры ----------

export function stickersPane(box, close, post = sendFromPanel) {
  const search = h('input', { class: 'mp-search', placeholder: 'Поиск стикеров (слово или эмодзи)' });
  const tabs = h('div', { class: 'mp-sets' });
  const body = h('div', { class: 'mp-body' });
  clear(box).append(h('div', { class: 'mp-top' }, search), tabs, body);

  const send = async (s) => {
    const ok = await post({ _: 'inputMessageSticker', sticker: { _: 'inputSticker', sticker: remote(s.sticker), thumbnail: null, width: s.width, height: s.height }, emoji: s.emoji || '' });
    if (ok) { td({ _: 'addRecentSticker', is_attached: false, sticker: remote(s.sticker) }).catch(() => {}); close(); }
  };
  const tile = (s) => lazy(h('button', { class: 'mp-st', title: s.emoji || '', onclick: () => send(s), oncontextmenu: (e) => {
    e.preventDefault();
    contextMenu(e.clientX, e.clientY, [
      { label: 'Отправить', action: () => send(s) },
      { label: 'В избранное', action: () => td({ _: 'addFavoriteSticker', sticker: remote(s.sticker) }).then(() => toast('Добавлено в избранные стикеры')).catch((er) => toast(er.message, 'bad')) },
      { label: 'Убрать из недавних', action: () => td({ _: 'removeRecentSticker', is_attached: false, sticker: remote(s.sticker) }).then(() => toast('Убрано')).catch(() => {}) },
    ]);
  } }), (el) => el.append(stickerView(s, { cls: 'sticker mp-sv', animate: false })));
  const section = (title, list) => h('div', { class: 'mp-sec' }, h('div', { class: 'mp-title' }, title), h('div', { class: 'mp-grid' }, list.map(tile)));

  const showSet = async (info, tabBtn) => {
    [...tabs.children].forEach((t) => t.classList.toggle('on', t === tabBtn));
    clear(body).append(h('div', { class: 'empty small' }, 'Загрузка…'));
    const set = await td({ _: 'getStickerSet', set_id: info.id }).catch(() => null);
    if (!set) { clear(body).append(h('div', { class: 'empty small' }, 'Набор недоступен')); return; }
    clear(body).append(section(set.title, set.stickers));
    body.scrollTop = 0;
  };
  const showHome = async (tabBtn) => {
    [...tabs.children].forEach((t) => t.classList.toggle('on', t === tabBtn));
    const [fav, rec] = await Promise.all([
      td({ _: 'getFavoriteStickers' }).catch(() => ({ stickers: [] })),
      td({ _: 'getRecentStickers', is_attached: false }).catch(() => ({ stickers: [] })),
    ]);
    clear(body);
    if (fav.stickers.length) body.append(section('Избранные', fav.stickers));
    if (rec.stickers.length) body.append(section('Недавние', rec.stickers.slice(0, 40)));
    if (!fav.stickers.length && !rec.stickers.length) body.append(h('div', { class: 'empty small' }, 'Здесь появятся недавние и избранные стикеры. Выберите набор сверху или найдите стикер.'));
  };

  const home = h('button', { class: 'mp-set on', title: 'Недавние и избранные', onclick: (e) => showHome(e.currentTarget) }, '🕑');
  tabs.append(home);
  td({ _: 'getInstalledStickerSets', sticker_type: REGULAR }).then((r) => {
    for (const info of r.sets) {
      const cover = info.covers?.[0];
      const b = h('button', { class: 'mp-set', title: info.title, onclick: (e) => showSet(info, e.currentTarget) });
      lazy(b, () => b.append(cover ? stickerView(cover, { cls: 'sticker mp-cover', animate: false }) : h('span', {}, info.title.slice(0, 2))));
      tabs.append(b);
    }
    if (!r.sets.length) tabs.append(h('span', { class: 'muted small mp-hint' }, 'Нет установленных наборов'));
  }).catch(() => {});
  tabs.addEventListener('wheel', (e) => { if (e.deltaY) { tabs.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });

  search.addEventListener('input', () => { if (search.value.trim()) clear(body).append(loader('Поиск…')); });
  search.addEventListener('input', debounce(async () => {
    const q = search.value.trim();
    if (!q) return showHome(home);
    const isEmoji = /\p{Extended_Pictographic}/u.test(q);
    const r = await td({ _: 'searchStickers', sticker_type: REGULAR, emojis: isEmoji ? q : '', query: isEmoji ? '' : q, input_language_codes: ['ru', 'en'], offset: 0, limit: 60 }).catch(() => ({ stickers: [] }));
    if (search.value.trim() !== q) return;
    clear(body).append(r.stickers.length ? section('Найдено', r.stickers) : h('div', { class: 'empty small' }, 'Ничего не найдено'));
  }, 350));
  showHome(home);
}

// ---------- GIF ----------

let gifBot = 0;
async function gifBotId() {
  if (gifBot) return gifBot;
  const name = (await td({ _: 'getOption', name: 'animation_search_bot_username' }).catch(() => null))?.value || 'gif';
  const chat = await td({ _: 'searchPublicChat', username: name });
  gifBot = chat.type?.user_id || 0;
  return gifBot;
}

function gifTile(anim, onSend, menu) {
  const w = anim.width || 200, hgt = anim.height || 150;
  const el = h('button', { class: 'mp-gif', style: { flexGrow: String(w / hgt), flexBasis: Math.round(110 * w / hgt) + 'px' }, onclick: onSend,
    oncontextmenu: (e) => { e.preventDefault(); contextMenu(e.clientX, e.clientY, menu); } });
  const mini = minithumb(anim.minithumbnail);
  if (mini) el.style.backgroundImage = `url("${mini}")`;
  return lazy(el, () => {
    const th = anim.thumbnail;
    if (th?.file && th.format?._ === 'thumbnailFormatJpeg') download(th.file, 8).then((p) => { if (p && !el.querySelector('video')) el.style.backgroundImage = `url("${fileUrl(p)}")`; });
    // само видео грузим только для небольших GIF; оно играет, пока плитка на экране
    if ((anim.animation?.size || 0) < 4e6) download(anim.animation, 6).then((p) => { if (p) el.append(loopVideo(fileUrl(p))); });
  });
}

export function gifsPane(box, close, send = sendFromPanel, chatOf = () => window.__libreOpenChat) {
  const search = h('input', { class: 'mp-search', placeholder: 'Поиск GIF' });
  const body = h('div', { class: 'mp-body' });
  clear(box).append(h('div', { class: 'mp-top' }, search), body);

  const sendSaved = async (a) => {
    const ok = await send({ _: 'inputMessageAnimation', animation: { _: 'inputAnimation', animation: remote(a.animation), thumbnail: null, added_sticker_file_ids: [], duration: a.duration || 0, width: a.width || 0, height: a.height || 0 }, caption: null, show_caption_above_media: false, has_spoiler: false });
    if (ok) close();
  };
  const showSaved = async () => {
    const r = await td({ _: 'getSavedAnimations' }).catch(() => ({ animations: [] }));
    if (search.value.trim()) return;
    clear(body);
    if (!r.animations.length) { body.append(h('div', { class: 'empty small' }, 'Сохранённых GIF пока нет. Найдите GIF через поиск или сохраните из чата (правый щелчок по GIF → «Сохранить GIF»).')); return; }
    body.append(h('div', { class: 'mp-title' }, 'Сохранённые'), h('div', { class: 'mp-gifs' }, r.animations.map((a) => gifTile(a, () => sendSaved(a), [
      { label: 'Отправить', action: () => sendSaved(a) },
      { label: 'Удалить из сохранённых', action: () => td({ _: 'removeSavedAnimation', animation: remote(a.animation) }).then(() => { toast('GIF удалён'); showSaved(); }).catch((e) => toast(e.message, 'bad')) },
    ]))));
  };

  let next = '', query = '', loading = false, queryId = 0, seq = 0;
  const grid = h('div', { class: 'mp-gifs' });
  const more = async () => {
    if (loading || next === null) return;
    loading = true;
    const my = seq;
    try {
      const bot = await gifBotId();
      const chatId = chatOf() || state.me?.id;
      const r = await td({ _: 'getInlineQueryResults', bot_user_id: bot, chat_id: chatId, user_location: null, query, offset: next });
      if (my !== seq) return;
      body.querySelector('.loader')?.remove();
      queryId = r.inline_query_id;
      next = r.next_offset || null;
      const qid = queryId;
      for (const res of r.results) {
        if (res._ !== 'inlineQueryResultAnimation') continue;
        const a = res.animation;
        grid.append(gifTile(a, async () => { if (await send(null, { queryId: qid, resultId: res.id })) close(); }, [
          { label: 'Отправить', action: async () => { if (await send(null, { queryId: qid, resultId: res.id })) close(); } },
          { label: 'Сохранить GIF', action: () => td({ _: 'addSavedAnimation', animation: remote(a.animation) }).then(() => toast('GIF сохранён — он появится и в Telegram на телефоне')).catch((e) => toast(e.message, 'bad')) },
        ]));
      }
      if (!grid.children.length) clear(body).append(h('div', { class: 'empty small' }, 'Ничего не найдено'));
    } catch (e) {
      if (my === seq) clear(body).append(h('div', { class: 'empty small' }, 'Поиск GIF недоступен: ' + e.message));
    } finally { loading = false; }
  };
  body.addEventListener('scroll', () => { if (query && body.scrollTop + body.clientHeight > body.scrollHeight - 300) more(); }, { passive: true });
  search.addEventListener('input', () => { if (search.value.trim()) clear(body).append(loader('Поиск…')); });
  search.addEventListener('input', debounce(() => {
    query = search.value.trim();
    seq++;
    next = '';
    loading = false;
    clear(grid);
    if (!query) { showSaved(); return; }
    clear(body).append(loader('Поиск…'), grid);
    more();
  }, 400));
  showSaved();
}
