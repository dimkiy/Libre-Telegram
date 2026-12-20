// Истории Telegram: полоска кружков над списком чатов и просмотр на весь экран, как в Telegram Desktop.
// С «Невидимым чтением» истории не отмечаются просмотренными (как PrizmaStealth в Android).
import { h, clear, fileUrl, toast, formatted } from './util.js';
import { td, state, on, emit, download, userName, senderName, senderId, getUser } from './state.js';
import { avatar } from './chats.js';
import { icon } from './icons.js';

const active = new Map(); // chat_id -> chatActiveStories
let strip = null;
let viewer = null;

export function initStories() {
  strip = document.getElementById('stories');
  on('updateChatActiveStories', ({ active_stories: a }) => {
    if (a.list?._ !== 'storyListMain' || !a.stories.length) active.delete(a.chat_id);
    else active.set(a.chat_id, a);
    drawSoon();
  });
  on('ready', () => loadAll());
  on('chat', (c) => { if (c && active.has(c.id)) drawSoon(); });
  if (state.me) loadAll(); // окно перезагрузили уже после входа
  on('settings', () => { if (state.settings.stories !== false && !active.size) loadAll(); drawSoon(); });
}

// TDLib отдаёт активные истории пачками: loadActiveStories зовём, пока не ответит 404 «всё загружено»
let loading = false;
async function loadAll() {
  if (loading || state.settings.stories === false) return;
  loading = true;
  try {
    for (let i = 0; i < 10; i++) await td({ _: 'loadActiveStories', story_list: { _: 'storyListMain' } });
  } catch { /* 404 — загружены все */ } finally { loading = false; }
  // список мог прийти раньше, чем загрузились чаты — перерисуем
  setTimeout(drawSoon, 1500);
}

// открыть историю из сообщения или по ссылке
export async function openStoryOf(chatId, storyId) {
  let a = active.get(chatId);
  if (!a) a = await td({ _: 'getChatActiveStories', chat_id: chatId }).catch(() => null);
  if (a?.stories?.some((s) => s.story_id === storyId)) { active.set(chatId, a); return openViewer(chatId, storyId); }
  // история уже не активна (старше суток) — покажем её одну
  active.set(chatId, { chat_id: chatId, list: null, order: '0', max_read_story_id: 0, stories: [{ story_id: storyId, date: 0 }], temp: true });
  openViewer(chatId, storyId);
}

let drawT = 0;
function drawSoon() {
  clearTimeout(drawT);
  drawT = setTimeout(draw, 120);
}

function unread(a) {
  return a.stories.some((s) => s.story_id > a.max_read_story_id);
}

function order() {
  return [...active.values()].filter((a) => !a.temp).sort((x, y) => (Number(unread(y)) - Number(unread(x))) || (Number(y.order) - Number(x.order)));
}

function draw() {
  if (!strip) return;
  const list = order();
  strip.hidden = state.settings.stories === false || !list.length;
  if (strip.hidden) return;
  clear(strip).append(...list.slice(0, 40).map((a) => {
    const chat = state.chats.get(a.chat_id);
    const me = state.me && chat?.type?.user_id === state.me.id;
    const name = me ? 'Вы' : (chat?.title || '…').split(' ')[0];
    return h('button', { class: 'story-item' + (unread(a) ? ' new' : ''), title: chat?.title || '', onclick: () => openViewer(a.chat_id) },
      h('span', { class: 'story-ring' }, avatar(chat || { id: a.chat_id }, 50)), h('span', { class: 'story-name' }, name));
  }));
}

// ---------- просмотр ----------

async function openViewer(chatId, storyId = 0) {
  // closeViewer убирает временные записи (истории из сообщений) — нужную сохраняем
  const keep = active.get(chatId);
  closeViewer();
  if (keep && !active.has(chatId)) active.set(chatId, keep);
  const ids = order().map((a) => a.chat_id);
  if (!ids.includes(chatId)) ids.unshift(chatId);
  let ci = Math.max(0, ids.indexOf(chatId));
  const start = active.get(chatId);
  // как в Telegram: начинаем с первой непросмотренной истории
  let si = storyId ? Math.max(0, start.stories.findIndex((s) => s.story_id === storyId)) : Math.max(0, start.stories.findIndex((s) => s.story_id > start.max_read_story_id));
  let timer = 0, started = 0, dur = 6000, paused = false, left = 0;
  let current = null;
  const bars = h('div', { class: 'sv-bars' });
  const head = h('div', { class: 'sv-head' });
  const stage = h('div', { class: 'sv-stage' });
  const cap = h('div', { class: 'sv-cap' });
  const input = h('input', { class: 'sv-reply', placeholder: 'Ответить…', maxlength: 4096 });
  const sendBtn = h('button', { class: 'icon-btn', title: 'Отправить', onclick: () => reply() }, icon('send', 22));
  const foot = h('div', { class: 'sv-foot' }, input, sendBtn);
  const box = h('div', { class: 'sv-box' }, bars, head, stage, cap, foot,
    h('button', { class: 'sv-nav prev', onclick: (e) => { e.stopPropagation(); step(-1); } }),
    h('button', { class: 'sv-nav next', onclick: (e) => { e.stopPropagation(); step(1); } }));
  viewer = h('div', { class: 'story-viewer', onmousedown: (e) => { if (e.target === viewer) closeViewer(); } }, box,
    h('button', { class: 'icon-btn sv-close', title: 'Закрыть (Esc)', onclick: () => closeViewer() }, icon('close', 26)));
  viewer.__key = (e) => {
    if (document.activeElement === input) { if (e.key === 'Enter') reply(); if (e.key === 'Escape') input.blur(); return; }
    if (e.key === 'Escape') { e.stopPropagation(); closeViewer(); }
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === ' ') { e.preventDefault(); pause(!paused); }
  };
  document.addEventListener('keydown', viewer.__key, true);
  input.addEventListener('focus', () => pause(true));
  input.addEventListener('blur', () => pause(false));
  stage.addEventListener('mousedown', () => pause(true));
  stage.addEventListener('mouseup', () => pause(false));
  document.body.append(viewer);
  viewer.__stop = () => { clearTimeout(timer); if (current) td({ _: 'closeStory', story_poster_chat_id: current.poster_chat_id, story_id: current.id }).catch(() => {}); };

  function a() { return active.get(ids[ci]); }

  function pause(v) {
    if (v === paused) return;
    paused = v;
    const vid = stage.querySelector('video');
    if (v) { clearTimeout(timer); left = Math.max(0, dur - (Date.now() - started)); vid?.pause(); bars.classList.add('paused'); }
    else { started = Date.now() - (dur - left); timer = setTimeout(() => step(1), left); vid?.play().catch(() => {}); bars.classList.remove('paused'); }
  }

  function step(d) {
    const cur = a();
    if (!cur) return closeViewer();
    si += d;
    if (si >= cur.stories.length) { ci++; si = 0; }
    else if (si < 0) {
      if (ci > 0 && active.get(ids[ci - 1])) { ci--; si = active.get(ids[ci]).stories.length - 1; } else si = 0;
    }
    if (ci >= ids.length || !a()) return closeViewer();
    show();
  }

  async function show() {
    clearTimeout(timer);
    paused = false;
    const cur = a();
    const info = cur.stories[si];
    const chat = state.chats.get(cur.chat_id);
    clear(bars).append(...cur.stories.map((s, i) => h('div', { class: 'sv-bar' + (i < si ? ' done' : '') }, h('i', i === si ? { class: 'cur' } : {}))));
    clear(head).append(avatar(chat || { id: cur.chat_id }, 34), h('div', {}, h('b', {}, chat?.title || ''), h('div', { class: 'muted small' }, ago(info.date))));
    clear(stage).append(h('div', { class: 'sv-load' }, 'Загрузка…'));
    clear(cap);
    if (current) td({ _: 'closeStory', story_poster_chat_id: current.poster_chat_id, story_id: current.id }).catch(() => {});
    let st;
    try { st = await td({ _: 'getStory', story_poster_chat_id: cur.chat_id, story_id: info.story_id, only_local: false }); } catch (e) {
      clear(stage).append(h('div', { class: 'sv-load' }, 'История недоступна'));
      timer = setTimeout(() => step(1), 1500);
      return;
    }
    if (a() !== cur || cur.stories[si] !== info || !viewer) return;
    current = st;
    box.querySelector('.sv-viewers')?.remove();
    // своя история: вместо поля ответа — кто её посмотрел, как в Telegram
    if (st.can_get_interactions || cur.chat_id === state.me?.id) clear(foot).append(viewsButton(st, () => { pause(true); openViewers(box, st, () => pause(false)); }));
    else if (!foot.contains(input)) clear(foot).append(input, sendBtn);
    input.disabled = !st.can_be_replied;
    input.placeholder = st.can_be_replied ? 'Ответить…' : 'Ответы закрыты';
    if (!state.settings.invisibleRead) {
      td({ _: 'openStory', story_poster_chat_id: cur.chat_id, story_id: st.id }).catch(() => {});
    }
    if (st.caption?.text) cap.append(formatted(st.caption));
    const c = st.content;
    let el;
    dur = 6000;
    if (c._ === 'storyContentPhoto') {
      const size = c.photo.sizes[c.photo.sizes.length - 1];
      const p = size ? await download(size.photo, 32) : null;
      el = p ? h('img', { class: 'sv-media', src: fileUrl(p) }) : h('div', { class: 'sv-load' }, 'Не удалось загрузить фото');
    } else if (c._ === 'storyContentVideo') {
      const v = c.video;
      dur = Math.max(1500, Math.min(60000, (v.duration || 6) * 1000));
      const p = await download(v.video, 32);
      el = p ? h('video', { class: 'sv-media', src: fileUrl(p), autoplay: true, playsinline: true, muted: !!state.settings.storiesMuted }) : h('div', { class: 'sv-load' }, 'Не удалось загрузить видео');
    } else el = h('div', { class: 'sv-load' }, 'Этот вид историй пока не поддерживается');
    if (current !== st || !viewer) return;
    clear(stage).append(el);
    // полоска бежит только после загрузки, иначе она «съедала» время, пока качалось видео
    const run = bars.querySelector('.cur');
    if (run) { run.style.animationDuration = dur + 'ms'; run.classList.add('run'); }
    started = Date.now();
    timer = setTimeout(() => step(1), dur);
  }

  async function reply() {
    const text = input.value.trim();
    if (!text || !current) return;
    try {
      // ответ уходит в чат автора истории (для человека это личный чат с ним)
      await td({ _: 'sendMessage', chat_id: current.poster_chat_id, topic_id: null, reply_to: { _: 'inputMessageReplyToStory', story_poster_chat_id: current.poster_chat_id, story_id: current.id }, options: null, reply_markup: null,
        input_message_content: { _: 'inputMessageText', text: { _: 'formattedText', text, entities: [] }, link_preview_options: null, clear_draft: false } });
      input.value = '';
      input.blur();
      toast('Ответ отправлен');
    } catch (e) { toast('Не удалось ответить: ' + e.message, 'bad'); }
  }

  show();
}

// ---------- кто смотрел историю ----------

function viewsButton(st, onclick) {
  const ii = st.interaction_info;
  const n = ii?.view_count || 0;
  const faces = (ii?.recent_viewer_user_ids || []).slice(0, 3).map((id) => avatar(state.users.get(id) || { id, first_name: '?' }, 24));
  return h('button', { class: 'sv-views', title: 'Кто посмотрел', onclick: (e) => { e.stopPropagation(); onclick(); } },
    faces.length ? h('span', { class: 'sv-faces' }, faces) : icon('eye', 20),
    h('span', {}, n ? `${n} ${plural(n, 'просмотр', 'просмотра', 'просмотров')}` : 'Пока никто не посмотрел'),
    ii?.reaction_count ? h('span', {}, '❤ ' + ii.reaction_count) : null);
}

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
}

function openViewers(box, st, onClose) {
  box.querySelector('.sv-viewers')?.remove();
  const list = h('div', { class: 'sv-vlist' });
  const title = h('span', {}, 'Просмотры');
  const sheet = h('div', { class: 'sv-viewers', onmousedown: (e) => e.stopPropagation(), onmouseup: (e) => e.stopPropagation() },
    h('header', {}, title, h('button', { class: 'icon-btn', title: 'Закрыть', onclick: () => { sheet.remove(); onClose(); } }, icon('close'))),
    list);
  box.append(sheet);
  let offset = '', busy = false;
  const more = async () => {
    if (busy || offset === null) return;
    busy = true;
    try {
      const r = await td({ _: 'getStoryInteractions', story_id: st.id, query: '', only_contacts: false, prefer_forwards: false, prefer_with_reaction: true, offset, limit: 50 });
      if (!sheet.isConnected) return;
      offset = r.next_offset || null;
      title.textContent = `Просмотры · ${r.total_count}`;
      for (const it of r.interactions) {
        const id = senderId(it.actor_id);
        const isUser = it.actor_id._ === 'messageSenderUser';
        const u = isUser ? (state.users.get(id) || await getUser(id).catch(() => null)) : null;
        const t = it.type;
        const what = t._ === 'storyInteractionTypeView' ? (t.chosen_reaction_type?.emoji || (t.chosen_reaction_type ? '❤' : ''))
          : t._ === 'storyInteractionTypeForward' ? '↪' : t._ === 'storyInteractionTypeRepost' ? '🔁' : '';
        list.append(h('div', { class: 'sv-vrow', onclick: () => { if (isUser) { closeViewer(); emit('user-info', id); } } },
          avatar(u || state.chats.get(id) || { id, first_name: '?' }, 36),
          h('div', { class: 'sv-vname' }, h('b', {}, u ? userName(u) : senderName(it.actor_id)), h('div', { class: 'muted small' }, ago(it.interaction_date) || 'давно')),
          what ? h('span', { class: 'sv-vreact' }, what) : null));
      }
      if (!list.children.length) list.append(h('div', { class: 'empty small' }, st.has_expired_viewers ? 'Список зрителей уже недоступен: Telegram хранит его только сутки после того, как история исчезла (дольше — с Premium)' : 'Пока никто не посмотрел'));
    } catch (e) {
      if (sheet.isConnected && !list.children.length) list.append(h('div', { class: 'empty small' }, 'Не удалось загрузить: ' + e.message));
    } finally { busy = false; }
  };
  list.addEventListener('scroll', () => { if (list.scrollTop + list.clientHeight > list.scrollHeight - 200) more(); }, { passive: true });
  more();
}

function closeViewer() {
  for (const [k, a] of active) if (a.temp) active.delete(k);
  if (!viewer) return;
  viewer.__stop?.();
  document.removeEventListener('keydown', viewer.__key, true);
  viewer.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); });
  viewer.remove();
  viewer = null;
}

function ago(date) {
  if (!date) return '';
  const s = Math.max(0, Date.now() / 1000 - date);
  if (s < 60) return 'только что';
  if (s < 3600) return Math.floor(s / 60) + ' мин назад';
  return Math.floor(s / 3600) + ' ч назад';
}
