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
// Свои наборы, весь каталог Telegram (популярные) и поиск. Видят премиум-эмодзи все; отправлять их Telegram разрешает
// с Premium, а без него — в «Избранном» и из набора самой группы.
// В поле ввода эмодзи хранится разметкой ![👍](tg://emoji?id=…), под полем видно, как он будет выглядеть.
const CUSTOM = { _: 'stickerTypeCustomEmoji' };

async function mayUse(chatId, setId) {
  if (state.me?.is_premium || chatId === state.me?.id) return true;
  const sg = state.chats.get(chatId)?.type?.supergroup_id;
  if (!sg) return false;
  const full = await td({ _: 'getSupergroupFullInfo', supergroup_id: sg }).catch(() => null);
  return !!setId && String(full?.custom_emoji_sticker_set_id || '0') === String(setId);
}

export function premiumPane(box, close, input, chatOf = () => window.__libreOpenChat) {
  const premium = !!state.me?.is_premium;
  const search = h('input', { class: 'mp-search', placeholder: 'Поиск премиум-эмодзи' });
  const tabs = h('div', { class: 'mp-sets' });
  const body = h('div', { class: 'mp-body mp-premium' });
  clear(box).append(h('div', { class: 'mp-top' }, search), tabs,
    premium ? '' : h('div', { class: 'mp-note' }, 'Без Telegram Premium их можно отправлять в «Избранное». В других чатах нужен Premium, а видят их все.'), body);

  const insert = async (s) => {
    if (!(await mayUse(chatOf(), s.set_id))) { toast('В этом чате премиум-эмодзи можно отправлять только с Telegram Premium', 'bad'); return; }
    const md = '![' + (s.emoji || '⭐') + '](tg://emoji?id=' + s.full_type?.custom_emoji_id + ')';
    const a = input.selectionStart ?? input.value.length, b = input.selectionEnd ?? input.value.length;
    input.focus();
    input.setSelectionRange(a, b);
    if (!document.execCommand('insertText', false, md)) input.setRangeText(md, a, b, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const tile = (s) => lazy(h('button', { class: 'mp-ce', title: s.emoji || '', onclick: () => insert(s) }), (el) => el.append(customEmoji(s.full_type?.custom_emoji_id, 30, 'cemoji', s.emoji || '')));
  const gridOf = (list) => h('div', { class: 'mp-grid mp-cegrid' }, list.map(tile));

  // набор целиком; место под него занято заранее, поэтому список не прыгает
  const section = (info, own) => {
    const grid = h('div', { class: 'mp-grid mp-cegrid', style: { minHeight: Math.ceil((info.size || 8) / 8) * 44 + 'px' } });
    let mine = info.is_installed && !info.is_archived;
    const btn = h('button', { class: 'mp-add', onclick: async () => {
      btn.disabled = true;
      try {
        await td({ _: 'changeStickerSet', set_id: info.id, is_installed: !mine, is_archived: false });
        mine = !mine;
        draw();
        toast(mine ? 'Набор добавлен' : 'Набор убран');
        ownTabs();
      } catch (e) { toast(e.message, 'bad'); }
      btn.disabled = false;
    } });
    const draw = () => { btn.textContent = mine ? 'Убрать' : 'Добавить'; btn.classList.toggle('got', mine); };
    draw();
    lazy(grid, async () => {
      const set = await td({ _: 'getStickerSet', set_id: info.id }).catch(() => null);
      grid.append(...(set?.stickers || []).map(tile));
      grid.style.minHeight = '';
    });
    return h('div', { class: 'mp-sec' + (own ? ' own' : ''), 'data-set': String(info.id) }, h('div', { class: 'mp-title mp-tline' }, h('span', {}, info.title), btn), grid);
  };

  let run = 0; // номер показанного списка: ответы для прежнего не дописываем в новый
  const mark = (btn) => [...tabs.children].forEach((t) => t.classList.toggle('on', t === btn));
  const showOwn = async () => {
    const n = ++run;
    mark(homeBtn);
    clear(body).append(loader('Загрузка…'));
    const r = await td({ _: 'getInstalledStickerSets', sticker_type: CUSTOM }).catch((e) => ({ error: e.message, sets: [] }));
    if (n !== run) return;
    clear(body);
    if (r.error) body.append(h('div', { class: 'empty small' }, 'Не удалось загрузить: ' + r.error));
    else if (!r.sets.length) return showTrending();
    body.append(...r.sets.map((i) => section(i, true)));
  };
  // каталог Telegram: подгружается по мере прокрутки, пока наборы не кончатся
  const showTrending = async () => {
    const n = ++run;
    mark(trendBtn);
    clear(body);
    const seen = new Set();
    let offset = 0;
    const more = h('div', { class: 'mp-more' });
    const next = async () => {
      const r = await td({ _: 'getTrendingStickerSets', sticker_type: CUSTOM, offset, limit: 20 }).catch((e) => ({ error: e.message, sets: [] }));
      if (n !== run) return;
      clear(more);
      if (r.error) { more.append('Не удалось загрузить: ' + r.error); return; }
      offset += r.sets.length;
      const fresh = r.sets.filter((i) => !seen.has(i.id));
      for (const i of fresh) { seen.add(i.id); body.insertBefore(section(i), more); }
      if (!seen.size) more.append('Telegram пока не прислал каталог. Найдите набор поиском.');
      else if (r.sets.length && offset < (r.total_count || Infinity)) { const probe = h('div', {}); more.append(loader('Ещё наборы…'), probe); lazy(probe, next); }
    };
    more.append(loader('Загрузка…'));
    body.append(more);
    body.scrollTop = 0;
    await next();
  };
  const showSearch = async (q) => {
    const n = ++run;
    mark(null);
    clear(body).append(loader('Поиск…'));
    const isEmoji = /\p{Extended_Pictographic}/u.test(q);
    const [one, sets] = await Promise.all([
      td({ _: 'searchStickers', sticker_type: CUSTOM, emojis: isEmoji ? q : '', query: isEmoji ? '' : q, input_language_codes: ['ru', 'en'], offset: 0, limit: 100 }).catch(() => null),
      isEmoji ? null : td({ _: 'searchStickerSets', sticker_type: CUSTOM, query: q }).catch(() => null),
    ]);
    if (n !== run) return;
    clear(body);
    if (one?.stickers?.length) body.append(h('div', { class: 'mp-title' }, 'Эмодзи'), gridOf(one.stickers));
    for (const i of sets?.sets || []) body.append(section(i));
    if (!body.firstChild) body.append(h('div', { class: 'empty small' }, 'Ничего не найдено. Попробуйте другое слово.'));
  };
  const homeBtn = h('button', { class: 'mp-set', title: 'Мои наборы', onclick: () => { search.value = ''; showOwn(); } }, '⭐');
  const trendBtn = h('button', { class: 'mp-set', title: 'Все наборы Telegram', onclick: () => { search.value = ''; showTrending(); } }, '🔥');
  const ownTabs = async () => {
    const r = await td({ _: 'getInstalledStickerSets', sticker_type: CUSTOM }).catch(() => null);
    if (!r) return;
    while (tabs.children.length > 2) tabs.lastChild.remove();
    for (const info of r.sets) {
      const cover = info.covers?.[0]?.full_type?.custom_emoji_id;
      const b = h('button', { class: 'mp-set', title: info.title, onclick: async () => {
        search.value = '';
        if (!body.querySelector('.own')) await showOwn();
        const sec = body.querySelector(`[data-set="${info.id}"]`);
        if (sec) body.scrollTop = sec.offsetTop - body.offsetTop;
      } });
      lazy(b, () => b.append(cover ? customEmoji(cover, 26, 'cemoji', info.covers[0].emoji || '') : h('span', { class: 'mp-abbr' }, info.title.slice(0, 2))));
      tabs.append(b);
    }
  };
  tabs.append(homeBtn, trendBtn);
  tabs.addEventListener('wheel', (e) => { if (e.deltaY) { tabs.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  search.addEventListener('input', debounce(() => { const q = search.value.trim(); if (q) showSearch(q); else showOwn(); }, 350));
  ownTabs();
  showOwn();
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
