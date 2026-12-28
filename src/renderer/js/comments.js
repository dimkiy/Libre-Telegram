// Комментарии к постам каналов — обсуждение в связанной группе, как в Telegram.
// Открываются панелью справа: пост сверху, комментарии, ответы и поле ввода.
import { h, clear, toast, fileUrl, minithumb, time, formatted, colorFor, contextMenu, loopVideo } from './util.js';
import { td, state, on, emit, download, senderName, senderId, preview } from './state.js';
import { avatar, badges } from './chats.js';
import { stickerView } from './sticker.js';
import { icon } from './icons.js';
import { poll } from './chat.js';
import { hasFocus } from './active.js';
import { richMessage } from './rich.js';
import { toggleMediaPanel } from './emoji.js';
import { parseMarkup, attachFormatting } from './format.js';

let panel = null;
let thread = null; // { chatId, threadId, postChatId, postId }
let replyTo = null;
let oldest = 0;
let loading = 0;      // номер открытия, для которого идёт загрузка (0 — ничего не грузится)
let openSeq = 0;
let done = false;
let total = 0;        // сколько комментариев всего, по данным Telegram
const shown = new Set();

export function initComments() {
  on('open-comments', ({ chatId, messageId, kind }) => open(chatId, messageId, kind));
  on('updateNewMessage', (u) => {
    const m = u.message;
    if (!panel || !thread || m.chat_id !== thread.chatId) return;
    if (m.topic_id?._ !== 'messageTopicThread' || m.topic_id.message_thread_id !== thread.threadId) return;
    addComment(m, true);
    readThread([m.id]);
  });
  on('updateMessageSendSucceeded', (u) => {
    if (!panel || u.message.chat_id !== thread?.chatId) return;
    const el = panel.querySelector(`.cm[data-id="${u.old_message_id}"]`);
    if (el) { shown.delete(u.old_message_id); el.replaceWith(comment(u.message)); shown.add(u.message.id); }
  });
  on('updateDeleteMessages', (u) => {
    if (!panel || u.chat_id !== thread?.chatId || !u.is_permanent) return;
    for (const id of u.message_ids) panel.querySelector(`.cm[data-id="${id}"]`)?.classList.add('cm-deleted');
  });
  on('open-chat', () => close());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel && !document.querySelector('.modal-back, .viewer, .ctx')) close(); });
}

// комментарии на экране считаются прочитанными, как в Telegram
function readThread(ids) {
  if (!thread || !ids.length || !hasFocus()) return;
  td({ _: 'viewMessages', chat_id: thread.chatId, message_ids: ids, source: { _: 'messageSourceMessageThreadHistory' }, force_read: true }).catch(() => {});
}

function close() {
  panel?.remove();
  panel = null;
  thread = null;
  replyTo = null;
  document.body.classList.remove('info-open', 'thread-open');
}

let kindNow = 'comments';
async function open(chatId, messageId, kind = 'comments') {
  kindNow = kind;
  close();
  let info;
  try {
    info = await td({ _: 'getMessageThread', chat_id: chatId, message_id: messageId });
  } catch (e) {
    toast(e.message === 'Message has no thread' ? (kind === 'thread' ? 'У этого сообщения нет ветки ответов' : 'У этого поста нет комментариев') : 'Комментарии недоступны: ' + e.message, 'bad');
    return;
  }
  thread = { chatId: info.chat_id, threadId: info.message_thread_id, postChatId: chatId, postId: messageId };
  oldest = 0;
  done = false;
  loading = 0;
  total = info.reply_info?.reply_count || 0;
  openSeq++;
  shown.clear();
  const list = h('div', { class: 'cm-list' });
  const head = h('div', { class: 'cm-post' });
  // сам пост канала, а если его нет — его копия в группе
  const root = (info.messages || []).find((m) => m.chat_id === chatId && m.id === messageId) || (info.messages || []).find((m) => m.chat_id === chatId) || info.messages?.[0]
    || await td({ _: 'getMessage', chat_id: chatId, message_id: messageId }).catch(() => null);
  if (root) head.append(postPreview(root));
  const input = h('textarea', { class: 'cm-input', rows: 1, placeholder: kind === 'thread' ? 'Ответить в ветке…' : 'Комментарий…', onkeydown: (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); }
  }, oninput: () => { input.style.height = 'auto'; input.style.height = Math.min(160, input.scrollHeight) + 'px'; } });
  const replyBar = h('div', { class: 'cm-reply', hidden: true });
  const fmtPreview = h('div', { class: 'fmt-preview', hidden: true });
  attachFormatting(input, { preview: fmtPreview });
  const canWrite = state.chats.get(info.chat_id)?.permissions?.can_send_basic_messages !== false;
  panel = h('aside', { class: 'info-panel thread-panel', role: 'dialog', 'aria-label': 'Комментарии' },
    h('header', { class: 'actionbar info-bar' },
      h('button', { class: 'icon-btn', title: 'Закрыть (Esc)', onclick: close }, icon('close')),
      h('div', { class: 'ab-title' }, kind === 'thread' ? 'Ветка' : 'Комментарии', h('span', { class: 'cm-count' }, info.reply_info?.reply_count ? ' · ' + info.reply_info.reply_count : ''))),
    h('div', { class: 'cm-scroll', onscroll: (e) => { if (e.target.scrollTop < 200) loadOlder(); } }, head, list),
    replyBar,
    fmtPreview,
    canWrite ? h('div', { class: 'cm-composer' },
      h('button', { class: 'icon-btn cm-emoji', title: 'Эмодзи, стикеры и GIF', onclick: (e) => { e.stopPropagation(); toggleMediaPanel(e.currentTarget, { input, host: panel, send: sendMedia, chatOf: () => thread?.chatId }); } }, icon('emoji')),
      input, h('button', { class: 'icon-btn send', title: 'Отправить', onclick: () => send(input) }, icon('send'))) : h('div', { class: 'cm-ro muted' }, 'Писать комментарии нельзя'));
  document.getElementById('pane').append(panel);
  document.body.classList.add('info-open', 'thread-open');
  await loadOlder(true);
  if (canWrite) input.focus();
}

function postPreview(m) {
  const c = m.content;
  const text = c.text || c.caption;
  // копия поста в группе обсуждения — подписываем каналом, откуда он пришёл
  const origin = m.forward_info?.origin;
  const name = (origin?._ === 'messageOriginChannel' && state.chats.get(origin.chat_id)?.title) || (thread && state.chats.get(thread.postChatId)?.title) || state.chats.get(m.chat_id)?.title || 'Пост';
  const body = c._ === 'messagePoll' ? poll(c.poll, m)
    : c._ === 'messageRichMessage' ? richMessage(m)
    : text?.text ? h('div', { class: 'cm-root-text' }, formatted(text)) : h('div', { class: 'muted' }, preview(m));
  const photo = c._ === 'messagePhoto' || c._ === 'messageVideo' ? media(m) || (c.video?.minithumbnail ? h('div', { class: 'cm-photo', style: { backgroundImage: `url("${minithumb(c.video.minithumbnail)}")`, aspectRatio: `${c.video.width || 16} / ${c.video.height || 9}` } }) : null) : null;
  return h('div', { class: 'cm-root' },
    h('div', { class: 'cm-root-name' }, name),
    photo,
    body,
    h('div', { class: 'cm-root-time muted small' }, time(m.date)));
}

// Telegram отдаёт историю ветки порциями, и первая часто почти пустая (только то, что уже есть на диске).
// Поэтому догружаем, пока не наберём экран или Telegram не скажет «больше нет».
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

async function page() {
  const r = await withTimeout(td({ _: 'getMessageThreadHistory', chat_id: thread.postChatId, message_id: thread.postId, from_message_id: oldest, offset: 0, limit: 50 }), 20000);
  let msgs = (r.messages || []).filter(Boolean);
  // запасной путь: поиск по ветке в группе обсуждения
  if (!msgs.length && !oldest && total) {
    const f = await td({ _: 'searchChatMessages', chat_id: thread.chatId, topic_id: { _: 'messageTopicThread', message_thread_id: thread.threadId }, query: '', sender_id: null, from_message_id: 0, offset: 0, limit: 50, filter: null }).catch(() => null);
    msgs = (f?.messages || []).filter(Boolean);
  }
  return msgs;
}

async function loadOlder(first = false) {
  if (!thread || done || loading === openSeq) return;
  const my = openSeq;
  loading = my;
  const scroll = panel.querySelector('.cm-scroll');
  const list = panel.querySelector('.cm-list');
  const before = scroll.scrollHeight - scroll.scrollTop;
  const spinner = first ? h('div', { class: 'empty small cm-loading' }, 'Загрузка комментариев…') : null;
  if (spinner) list.append(spinner);
  try {
    for (let round = 0; round < 6; round++) {
      const msgs = await page();
      if (my !== openSeq || !panel) return;
      const fresh = msgs.filter((m) => !shown.has(m.id) && m.id !== thread.threadId);
      for (const m of msgs) if (!oldest || m.id < oldest) oldest = m.id;
      for (const m of fresh) addComment(m, false);
      readThread(fresh.map((m) => m.id));
      if (!msgs.length || (msgs.length === 1 && msgs[0].id === thread.threadId)) { done = true; break; }
      // на первом открытии добираем до 30 комментариев (или сколько есть)
      const have = panel.querySelectorAll('.cm').length;
      if (!first || have >= Math.min(30, total || 30)) break;
    }
    spinner?.remove();
    if (first && !panel.querySelector('.cm')) list.append(h('div', { class: 'empty small cm-empty' }, kindNow === 'thread' ? 'Ответов пока нет — напишите первым' : total ? 'Комментарии есть, но Telegram их пока не отдал — попробуйте открыть ещё раз' : 'Комментариев пока нет — напишите первым'));
  } catch (e) {
    if (my !== openSeq || !panel) return;
    spinner?.remove();
    if (first) {
      const retry = h('div', { class: 'empty small' }, e.message === 'timeout' ? 'Telegram долго не отвечает. ' : 'Не удалось загрузить: ' + e.message + '. ',
        h('button', { class: 'btn small ghost', onclick: () => { retry.remove(); loadOlder(true); } }, 'Повторить'));
      list.append(retry);
    }
  } finally {
    if (loading === my) loading = 0;
  }
  if (!panel || my !== openSeq) return;
  if (first) scroll.scrollTop = scroll.scrollHeight;
  else scroll.scrollTop = scroll.scrollHeight - before;
}

function addComment(m, live) {
  if (!panel || shown.has(m.id) || m.id === thread.threadId) return;
  shown.add(m.id);
  const list = panel.querySelector('.cm-list');
  list.querySelector('.cm-empty')?.remove();
  const el = comment(m);
  // этот комментарий могли цитировать уже показанные — подставляем имя
  for (const q of list.querySelectorAll(`.cm-quote[data-reply="${m.id}"]`)) q.textContent = senderName(m.sender_id) + ': ' + (preview(m) || '');
  const after = [...list.children].find((x) => Number(x.dataset.id) > m.id);
  if (after) list.insertBefore(el, after); else list.append(el);
  if (live) {
    const scroll = panel.querySelector('.cm-scroll');
    if (m.is_outgoing || scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 160) scroll.scrollTop = scroll.scrollHeight;
  }
}

function media(m) {
  const c = m.content;
  if (c._ === 'messagePhoto') {
    const sizes = c.photo.sizes || [];
    const best = sizes.find((s) => s.width >= 320) || sizes.at(-1);
    const box = h('div', { class: 'cm-photo' });
    const mini = minithumb(c.photo.minithumbnail);
    if (mini) box.style.backgroundImage = `url("${mini}")`;
    if (best) {
      box.style.aspectRatio = `${best.width} / ${best.height}`;
      download(best.photo, 4).then((p) => { if (p) box.style.backgroundImage = `url("${fileUrl(p)}")`; });
    }
    return box;
  }
  if (c._ === 'messageAnimation' || c._ === 'messageVideo') {
    // GIF играет сам по кругу без звука, как в Telegram; у видео — только превью
    const v = c.animation || c.video;
    const box = h('div', { class: 'cm-photo cm-gif', style: { aspectRatio: `${v.width || 16} / ${v.height || 9}` } });
    const mini = minithumb(v.minithumbnail);
    if (mini) box.style.backgroundImage = `url("${mini}")`;
    if (v.thumbnail?.file) download(v.thumbnail.file, 4).then((p) => { if (p && v.thumbnail.format?._ !== 'thumbnailFormatMpeg4') box.style.backgroundImage = `url("${fileUrl(p)}")`; });
    if (c._ === 'messageAnimation' && (v.animation?.size || 0) < 8e6) download(v.animation, 4).then((p) => { if (p && box.isConnected !== false) box.append(loopVideo(fileUrl(p))); });
    if (c._ === 'messageVideo') box.append(h('span', { class: 'cm-play' }, '▶'));
    return box;
  }
  if (c._ === 'messageSticker') return stickerView(c.sticker, { cls: 'sticker cm-sticker' });
  if (c._ === 'messageAnimatedEmoji' && c.animated_emoji?.sticker) return stickerView(c.animated_emoji.sticker, { cls: 'sticker cm-sticker' });
  return null;
}

function comment(m) {
  const c = m.content;
  const sid = senderId(m.sender_id);
  const user = m.sender_id._ === 'messageSenderUser' ? state.users.get(sid) : null;
  const text = c.text || c.caption;
  const mediaEl = media(m);
  const replyId = m.reply_to?._ === 'messageReplyToMessage' && m.reply_to.message_id !== thread.threadId ? m.reply_to.message_id : 0;
  const replyEl = replyId ? h('div', { class: 'cm-quote', 'data-reply': String(replyId), onclick: () => {
    const t = panel.querySelector(`.cm[data-id="${replyId}"]`);
    if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1200); }
  } }, panel?.querySelector(`.cm[data-id="${replyId}"] .cm-name`)?.textContent || 'Ответ') : null;
  if (replyId && !panel?.querySelector(`.cm[data-id="${replyId}"]`)) {
    // ответ на ещё не загруженный комментарий — имя автора берём из самого сообщения
    td({ _: 'getMessage', chat_id: m.chat_id, message_id: replyId }).then((r) => { replyEl.textContent = senderName(r.sender_id) + ': ' + (preview(r) || ''); }).catch(() => {});
  }
  const el = h('div', { class: 'cm' + (m.is_outgoing ? ' out' : ''), 'data-id': String(m.id) },
    h('div', { class: 'cm-av', onclick: () => { if (user) emit('user-info', sid); } }, m.sender_id._ === 'messageSenderUser' ? avatar(user || { id: sid, first_name: '?' }, 34) : avatar(state.chats.get(sid) || { id: sid, title: '?' }, 34)),
    h('div', { class: 'cm-bubble' + (mediaEl && !text?.text ? ' bare' : '') },
      h('div', { class: 'cm-name', style: { color: colorFor(sid) } }, senderName(m.sender_id), user ? badges(user, null) : null),
      replyEl,
      mediaEl,
      text?.text ? h('div', { class: 'cm-text' }, formatted(text)) : (!mediaEl ? h('div', { class: 'cm-text muted' }, preview(m)) : null),
      h('div', { class: 'cm-meta' },
        m.interaction_info?.reactions?.reactions?.length ? h('span', { class: 'cm-react' }, m.interaction_info.reactions.reactions.slice(0, 3).map((r) => (r.type.emoji || '❤') + ' ' + r.total_count).join('  ')) : null,
        h('span', {}, time(m.date)))));
  el.addEventListener('dblclick', () => setReply(m));
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    contextMenu(e.clientX, e.clientY, [
      { label: 'Ответить', icon: 'reply', action: () => setReply(m) },
      c._ === 'messageAnimation' ? { label: 'Сохранить GIF', icon: 'download', action: () => td({ _: 'addSavedAnimation', animation: { _: 'inputFileRemote', id: c.animation.animation.remote.id } }).then(() => toast('GIF сохранён')).catch((er) => toast(er.message, 'bad')) } : null,
      text?.text ? { label: 'Копировать текст', icon: 'copy', action: () => { navigator.clipboard.writeText(text.text); toast('Скопировано'); } } : null,
      { label: 'Открыть в группе', icon: 'chat', action: () => { const chatId = thread.chatId; close(); emit('jump-to-message', { chat_id: chatId, id: m.id }); } },
    ].filter(Boolean));
  });
  return el;
}

function setReply(m) {
  replyTo = m;
  const bar = panel?.querySelector('.cm-reply');
  if (!bar) return;
  if (!m) { bar.hidden = true; clear(bar); return; }
  bar.hidden = false;
  clear(bar).append(icon('reply', 18), h('div', { class: 'cm-reply-mid' }, h('b', {}, senderName(m.sender_id)), h('div', { class: 'muted small' }, preview(m))),
    h('button', { class: 'icon-btn', title: 'Отменить', onclick: () => setReply(null) }, icon('close')));
  panel.querySelector('.cm-input')?.focus();
}

// стикер или GIF из панели — в ту же ветку, с ответом, если он выбран
async function sendMedia(content, inline = null) {
  if (!thread) return false;
  const base = { chat_id: thread.chatId, topic_id: { _: 'messageTopicThread', message_thread_id: thread.threadId }, reply_to: replyTo ? { _: 'inputMessageReplyToMessage', message_id: replyTo.id } : null, options: null };
  try {
    if (inline) await td({ _: 'sendInlineQueryResultMessage', ...base, query_id: inline.queryId, result_id: inline.resultId, hide_via_bot: true });
    else await td({ _: 'sendMessage', ...base, reply_markup: null, input_message_content: content });
    setReply(null);
    return true;
  } catch (e) {
    toast(e.message, 'bad');
    return false;
  }
}

async function send(input) {
  const text = input.value.trim();
  if (!text || !thread) return;
  input.value = '';
  input.__fmtPreview?.();
  input.style.height = 'auto';
  const ft = parseMarkup(text);
  if (!ft.text.trim()) return;
  try {
    await td({
      _: 'sendMessage', chat_id: thread.chatId,
      topic_id: { _: 'messageTopicThread', message_thread_id: thread.threadId },
      reply_to: replyTo ? { _: 'inputMessageReplyToMessage', message_id: replyTo.id } : null,
      input_message_content: { _: 'inputMessageText', text: ft },
    });
    setReply(null);
  } catch (e) {
    input.value = text;
    input.__fmtPreview?.();
    toast(e.message, 'bad');
  }
}
