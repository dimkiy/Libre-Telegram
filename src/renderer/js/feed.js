// Лента каналов (PrizmaFeedKit): свежие посты всех каналов одной лентой, как в Android-версии Libre.
// Канал можно скрыть из ленты; посты открываются в самом канале.
import { h, clear, fileUrl, minithumb, shortDate, formatted, contextMenu, toast } from './util.js';
import { td, state, emit, on, download, isChannel, preview } from './state.js';
import { avatar } from './chats.js';
import { icon } from './icons.js';
import { richMessage } from './rich.js';

let pane = null;
on('open-chat', () => closeFeed());
on('view', (v) => { if (v !== 'chats') closeFeed(); });
const PER_CHANNEL = 6;
const CHANNELS = 30;

async function hidden() {
  return new Set((await window.libre.get('ui.feedHidden')) || []);
}

export async function openFeed() {
  closeFeed();
  const list = h('div', { class: 'feed-list' }, h('div', { class: 'empty' }, 'Собираем посты…'));
  const head = h('header', { class: 'actionbar feed-head' },
    h('button', { class: 'icon-btn', title: 'Закрыть (Esc)', onclick: closeFeed }, icon('back', 24)),
    h('div', { class: 'feed-title' }, h('b', {}, 'Лента'), h('div', { class: 'muted small' }, 'Свежие посты ваших каналов')),
    h('button', { class: 'icon-btn', title: 'Обновить', onclick: () => fill(list) }, icon('history', 22)));
  pane = h('div', { class: 'feed-pane' }, head, list);
  pane.__key = (e) => { if (e.key === 'Escape' && !document.querySelector('.modal-back, .viewer, .ctx')) { e.stopPropagation(); closeFeed(); } };
  document.addEventListener('keydown', pane.__key, true);
  document.getElementById('pane').append(pane);
  document.body.classList.add('has-chat');
  fill(list);
}

export function closeFeed() {
  if (!pane) return;
  document.removeEventListener('keydown', pane.__key, true);
  pane.remove();
  pane = null;
  if (!window.__libreOpenChat) document.body.classList.remove('has-chat');
}

function order(c) {
  return BigInt(c.positions?.find((p) => p.list._ === 'chatListMain')?.order || '0');
}

async function fill(list) {
  const hide = await hidden();
  const channels = [...state.chats.values()].filter((c) => isChannel(c) && order(c) > 0n && !hide.has(c.id))
    .sort((a, b) => (order(b) > order(a) ? 1 : -1)).slice(0, CHANNELS);
  if (!channels.length) { clear(list).append(h('div', { class: 'empty' }, hide.size ? 'Все каналы скрыты из ленты' : 'Вы пока не подписаны на каналы')); return; }
  // Сначала — то, что уже есть на компьютере (без запросов к серверу). Сервер спрашиваем по одному каналу
  // и с паузой: 30 запросов истории сразу Telegram наказывает FLOOD_WAIT, и потом не грузятся сообщения в чатах.
  const parts = [];
  const want = PER_CHANNEL;
  const history = async (c, local) => {
    const last = c.last_message;
    if (!last) return [];
    const r = await td({ _: 'getChatHistory', chat_id: c.id, from_message_id: last.id, offset: 0, limit: want, only_local: local }).catch(() => null);
    const got = r?.messages || [];
    if (!got.some((m) => m.id === last.id)) got.unshift(last);
    return got;
  };
  for (const c of channels) parts.push(await history(c, true));
  const thin = channels.filter((c, i) => parts[i].length < 3).slice(0, 8);
  draw(parts.flat(), list, hide);
  if (!thin.length) return;
  for (const c of thin) {
    if (!pane) return;
    await new Promise((r) => setTimeout(r, 350));
    parts[channels.indexOf(c)] = await history(c, false);
  }
  if (pane) draw(parts.flat(), list, hide);
}

function draw(all, list, hide) {
  const posts = all.filter(Boolean).filter((m) => m.content?._ !== 'messagePinMessage' && !String(m.content?._).startsWith('messageChat'));
  // альбомы — один пост
  const seen = new Set();
  const uniq = posts.filter((m) => { if (!m.media_album_id || m.media_album_id === '0') return true; if (seen.has(m.media_album_id)) return false; seen.add(m.media_album_id); return true; });
  uniq.sort((a, b) => b.date - a.date);
  if (!pane) return;
  clear(list);
  if (!uniq.length) { list.append(h('div', { class: 'empty' }, 'Постов пока нет')); return; }
  for (const m of uniq.slice(0, 60)) list.append(card(m, list));
  if (hide.size) list.append(h('button', { class: 'btn small ghost feed-unhide', onclick: async () => { await window.libre.set('ui.feedHidden', []); fill(list); } }, `Вернуть скрытые каналы (${hide.size})`));
}

function card(m, list) {
  const chat = state.chats.get(m.chat_id);
  const c = m.content;
  const text = c.text || c.caption;
  const media = h('div', { class: 'fp-media' });
  const photo = c._ === 'messagePhoto' ? c.photo : null;
  const thumbOf = photo ? photo.sizes.find((s) => s.type === 'x') || photo.sizes[photo.sizes.length - 1] : null;
  const mini = photo?.minithumbnail || c.video?.minithumbnail || c.animation?.minithumbnail;
  if (mini) media.style.backgroundImage = `url(${minithumb(mini)})`;
  if (thumbOf) download(thumbOf.photo, 4).then((p) => { if (p) media.append(h('img', { src: fileUrl(p), loading: 'lazy' })); });
  else if (c.video?.thumbnail) download(c.video.thumbnail.file, 4).then((p) => { if (p) media.append(h('img', { src: fileUrl(p), loading: 'lazy' }), h('span', { class: 'fp-play' }, '▶')); });
  const reacts = (m.interaction_info?.reactions?.reactions || []).reduce((s, r) => s + r.total_count, 0);
  const open = () => { closeFeed(); emit('open-chat', m.chat_id); setTimeout(() => emit('jump-to-message', { chat_id: m.chat_id, id: m.id }), 300); };
  const el = h('article', { class: 'feed-post', onclick: open },
    h('div', { class: 'fp-head' }, avatar(chat || { id: m.chat_id }, 40), h('div', { class: 'fp-who' }, h('b', {}, chat?.title || 'Канал'), h('div', { class: 'muted small' }, shortDate(m.date)))),
    c._ === 'messageRichMessage' ? h('div', { class: 'fp-text' }, richMessage(m)) : text?.text ? h('div', { class: 'fp-text' }, formatted(text)) : mini || thumbOf || c.video ? null : h('div', { class: 'fp-text' }, preview(m)),
    mini || thumbOf || c.video ? media : null,
    h('div', { class: 'fp-foot muted small' },
      m.interaction_info?.view_count ? h('span', {}, icon('eye', 14), ' ' + compact(m.interaction_info.view_count)) : null,
      reacts ? h('span', {}, '❤ ' + compact(reacts)) : null,
      m.interaction_info?.reply_info?.reply_count ? h('span', {}, '💬 ' + compact(m.interaction_info.reply_info.reply_count)) : null));
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    contextMenu(e.clientX, e.clientY, [
      { label: 'Открыть в канале', action: open },
      { label: 'Скрыть канал из ленты', action: async () => {
        const hs = await hidden();
        hs.add(m.chat_id);
        await window.libre.set('ui.feedHidden', [...hs]);
        toast(`«${chat?.title || 'Канал'}» скрыт из ленты`);
        fill(list);
      } },
    ]);
  });
  return el;
}

function compact(n) {
  return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace('.0', '') + 'K' : String(n);
}
