// Окно переписки: история, альбомы, просмотр медиа, реакции, закреп, выделение, пересылка,
// отправка и вложения — плюс функции Libre: антиудаление, история правок, невидимка,
// калькулятор в поле ввода (PrizmaInputCalc) и чистка ссылок (PrizmaLinks).
import { loopVideo } from './util.js';
import { h, clear, fileUrl, minithumb, time, dayTitle, loader, duration, size, formatted, toast, modal, contextMenu, colorFor } from './util.js';
import { td, state, on, emit, download, senderName, senderId, preview, privateUserId, lastSeen, isChannel, userName, getUser } from './state.js';
import { avatar, libreStatus, badges, customEmoji } from './chats.js';
import { icon, setIcon } from './icons.js';
import { player, trackFromMessage } from './player.js';
import { voiceView } from './voice.js';
import { hasSendHooks, beforeSend, menuItems, installFile } from './userplugins.js';
import { startRecord, recording } from './record.js';
import { addToPlaylist } from './music.js';
import { stickerView, animatedEmojiView, animatedEmoji, reactionIcon } from './sticker.js';
import { richMessage } from './rich.js';
import { isTgLink, openTgLink, openAnyLink, isBotChat, startBot } from './links.js';
import { applyMentions } from './mentions.js';
import { parseMarkup, toMarkup, attachFormatting } from './format.js';
import { cardIdOf, giftCardFor, stripCard, findGift, loadCatalog } from './gifts.js';
import { openWallpaperPicker, hasOwnWall } from './wallpaper.js';
import { translate } from './translate.js';
import { startUploads } from './preload.js';
import { appear, carryOn, popIn, flySend, slideIn } from './motion.js';
import { askSend, IMG, GIF, AUD, VID } from './sendbox.js';
import { PANE, PANE_WIN } from './features.js';
import { hasFocus } from './active.js';

let chat = null;
let msgs = new Map();       // id -> message
let nodes = new Map();      // id -> element (у сообщений альбома — общий элемент)
let keptAll = [];           // удалённые собеседником сообщения этого чата
let oldest = 0;
let newest = 0;
let loadingOlder = false;
let loadingNewer = false;
let reachedStart = false;
let atLatest = true;        // загружен самый низ переписки
let missed = 0;             // новые сообщения, пока вы читаете историю выше
let unreadMark = 0;         // id, перед которым стоит «Непрочитанные сообщения»
let replyTo = null;
let editing = null;
let lastTyping = 0;
let focused = hasFocus();
let topic = null;           // открытая ветка форума: { id, name, color, unread, lastRead }
let forumList = false;      // в форуме показан список веток
let readTimer = 0;
let openSeq = 0;
const pinnedHidden = new Set();
const selected = new Set();
const typing = new Map();   // chatId -> Map(senderId -> action)

const $ = (id) => document.getElementById(id);
const QUICK_REACTIONS = ['👍', '❤', '🔥', '🥰', '👏', '😁', '🤔', '😢', '🎉', '🙏', '👎', '😱'];

export function initChat() {
  initTopics();
  on('open-chat', openChat);
  on('updateNewMessage', ({ message }) => { if (message.chat_id === chat?.id && inView(message)) addMessage(message, true); });
  on('open-topic', ({ chatId, topic: t }) => openChat(chatId, t));
  // черновик изменили на телефоне — подставляем, если вы сейчас не печатаете здесь
  on('updateChatDraftMessage', (u) => {
    if (!chat || u.chat_id !== chat.id || topic || editing) return;
    const input = $('composer-input');
    const key = draftKey(chat, null);
    const text = draftText(state.chats.get(chat.id));
    if (document.activeElement === input && input.value !== (draftSent.get(key) ?? '')) return;
    if (input.value === text) return;
    input.value = text;
    input.__fmtPreview?.();
    draftSent.set(key, text);
    autosize(input);
    updateCalc();
  });
  // нажали /команду в сообщении бота — отправляем её, как Telegram
  on('bot-command', (cmd) => {
    if (!chat || !canSend()) return;
    td({ _: 'sendMessage', chat_id: chat.id, topic_id: topicField(), reply_to: null, options: null, reply_markup: null, input_message_content: { _: 'inputMessageText', text: { _: 'formattedText', text: cmd, entities: [] }, link_preview_options: null, clear_draft: false } }).catch((e) => toast(e.message, 'bad'));
  });
  on('updateMessageSendSucceeded', ({ message, old_message_id }) => {
    if (message.chat_id !== chat?.id || !inView(message)) return;
    const had = msgs.has(old_message_id);
    msgs.delete(old_message_id);
    const n = nodes.get(old_message_id);
    nodes.delete(old_message_id);
    msgs.set(message.id, message);
    newest = Math.max(newest, message.id);
    if (albumOf(message)) { rerenderAlbum(albumOf(message), n); return; }
    const el = renderMessage(message);
    nodes.set(message.id, el);
    if (n) { carryOn(n, el); n.replaceWith(el); popIn(el.querySelector('.ticks')); } else if (!had) appendEl(el);
    markGroups();
  });
  on('updateMessageSendFailed', ({ message, error }) => {
    if (message.chat_id !== chat?.id) return;
    toast('Не отправлено: ' + (error?.message || ''), 'bad');
    replaceMessage(message);
  });
  on('updateMessageContent', ({ chat_id, message_id, new_content }) => {
    const m = chat_id === chat?.id && msgs.get(message_id);
    if (m) { m.content = new_content; replaceMessage(m); }
  });
  on('updateMessageContentOpened', ({ chat_id, message_id }) => {
    const m = chat_id === chat?.id && msgs.get(message_id);
    if (!m || !('is_listened' in m.content)) return;
    m.content.is_listened = true;
    nodes.get(message_id)?.querySelector('.v-dot')?.remove();
  });
  on('updateMessageEdited', ({ chat_id, message_id, edit_date, reply_markup }) => {
    const m = chat_id === chat?.id && msgs.get(message_id);
    if (m) { m.edit_date = edit_date; m.reply_markup = reply_markup; replaceMessage(m); }
  });
  on('updateMessageInteractionInfo', ({ chat_id, message_id, interaction_info }) => {
    const m = chat_id === chat?.id && msgs.get(message_id);
    if (m) { m.interaction_info = interaction_info; replaceMessage(m); }
  });
  on('updateMessageIsPinned', ({ chat_id, message_id, is_pinned }) => {
    if (chat_id !== chat?.id) return;
    const m = msgs.get(message_id);
    if (m) { m.is_pinned = is_pinned; replaceMessage(m); }
    loadPinned();
  });
  on('updateDeleteMessages', ({ chat_id, message_ids, is_permanent }) => {
    if (chat_id !== chat?.id || !is_permanent) return;
    for (const id of message_ids) if (!msgs.get(id)?.libre_deleted) removeMessage(id);
  });
  on('updateChatReadOutbox', (u) => { if (u.chat_id === chat?.id) refreshTicks(); });
  on('chat', (c) => { if (c.id === chat?.id) syncReadBtn(); });
  on('updateChatAction', (u) => {
    const m = typing.get(u.chat_id) || new Map();
    const sid = senderId(u.sender_id);
    if (u.action._ === 'chatActionCancel') m.delete(sid); else m.set(sid, u.action);
    typing.set(u.chat_id, m);
    if (u.chat_id === chat?.id) renderHeader();
  });
  on('user', (u) => { if (chat && privateUserId(chat) === u.id) renderHeader(); });
  on('libre-status', () => chat && renderHeader());
  on('settings', ({ k }) => {
    if (chat && k === 'invisibleRead') renderHeader();
    if (k === 'textSize') applyTextSize();
    if (k === 'timeSeconds' && chat && !forumList) renderAll(true);
    if (k === 'inputCalc') updateCalc();
  });
  on('jump-to-message', async ({ chat_id, id }) => {
    if (isForum(chat_id)) {
      // в форуме сообщение лежит в своей ветке — открываем её
      const m = await td({ _: 'getMessage', chat_id, message_id: id }).catch(() => null);
      const tid = m?.topic_id?.forum_topic_id;
      if (tid && (chat?.id !== chat_id || topic?.id !== tid)) {
        const t = await td({ _: 'getForumTopic', chat_id, forum_topic_id: tid }).catch(() => null);
        await openChat(chat_id, topicOf(t) || { id: tid, name: 'Ветка' });
      }
    } else if (chat_id !== chat?.id) await openChat(chat_id);
    jumpTo(id);
  });
  on('traces-cleared', () => {
    keptAll = [];
    for (const [id, m] of [...msgs]) if (m.libre_deleted) removeMessage(id);
  });
  on('chat-cleared', (id) => { if (id === chat?.id) { resetView(); keptAll = []; renderAll(); } });
  applyTextSize();

  window.libre.onKept(({ chat_id, message_ids }) => {
    if (chat_id !== chat?.id) return;
    for (const id of message_ids) {
      const m = msgs.get(id);
      if (m) { m.libre_deleted = Date.now(); replaceMessage(m); }
    }
  });
  window.libre.onFocus((f) => { focused = f; if (f) readVisible(); });
  window.addEventListener('focus', () => { focused = true; readVisible(); });
  window.addEventListener('blur', () => { focused = hasFocus(); saveDraft(); });
  window.addEventListener('beforeunload', () => saveDraft());

  const list = $('messages');
  list.addEventListener('scroll', () => {
    if (list.scrollTop < 400) loadOlder();
    const fromBottom = list.scrollHeight - list.scrollTop - list.clientHeight;
    if (fromBottom < 400 && !atLatest) loadNewer();
    if (fromBottom < 40 && atLatest && missed) missed = 0;
    clearTimeout(readTimer);
    readTimer = setTimeout(() => readVisible(), 250);
    updateFab();
  });
  watchDays(list);
  list.addEventListener('contextmenu', onContext);
  list.addEventListener('click', onListClick);
  $('to-bottom').addEventListener('click', toBottom);

  const input = $('composer-input');
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendText(); }
    if (e.key === 'ArrowUp' && !input.value) editLast();
  });
  input.addEventListener('input', () => {
    autosize(input);
    updateCalc();
    draftSoon();
    if (chat && Date.now() - lastTyping > 5000 && input.value) {
      lastTyping = Date.now();
      td({ _: 'sendChatAction', chat_id: chat.id, topic_id: topicField(), action: { _: 'chatActionTyping' } }).catch(() => {});
    }
  });
  input.addEventListener('paste', onPaste);
  attachFormatting(input, { preview: $('fmt-preview') });
  $('send-btn').addEventListener('click', () => (sendMode() === 'mic' ? recordVoice() : sendText()));
  $('attach-btn').addEventListener('click', attach);
  $('reply-close').addEventListener('click', () => { setReply(null); setEdit(null); });
  $('calc-chip').addEventListener('click', () => {
    const v = $('calc-chip').dataset.value;
    if (!v) return;
    input.value = v;
    autosize(input);
    updateCalc();
    input.focus();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.modal-back, .viewer, .story-viewer, .ctx, .info-panel, .emoji-panel:not([hidden]), .search-in-chat') && !document.body.classList.contains('drawer-open')) {
      if (document.body.classList.contains('selecting')) clearSelection();
      else if (replyTo || editing) { setReply(null); setEdit(null); }
      else if (topic) openChat(chat.id, null);          // из ветки — к списку веток
      else if (chat && document.activeElement?.id !== 'chat-search') closeCurrentChat(); // как в Telegram Desktop
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && chat && !document.querySelector('.modal-back')) { e.preventDefault(); searchInChat(); }
  });
  document.addEventListener('dragover', (e) => { if (chat) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    if (!chat) return;
    e.preventDefault();
    const files = [...e.dataTransfer.files].map((f) => window.libre.filePath(f)).filter(Boolean);
    if (files.length) sendFiles(files);
  });
}

function applyTextSize() {
  const px = Math.min(22, Math.max(12, Number(state.settings.textSize) || 16));
  document.documentElement.style.setProperty('--msg-size', px + 'px');
}

function autosize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 220) + 'px';
  if (el.id === 'composer-input') syncSend();
}

// поле пустое — на месте «Отправить» микрофон, как в Telegram
const sendMode = () => (!$('composer-input').value.trim() && !editing && chat && chat.permissions?.can_send_voice_notes !== false ? 'mic' : 'send');
function syncSend() {
  const b = $('send-btn'), mode = sendMode();
  if (b.dataset.mode === mode) return;
  const first = !b.dataset.mode;
  b.dataset.mode = mode;
  b.title = mode === 'mic' ? 'Записать голосовое' : 'Отправить (Enter)';
  setIcon(b, mode);
  if (!first) popIn(b.querySelector('svg'));
}
function recordVoice() {
  if (!chat || recording()) return;
  const target = chat, topicId = topicField(), reply = replyTo;
  startRecord({
    chatId: target.id, chatName: target.title, topicId,
    send: async (v) => {
      if (chat?.id === target.id) setReply(null);
      try {
        await td({
          _: 'sendMessage', chat_id: target.id, topic_id: topicId, reply_to: reply ? { _: 'inputMessageReplyToMessage', message_id: reply.id } : null,
          input_message_content: { _: 'inputMessageVoiceNote', voice_note: { _: 'inputVoiceNote', voice_note: local(v.path), duration: v.duration, waveform: v.waveform }, caption: null, self_destruct_type: null },
        });
        if (chat?.id === target.id && !atLatest) toBottom();
      } catch (e) { toast('Голосовое не отправлено: ' + e.message, 'bad'); }
    },
  });
}

// Номер показанной переписки: ответы на запросы, начатые в прошлом чате, не должны мешать новому.
let viewSeq = 0;
function resetView() {
  viewSeq++;
  loadingOlder = false;
  loadingNewer = false;
  msgs = new Map();
  nodes = new Map();
  oldest = 0;
  newest = 0;
  reachedStart = false;
  atLatest = true;
  missed = 0;
  unreadMark = 0;
  clearSelection();
}

// ---------- черновики: сохраняются в Telegram, как в официальном приложении (видны на телефоне и наоборот) ----------
let draftT = 0;
let draftSent = new Map(); // chatId:topic -> последний отправленный в Telegram текст
const draftKey = (c, t) => c.id + ':' + (t?.id || 0);
function draftText(c) {
  const d = c?.draft_message;
  const ft = d?.content?.text ?? d?.input_message_text?.text;
  return ft ? toMarkup(ft) : '';
}
function saveDraft(c = chat, t = topic, text = $('composer-input').value, reply = replyTo) {
  clearTimeout(draftT);
  if (!c || editing || forumList) return;
  const key = draftKey(c, t);
  const prev = draftSent.has(key) ? draftSent.get(key) : (t ? '' : draftText(c));
  if (text === prev && !reply) return;
  draftSent.set(key, text);
  const topicId = t ? { _: 'messageTopicForum', forum_topic_id: t.id } : null;
  const draft = text.trim() ? { _: 'draftMessage', reply_to: reply ? { _: 'inputMessageReplyToMessage', message_id: reply.id } : null, date: 0, content: { _: 'draftMessageContentText', text: parseMarkup(text), link_preview_options: null }, effect_id: 0, suggested_post_info: null } : null;
  td({ _: 'setChatDraftMessage', chat_id: c.id, topic_id: topicId, draft_message: draft }).catch(() => {});
}
function draftSoon() {
  clearTimeout(draftT);
  draftT = setTimeout(() => saveDraft(), 1500);
}

async function openChat(id, t = null) {
  if (chat?.id === id && (topic?.id || 0) === (t?.id || 0)) {
    // чат уже открыт, но сверху может быть Музыка или Настройки — возвращаемся в него
    document.body.classList.add('has-chat');
    emit('view', 'chats');
    return;
  }
  if (chat) saveDraft();
  const seq = ++openSeq;
  if (chat && chat.id !== id) td({ _: 'closeChat', chat_id: chat.id }).catch(() => {});
  const next = state.chats.get(id) || await td({ _: 'getChat', chat_id: id });
  if (seq !== openSeq) return;
  chat = next;
  topic = t;
  forumList = !t && isForum(id);
  window.__libreOpenChat = id;
  resetView();
  setReply(null);
  setEdit(null);
  document.body.classList.add('has-chat');
  emit('view', 'chats');
  emit('chat-opened', id);
  $('chat-empty').hidden = true;
  $('chat').hidden = false;
  clear($('messages')).append(loader());
  $('to-bottom').hidden = true;
  renderHeader();
  const canWrite = canSend();
  $('composer').hidden = !canWrite;
  $('composer-readonly').hidden = canWrite;
  $('composer-input').value = topic ? '' : draftText(chat);
  $('composer-input').__fmtPreview?.();
  draftSent.set(draftKey(chat, topic), $('composer-input').value);
  autosize($('composer-input'));
  updateCalc();
  td({ _: 'openChat', chat_id: id }).catch(() => {});
  $('pinned-bar').hidden = true;
  if (forumList) {
    keptAll = [];
    // форум: сначала список веток, как в Telegram
    $('composer').hidden = true;
    $('composer-readonly').hidden = true;
    await renderTopics(seq);
    return;
  }
  keptAll = topic ? [] : await window.libre.kept(id).catch(() => []);
  if (seq !== openSeq) return;
  if (!topic) loadPinned();
  // как в Telegram: открываем на первом непрочитанном
  const lastRead = topic ? topic.lastRead : chat.last_read_inbox_message_id;
  const unreadCount = topic ? topic.unread : chat.unread_count;
  if (unreadCount > 0 && lastRead) await loadAround(lastRead, { divider: true });
  else await loadOlder(true);
  if (seq === openSeq) { $('messages').querySelector(':scope > .loader')?.remove(); slideIn($('messages'), 0, 22); }
  if (canWrite && seq === openSeq) $('composer-input').focus();
  // пустой чат с ботом — кнопка «Запустить», как в Telegram
  if (seq === openSeq && isBotChat(chat) && !msgs.size && !chat.last_message) {
    const c = chat;
    $('messages').append(h('div', { class: 'bot-start' }, h('div', { class: 'muted' }, 'Это бот. Нажмите, чтобы начать.'), h('button', { class: 'btn primary', onclick: (e) => { e.currentTarget.parentElement.remove(); startBot(c); } }, 'ЗАПУСТИТЬ')));
  }
}

// ---------- ветки форумов ----------

export function isForum(chatId) {
  const c = state.chats.get(chatId);
  return c?.type._ === 'chatTypeSupergroup' && !c.type.is_channel && !!state.supergroups.get(c.type.supergroup_id)?.is_forum;
}

function topicOf(t) {
  if (!t?.info) return null;
  return { id: t.info.forum_topic_id, name: t.info.name, color: t.info.icon?.color || 0x6fb9f0, unread: t.unread_count || 0, lastRead: t.last_read_inbox_message_id || 0, closed: t.info.is_closed };
}

const topicField = () => (topic ? { _: 'messageTopicForum', forum_topic_id: topic.id } : null);

// сообщение относится к тому, что сейчас открыто (весь чат или одна ветка)
function inView(m) {
  if (forumList) return false;
  if (!topic) return true;
  return m.topic_id?._ === 'messageTopicForum' && m.topic_id.forum_topic_id === topic.id;
}

let topicsTimer = 0;
async function renderTopics(seq = openSeq) {
  const list = $('messages');
  const chatId = chat.id;
  const r = await td({ _: 'getForumTopics', chat_id: chatId, query: '', icon_custom_emoji_id: 0, exclude_open: false, exclude_closed: false, offset_date: 0, offset_message_id: 0, offset_forum_topic_id: 0, limit: 100 }).catch((e) => { toast(e.message, 'bad'); return null; });
  if (seq !== openSeq || chat?.id !== chatId || !forumList) return;
  const topics = (r?.topics || []).filter((t) => !t.info.is_hidden || t.info.is_general);
  clear(list).append(h('div', { class: 'topics' },
    h('div', { class: 'topics-head' }, `${topics.length} ${plural(topics.length, 'ветка', 'ветки', 'веток')}`),
    topics.length ? topics.map((t) => {
      const ti = topicOf(t);
      const last = t.last_message;
      return h('button', { class: 'topic-row', 'data-topic': ti.id, onclick: () => openChat(chatId, ti) },
        // значок ветки — премиум-эмодзи, если его выбрали, иначе цветной кружок с буквой
        t.info.icon?.custom_emoji_id && t.info.icon.custom_emoji_id !== '0' && !t.info.is_general
          ? h('span', { class: 'topic-ic has-ce' }, customEmoji(t.info.icon.custom_emoji_id, 0, 'cemoji', ti.name.slice(0, 1)))
          : h('span', { class: 'topic-ic', style: { '--tc': '#' + (ti.color >>> 0 & 0xffffff).toString(16).padStart(6, '0') } }, t.info.is_general ? '#' : ti.name.slice(0, 1).toUpperCase()),
        h('span', { class: 'topic-mid' },
          h('span', { class: 'topic-top' }, h('b', {}, ti.name), t.is_pinned ? icon('pin', 14) : null, ti.closed ? h('span', { class: 'topic-closed' }, 'закрыта') : null,
            h('span', { class: 'topic-date' }, last ? shortTime(last.date) : '')),
          h('span', { class: 'topic-last' }, last ? (last.sender_id ? senderName(last.sender_id) + ': ' : '') + preview(last) : 'Нет сообщений')),
        ti.unread ? h('span', { class: 'badge' }, String(ti.unread)) : null);
    }) : h('div', { class: 'service' }, h('span', {}, 'В этом форуме пока нет веток'))));
}

function shortTime(d) {
  const t = new Date(d * 1000);
  return t.toDateString() === new Date().toDateString() ? t.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : t.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

export function initTopics() {
  const again = ({ chat_id, info }) => {
    const cid = chat_id || info?.chat_id;
    if (!forumList || cid !== chat?.id) return;
    clearTimeout(topicsTimer);
    topicsTimer = setTimeout(() => renderTopics(), 400);
  };
  on('updateForumTopicInfo', again);
  on('updateForumTopic', again);
  on('updateNewMessage', ({ message }) => again({ chat_id: message.chat_id }));
}

export function closeCurrentChat() {
  if (!chat) return;
  saveDraft();
  td({ _: 'closeChat', chat_id: chat.id }).catch(() => {});
  openSeq++;
  chat = null;
  topic = null;
  forumList = false;
  window.__libreOpenChat = 0;
  resetView();
  clear($('messages'));
  $('chat').hidden = true;
  $('chat-empty').hidden = false;
  document.body.classList.remove('has-chat');
  emit('chat-opened', 0);
}

function canSend() {
  if (!chat) return false;
  if (isChannel(chat)) {
    const sg = state.supergroups.get(chat.type.supergroup_id);
    const st = sg?.status?._;
    return st === 'chatMemberStatusCreator' || (st === 'chatMemberStatusAdministrator' && !!sg.status.rights?.can_post_messages);
  }
  return chat.permissions?.can_send_basic_messages !== false || chat.type._ === 'chatTypePrivate';
}

function renderHeader() {
  drawHeader();
  emit('head-drawn');
}

function drawHeader() {
  const head = $('chat-head');
  const uid = privateUserId(chat);
  const user = uid ? state.users.get(uid) : null;
  const isMe = uid && uid === state.me?.id;
  let sub = '';
  const acts = typing.get(chat.id);
  if (acts?.size) {
    const [sid, a] = [...acts.entries()][0];
    const who = chat.type._ === 'chatTypePrivate' ? '' : (userName(state.users.get(sid)).split(' ')[0] + ' ');
    sub = who + actionText(a);
  } else if (isMe) sub = '';
  else if (user) sub = user.type?._ === 'userTypeBot' ? 'бот' : lastSeen(user);
  else if (chat.type._ === 'chatTypeSupergroup') {
    const sg = state.supergroups.get(chat.type.supergroup_id);
    sub = sg?.member_count ? `${sg.member_count.toLocaleString('ru-RU')} ${isChannel(chat) ? plural(sg.member_count, 'подписчик', 'подписчика', 'подписчиков') : plural(sg.member_count, 'участник', 'участника', 'участников')}` : (isChannel(chat) ? 'канал' : 'группа');
  } else if (chat.type._ === 'chatTypeBasicGroup') {
    const bg = state.basicGroups.get(chat.type.basic_group_id);
    sub = bg ? `${bg.member_count} ${plural(bg.member_count, 'участник', 'участника', 'участников')}` : 'группа';
  }
  const ls = uid ? libreStatus.get(uid)?.status : null;
  const lsText = ls ? ['', 'нет на месте', 'не беспокоить', ''][ls.s] + (ls.text ? (ls.s ? ' · ' : '') + ls.text : '') : '';
  if (topic) {
    clear(head).append(
      h('button', { class: 'icon-btn', title: 'Все ветки', onclick: () => openChat(chat.id, null) }, icon('back')),
      h('div', { class: 'head-click', onclick: () => emit('chat-info', chat.id), title: 'Информация о группе' },
        h('span', { class: 'topic-ic big', style: { '--tc': '#' + (topic.color >>> 0 & 0xffffff).toString(16).padStart(6, '0') } }, topic.name.slice(0, 1).toUpperCase()),
        h('div', { class: 'head-mid' },
          h('div', { class: 'head-title' }, h('span', { class: 'chat-name' }, topic.name)),
          h('div', { class: 'head-sub' + (acts?.size ? ' accent' : '') }, acts?.size ? sub : chat.title))),
      readButton(),
      h('button', { class: 'icon-btn', title: 'Поиск по чату (Ctrl+F)', onclick: searchInChat }, icon('search')),
      h('button', { class: 'icon-btn', title: 'Ещё', onclick: headerMenu }, icon('more')));
    return;
  }
  if (forumList) sub = (sub ? sub + ' · ' : '') + 'ветки';
  clear(head).append(...[
    h('button', { class: 'icon-btn back', title: 'Назад', onclick: () => document.body.classList.remove('has-chat') }, icon('back')),
    h('div', { class: 'head-click', onclick: () => emit('chat-info', chat.id), title: 'Информация о чате' },
      isMe ? h('div', { class: 'avatar saved', style: { width: '42px', height: '42px' } }, icon('bookmarkFill', 22)) : avatar(chat, 42),
      h('div', { class: 'head-mid' },
        h('div', { class: 'head-title' }, h('span', { class: 'chat-name' }, isMe ? 'Избранное' : chat.title), isMe ? null : badges(user, chat)),
        h('div', { class: 'head-sub' + (acts?.size ? ' accent' : '') }, sub, lsText ? h('span', { class: 'libre-st libre-s' + ls.s }, ' · ' + lsText) : null))),
    state.settings.invisibleRead ? h('button', { class: 'ghost-chip', title: 'Включено «Невидимое чтение»: сообщения не отмечаются прочитанными. Нажмите, чтобы выключить', onclick: async () => {
      const { setSetting } = await import('./state.js');
      await setSetting('invisibleRead', false);
      toast('Невидимое чтение выключено — сообщения отмечаются прочитанными');
      readVisible();
    } }, icon('eye', 16), 'Невидимка') : null,
    readButton(),
    h('button', { class: 'icon-btn', title: 'Поиск по чату (Ctrl+F)', onclick: searchInChat }, icon('search')),
    h('button', { class: 'icon-btn', title: 'Ещё', onclick: headerMenu }, icon('more')),
    PANE && !PANE_WIN ? h('button', { class: 'icon-btn pane-close', title: 'Закрыть второй чат', onclick: closeCurrentChat }, icon('close')) : null].filter(Boolean));
}

// «Прочитать»: видна, пока в чате есть непрочитанное, а сам Libre его не отмечает («Невидимка»)
let readBusy = false;
function readButton() {
  const b = h('button', { id: 'read-btn', class: 'btn small', title: 'Отметить прочитанным — собеседник увидит галочки', onclick: markRead });
  queueMicrotask(syncReadBtn);
  return b;
}
function syncReadBtn() {
  const b = $('read-btn');
  if (!b || !chat || readBusy) return;
  const n = topic ? 0 : chat.unread_count || 0;
  b.hidden = !state.settings.invisibleRead || !(n || chat.is_marked_as_unread || (topic && chat.unread_count));
  b.classList.remove('done');
  clear(b).append('Прочитать', n ? h('span', { class: 'rb-n' }, n > 99 ? '99+' : String(n)) : '');
}
async function markRead() {
  if (!chat || readBusy) return;
  const c = chat, b = $('read-btn'), last = topic ? 0 : c.last_message?.id || 0;
  readBusy = true;
  b.disabled = true;
  clear(b).append(h('span', { class: 'spin' }), 'Отмечаю…');
  try {
    const ids = [...new Set([...sortedIds().filter((id) => { const m = msgs.get(id); return id > 0 && !m.libre_deleted && !m.sending_state; }).slice(-99), last])].filter(Boolean);
    if (ids.length) await td({ _: 'viewMessages', chat_id: c.id, message_ids: ids, source: { _: topic ? 'messageSourceForumTopicHistory' : 'messageSourceChatHistory' }, force_read: true, libre_force: true });
    if (c.is_marked_as_unread) await td({ _: 'toggleChatIsMarkedAsUnread', chat_id: c.id, is_marked_as_unread: false });
    // ответ сервера приходит отдельно: счётчик обнулится через updateChatReadInbox
    for (let i = 0; i < 30 && !topic && c.unread_count && chat === c; i++) await new Promise((ok) => setTimeout(ok, 100));
    if (chat !== c) return;
    if (!topic && c.unread_count) toast('Telegram пока не подтвердил прочтение. Проверьте связь и нажмите «Прочитать» ещё раз', 'bad');
    else if (b.isConnected) {
      b.classList.add('done');
      clear(b).append(icon('checks', 18), 'Прочитано');
      await new Promise((ok) => setTimeout(ok, 1100));
    }
  } catch (e) {
    toast('Не удалось отметить прочитанным: ' + e.message, 'bad');
  } finally {
    readBusy = false;
    if ($('read-btn')) $('read-btn').disabled = false;
    syncReadBtn();
  }
}

function headerMenu(e) {
  const r = e.currentTarget.getBoundingClientRect();
  contextMenu(r.right - 230, r.bottom + 4, [
    { label: 'Информация', icon: 'info', action: () => emit('chat-info', chat.id) },
    { label: 'Музыка из этого чата', icon: 'music', action: () => emit('music-chat', chat.id) },
    { label: 'Выбрать сообщения', icon: 'select', action: () => { document.body.classList.add('selecting'); renderSelectBar(); } },
    { label: autoTranslate.has(chat.id) ? 'Не переводить чат' : 'Перевести чат', icon: 'translate', action: () => toggleChatTranslate() },
    { label: hasOwnWall(chat.id) ? 'Фон этого чата (свой)' : 'Фон этого чата', icon: 'image', action: () => openWallpaperPicker(chat.id) },
    PANE ? null : { label: 'Открыть рядом', icon: 'copy', action: () => emit('open-split', chat.id) },
    PANE_WIN ? null : { label: 'В отдельном окне', icon: 'devices', action: () => window.libre.openPaneWindow(chat.id).catch((er) => toast(er.message, 'bad')) },
    { label: 'Очистить историю', icon: 'delete', danger: true, action: () => emit('chat-clear', chat.id) },
  ]);
}

function actionText(a) {
  switch (a._) {
    case 'chatActionTyping': return 'печатает…';
    case 'chatActionRecordingVoiceNote': return 'записывает голосовое…';
    case 'chatActionUploadingVoiceNote': return 'отправляет голосовое…';
    case 'chatActionUploadingPhoto': return 'отправляет фото…';
    case 'chatActionUploadingVideo': return 'отправляет видео…';
    case 'chatActionUploadingDocument': return 'отправляет файл…';
    case 'chatActionRecordingVideoNote': return 'записывает видео…';
    case 'chatActionChoosingSticker': return 'выбирает стикер…';
    default: return 'что-то делает…';
  }
}

// Плашки дат «прилипают» к верху. Чтобы даты разных дней не ложились друг на друга,
// следующая выталкивает предыдущую вверх, как в Telegram, а полностью закрытая скрывается.
function watchDays(list) {
  let q = false;
  const run = () => {
    q = false;
    const days = [...list.querySelectorAll(':scope > .day')];
    const box = days.map((d) => d.getBoundingClientRect());
    days.forEach((d, i) => {
      const over = i + 1 < days.length ? Math.max(0, box[i].bottom + 4 - box[i + 1].top) : 0;
      const label = d.firstElementChild;
      const hide = over >= box[i].height;
      label.style.visibility = hide ? 'hidden' : '';
      label.style.transform = over && !hide ? `translateY(${-over}px)` : '';
    });
  };
  const soon = () => { if (!q) { q = true; requestAnimationFrame(run); } };
  list.addEventListener('scroll', soon, { passive: true });
  list.addEventListener('load', soon, true); // картинка загрузилась — высоты сдвинулись
  new MutationObserver(soon).observe(list, { childList: true });
  new ResizeObserver(soon).observe(list);
}

// ---------- загрузка истории ----------

async function fetchHistory(from, offset, limit) {
  const req = topic
    ? { _: 'getForumTopicHistory', chat_id: chat.id, forum_topic_id: topic.id, from_message_id: from, offset, limit }
    : { _: 'getChatHistory', chat_id: chat.id, from_message_id: from, offset, limit, only_local: false };
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await td(req);
      return r.messages || [];
    } catch (e) {
      // Telegram просит подождать (FLOOD_WAIT / 429) — ждём и повторяем, чат не остаётся пустым
      const wait = Number((/(?:FLOOD_WAIT_|retry after |Too Many Requests: retry after )(\d+)/i.exec(e.message) || [])[1]);
      if (attempt >= 2 || !(wait > 0 || e.status === 429 || /flood|too many/i.test(e.message))) throw e;
      const sec = Math.min(wait || 3, 30);
      toast(`Telegram просит подождать ${sec} с — история догрузится сама`);
      await new Promise((r) => setTimeout(r, sec * 1000));
      if (chat?.id !== req.chat_id) return [];
    }
  }
}

function mergeKept(lo, hi) {
  for (const k of keptAll) {
    if (!msgs.has(k.id) && k.id >= lo && k.id <= hi) msgs.set(k.id, k);
  }
}

async function loadOlder(first = false) {
  if (loadingOlder || reachedStart || !chat || forumList) return;
  loadingOlder = true;
  const view = viewSeq;
  const list = $('messages');
  const beforeH = list.scrollHeight;
  const beforeTop = list.scrollTop;
  try {
    const got = [];
    let from = oldest;
    for (let i = 0; i < 4 && got.length < 40; i++) {
      const r = await fetchHistory(from, 0, 50);
      if (view !== viewSeq) return;
      const fresh = r.filter((m) => m.id !== from && !msgs.has(m.id) && !got.some((g) => g.id === m.id));
      if (!fresh.length) {
        // Telegram ещё не отдал историю, хотя последнее сообщение известно, — это не пустой чат, спросим ещё раз
        if (first && !got.length && i < 3 && chat.last_message && inView(chat.last_message)) {
          await new Promise((ok) => setTimeout(ok, 350));
          if (view !== viewSeq) return;
          continue;
        }
        reachedStart = true;
        break;
      }
      got.push(...fresh);
      from = Math.min(...r.map((m) => m.id));
    }
    if (!got.length && !first) { if (reachedStart) renderAll(true); return; }
    const lowest = got.length ? Math.min(...got.map((m) => m.id)) : oldest;
    const highest = got.length ? Math.max(...got.map((m) => m.id)) : newest;
    for (const m of got) msgs.set(m.id, m);
    mergeKept(reachedStart ? 0 : lowest, first ? Number.MAX_SAFE_INTEGER : (oldest || highest));
    oldest = lowest || oldest;
    if (first) newest = Math.max(newest, highest);
    renderAll();
    if (first) list.scrollTop = list.scrollHeight;
    else list.scrollTop = list.scrollHeight - beforeH + beforeTop;
    if (first) readVisible();
    emit('history-ready', { id: chat.id, list: sortedIds().map((id) => msgs.get(id)) });
  } catch (e) {
    if (view === viewSeq) toast(e.message, 'bad');
  } finally {
    if (view === viewSeq) loadingOlder = false;
  }
}

async function loadNewer() {
  if (loadingNewer || atLatest || !chat || !newest || forumList) return;
  loadingNewer = true;
  const view = viewSeq;
  try {
    const r = await fetchHistory(newest, -49, 50);
    if (view !== viewSeq) return;
    const fresh = r.filter((m) => m.id > newest);
    if (!fresh.length) { atLatest = true; missed = 0; updateFab(); return; }
    for (const m of fresh) msgs.set(m.id, m);
    const top = Math.max(...fresh.map((m) => m.id));
    if (fresh.length < 20 || (chat.last_message && top >= chat.last_message.id)) atLatest = true;
    mergeKept(newest, atLatest ? Number.MAX_SAFE_INTEGER : top);
    newest = top;
    const list = $('messages');
    const keep = list.scrollTop;
    renderAll();
    list.scrollTop = keep;
    readVisible();
  } catch (e) {
    toast(e.message, 'bad');
  } finally {
    if (view === viewSeq) loadingNewer = false;
  }
}

// Загрузить переписку вокруг сообщения (переход к ответу, закрепу, результату поиска, непрочитанным).
async function loadAround(id, { divider = false, flash = false } = {}) {
  resetView();
  const view = viewSeq;
  const r = await fetchHistory(id, -25, 50).catch((e) => { toast(e.message, 'bad'); return []; });
  if (view !== viewSeq) return;
  if (!r.length) { await loadOlder(true); return; }
  for (const m of r) msgs.set(m.id, m);
  oldest = Math.min(...r.map((m) => m.id));
  newest = Math.max(...r.map((m) => m.id));
  atLatest = !chat.last_message || newest >= chat.last_message.id;
  mergeKept(oldest, atLatest ? Number.MAX_SAFE_INTEGER : newest);
  if (divider) unreadMark = sortedIds().find((x) => x > id && !msgs.get(x).is_outgoing) || 0;
  renderAll();
  const list = $('messages');
  const target = divider && unreadMark ? list.querySelector('.unread-divider') : nodes.get(id) || nodes.get(sortedIds().find((x) => x >= id));
  if (target) target.scrollIntoView({ block: divider ? 'start' : 'center' });
  else list.scrollTop = list.scrollHeight;
  if (flash) flashEl(nodes.get(id));
  updateFab();
  readVisible();
}

function sortedIds() {
  return [...msgs.keys()].sort((a, b) => a - b);
}

const albumOf = (m) => (m?.media_album_id && m.media_album_id !== '0' ? m.media_album_id : null);

function albumMembers(albumId) {
  return sortedIds().map((id) => msgs.get(id)).filter((m) => albumOf(m) === albumId);
}

function renderAll(keepScroll = false) {
  const list = $('messages');
  const fromBottom = list.scrollHeight - list.scrollTop;
  clear(list);
  nodes = new Map();
  let lastDay = '';
  if (reachedStart) list.append(h('div', { class: 'start-mark' }, 'Начало переписки'));
  const ids = sortedIds();
  for (let i = 0; i < ids.length; i++) {
    const m = msgs.get(ids[i]);
    const day = new Date(m.date * 1000).toDateString();
    if (day !== lastDay) {
      list.append(h('div', { class: 'day' }, h('span', {}, dayTitle(m.date))));
      lastDay = day;
    }
    if (unreadMark && m.id === unreadMark) list.append(h('div', { class: 'unread-divider' }, h('span', {}, 'Непрочитанные сообщения')));
    const album = albumOf(m);
    if (album) {
      const group = [m];
      while (i + 1 < ids.length && albumOf(msgs.get(ids[i + 1])) === album) group.push(msgs.get(ids[++i]));
      const el = renderMessage(group.at(-1), group);
      for (const g of group) nodes.set(g.id, el);
      list.append(el);
      continue;
    }
    const el = renderMessage(m);
    nodes.set(m.id, el);
    list.append(el);
  }
  markGroups();
  if (keepScroll) list.scrollTop = list.scrollHeight - fromBottom;
}

// Подряд идущие сообщения одного автора — без повторной аватарки и с «хвостом» только у последнего.
function markGroups() {
  let prev = null;
  for (const el of $('messages').children) {
    if (!el.classList.contains('msg')) { if (prev) prev.classList.remove('has-next'); prev = null; continue; }
    const same = prev && prev.dataset.sender === el.dataset.sender && prev.classList.contains('out') === el.classList.contains('out') && Math.abs(Number(el.dataset.date) - Number(prev.dataset.date)) < 600;
    el.classList.toggle('cont', !!same);
    if (prev) prev.classList.toggle('has-next', !!same);
    prev = el;
  }
  if (prev) prev.classList.remove('has-next');
}

function appendEl(el) {
  $('messages').append(el);
}

function addMessage(m, live) {
  if (msgs.has(m.id)) return replaceMessage(m);
  if (!atLatest) {
    // читаем историю выше — новое сообщение покажем, когда вернёмся вниз
    if (!m.is_outgoing) { missed++; updateFab(); return; }
    loadAround(m.id).then(() => { const l = $('messages'); l.scrollTop = l.scrollHeight; });
    return;
  }
  const list = $('messages');
  const was = list.scrollTop;
  const atBottom = list.scrollHeight - was - list.clientHeight < 150;
  const prev = msgs.get(sortedIds().at(-1));
  list.querySelector('.bot-start')?.remove();
  msgs.set(m.id, m);
  newest = Math.max(newest, m.id);
  const album = albumOf(m);
  if (album && albumMembers(album).length > 1) {
    rerenderAlbum(album);
  } else {
    if (!prev || new Date(prev.date * 1000).toDateString() !== new Date(m.date * 1000).toDateString()) {
      list.append(h('div', { class: 'day' }, h('span', {}, dayTitle(m.date))));
    }
    const el = album ? renderMessage(m, [m]) : renderMessage(m);
    nodes.set(m.id, el);
    list.append(el);
  }
  markGroups();
  if (atBottom || m.is_outgoing) {
    list.scrollTop = list.scrollHeight;
    const row = nodes.get(m.id);
    if (live && row?.classList.contains('msg')) {
      const c = m.content._, kind = row.querySelector('.bubble.bare') ? 'sticker' : ['messagePhoto', 'messageVideo', 'messageAnimation', 'messageVoiceNote', 'messageAudio', 'messageDocument'].includes(c) ? 'media' : 'text';
      appear(row, { out: row.classList.contains('out'), kind, list, shift: list.scrollTop - was });
    }
    trimTop();
  }
  else { missed++; updateFab(); }
  if (live && !m.is_outgoing && atBottom) readVisible();
}

// В активном чате сообщения копятся бесконечно — как Telegram Desktop, держим внизу не больше ~300,
// верхние убираем (при прокрутке вверх они снова догрузятся).
const KEEP = 300;
function trimTop() {
  if (msgs.size <= KEEP + 100) return;
  const ids = sortedIds();
  const cut = ids.slice(0, ids.length - KEEP);
  const last = cut.at(-1);
  // не разрываем альбом
  const album = albumOf(msgs.get(last));
  for (const id of cut) { if (album && albumOf(msgs.get(id)) === album) continue; msgs.delete(id); nodes.delete(id); }
  oldest = Math.min(...msgs.keys());
  reachedStart = false;
  renderAll(true);
}

function rerenderAlbum(albumId, oldNode = null) {
  const members = albumMembers(albumId);
  const olds = new Set([oldNode, ...members.map((x) => nodes.get(x.id))].filter((x) => x?.isConnected));
  if (!members.length) { olds.forEach((x) => x.remove()); return; }
  const el = renderMessage(members.at(-1), members);
  for (const x of members) nodes.set(x.id, el);
  const [first, ...rest] = [...olds];
  if (first) first.replaceWith(el); else appendEl(el);
  rest.forEach((x) => x.remove());
  markGroups();
}

function replaceMessage(m) {
  msgs.set(m.id, m);
  const old = nodes.get(m.id);
  if (!old) return;
  const album = albumOf(m);
  if (album) return rerenderAlbum(album, old);
  const el = renderMessage(m);
  nodes.set(m.id, el);
  carryOn(old, el);
  old.replaceWith(el);
  if (old.querySelector('.ticks')?.innerHTML !== el.querySelector('.ticks')?.innerHTML) popIn(el.querySelector('.ticks'));
  markGroups();
}

function removeMessage(id) {
  const m = msgs.get(id);
  msgs.delete(id);
  selected.delete(id);
  const el = nodes.get(id);
  nodes.delete(id);
  const album = albumOf(m);
  if (album && albumMembers(album).length) { rerenderAlbum(album, el); return; }
  el?.remove();
  markGroups();
}

function refreshTicks() {
  for (const [id, el] of nodes) {
    const t = el.querySelector('.ticks');
    if (!t || msgs.get(id)?.sending_state) continue;
    const old = t.innerHTML;
    setIcon(t, id <= chat.last_read_outbox_message_id ? 'checks' : 'check', 16);
    if (old !== t.innerHTML && el.offsetTop + el.offsetHeight > $('messages').scrollTop) popIn(t);
  }
}

function updateFab() {
  const list = $('messages');
  const fab = $('to-bottom');
  const far = list.scrollHeight - list.scrollTop - list.clientHeight > 300;
  fab.hidden = !(far || !atLatest);
  const n = missed || (!atLatest && chat?.unread_count ? chat.unread_count : 0);
  fab.querySelector('.tb-count').textContent = n ? (n > 999 ? '999+' : String(n)) : '';
  if (!fab.querySelector('svg')) fab.prepend(icon('down', 26));
}

async function toBottom() {
  const list = $('messages');
  if (!atLatest) {
    const chatId = chat.id;
    resetView();
    await loadOlder(true);
    if (chat?.id !== chatId) return;
  }
  list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
  missed = 0;
  updateFab();
  readVisible();
}

// Чтение — с учётом «невидимки» (PrizmaConfig.invisibleRead).
// Читаем только то, что реально видно на экране (как Telegram), и только когда окно активно.
function visibleIds() {
  const list = $('messages');
  const box = list.getBoundingClientRect();
  const out = [];
  for (const [id, el] of nodes) {
    if (id <= 0 || !el.isConnected) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom > box.top + 8 && r.top < box.bottom - 8) out.push(id);
  }
  return out;
}

function readVisible(force = false) {
  if (!chat || forumList || (!force && (!focused || document.hidden))) return;
  const ids = (force ? sortedIds().slice(-100) : visibleIds()).filter((id) => id > 0 && !msgs.get(id)?.libre_deleted);
  if (!ids.length) return;
  const source = topic ? { _: 'messageSourceForumTopicHistory' } : { _: 'messageSourceChatHistory' };
  td({ _: 'viewMessages', chat_id: chat.id, message_ids: ids, source, force_read: true, libre_force: force })
    .then((r) => { if (force && !r?.libre_skipped) toast('Отмечено прочитанным'); })
    .catch(() => {});
}

// ---------- закреплённое сообщение ----------

async function loadPinned() {
  if (!chat) return;
  const chatId = chat.id;
  const m = await td({ _: 'getChatPinnedMessage', chat_id: chatId }).catch(() => null);
  if (chat?.id !== chatId) return;
  const bar = $('pinned-bar');
  if (!m || pinnedHidden.has(chatId + ':' + m.id)) { bar.hidden = true; return; }
  clear(bar).append(
    h('div', { class: 'pin-line' }),
    h('div', { class: 'pin-mid', onclick: () => jumpTo(m.id) },
      h('b', {}, 'Закреплённое сообщение'),
      h('div', { class: 'pin-text' }, preview(m))),
    h('button', { class: 'icon-btn', title: 'Скрыть', onclick: () => { pinnedHidden.add(chatId + ':' + m.id); bar.hidden = true; } }, icon('close', 20)));
  bar.hidden = false;
}

// ---------- отрисовка сообщения ----------

const SERVICE = new Set(['messageChatAddMembers', 'messageChatJoinByLink', 'messageChatJoinByRequest', 'messageChatDeleteMember', 'messagePinMessage', 'messageChatChangeTitle', 'messageChatChangePhoto', 'messageBasicGroupChatCreate', 'messageSupergroupChatCreate', 'messageContactRegistered', 'messageChatDeletePhoto', 'messageChatSetMessageAutoDeleteTime', 'messageScreenshotTaken', 'messageChatUpgradeTo', 'messageChatUpgradeFrom', 'messageCustomServiceAction', 'messageGameScore', 'messageChatSetTheme', 'messageChatSetBackground', 'messageForumTopicCreated', 'messageForumTopicEdited', 'messageVideoChatStarted', 'messageVideoChatEnded', 'messageVideoChatScheduled', 'messageInviteVideoChatParticipants', 'messageGiftedPremium', 'messageChatBoost', 'messageGift', 'messageUpgradedGift']);

function renderMessage(m, album = null) {
  const c = m.content;
  if (c._ === 'messageGift' || c._ === 'messageUpgradedGift') return giftService(m);
  if (SERVICE.has(c._)) {
    const who = senderName(m.sender_id);
    const pinnedId = c._ === 'messagePinMessage' ? c.message_id : 0;
    return h('div', { class: 'service' + (pinnedId ? ' click' : ''), 'data-id': m.id, onclick: pinnedId ? () => jumpTo(pinnedId) : null }, h('span', {}, (who ? who + ' ' : '') + preview(m)));
  }
  const out = m.is_outgoing && !isChannel(chat);
  const group = chat.type._ !== 'chatTypePrivate' && !isChannel(chat) && !out;
  const sid = senderId(m.sender_id);
  const bubbleless = !album && (c._ === 'messageSticker' || c._ === 'messageVideoNote' || c._ === 'messageAnimatedEmoji' || c._ === 'messageDice' || (c._ === 'messageText' && bigEmoji(c.text) && !m.reply_to && !m.forward_info));
  const mediaOnly = (album ? !albumCaption(album) : ['messagePhoto', 'messageVideo', 'messageAnimation'].includes(c._) && !c.caption?.text) && !m.reply_to && !m.forward_info;
  const body = h('div', { class: 'bubble' + (bubbleless ? ' bare' : '') + (mediaOnly ? ' media-only' : (album || ['messagePhoto', 'messageVideo', 'messageAnimation'].includes(c._)) ? ' with-media' : '') + (album ? ' album-bubble' : '') + (m.libre_deleted ? ' deleted' : '') });

  if (group && !bubbleless) body.append(h('div', { class: 'sender', style: { color: colorFor(sid) } }, senderName(m.sender_id), m.sender_id._ === 'messageSenderUser' ? badges(state.users.get(sid), null) : null));
  if (m.forward_info) body.append(h('div', { class: 'fwd' + (forwardTarget(m.forward_info) ? ' link' : ''), title: forwardTarget(m.forward_info) ? 'Открыть' : null, onclick: (e) => { if (forwardTarget(m.forward_info)) { e.stopPropagation(); openForwardOrigin(m.forward_info); } } }, icon('forward', 14), ' Переслано от ', h('b', {}, forwardName(m.forward_info))));
  if (m.reply_to?._ === 'messageReplyToMessage') body.append(replyBlock(m));
  if (album) {
    body.append(albumGrid(album));
    const cap = albumCaption(album);
    if (cap) body.append(h('div', { class: 'text' }, formatted(cap)));
  } else body.append(content(m));

  const meta = h('div', { class: 'meta' },
    m.libre_deleted ? h('span', { class: 'del-mark', title: 'Собеседник удалил это сообщение. Libre сохранил копию.' }, icon('delete', 13), ' удалено') : null,
    m.edit_date ? h('a', { href: '#', class: 'edited', title: 'История правок', onclick: (e) => { e.preventDefault(); e.stopPropagation(); showHistory(m); } }, 'изм.') : null,
    m.is_pinned ? h('span', { class: 'meta-pin', title: 'Закреплено' }, icon('pin', 12)) : null,
    m.interaction_info?.view_count ? h('span', { class: 'views' }, icon('eye', 13), compact(m.interaction_info.view_count)) : null,
    time(m.date) + (state.settings.timeSeconds ? ':' + String(new Date(m.date * 1000).getSeconds()).padStart(2, '0') : ''),
    out ? h('span', { class: 'ticks' }, m.sending_state ? (m.sending_state._ === 'messageSendingStateFailed' ? '⚠' : icon('history', 14)) : icon(m.id <= chat.last_read_outbox_message_id ? 'checks' : 'check', 16)) : null);
  // время стоит в одной строке с реакциями, как в Telegram; у стикеров и фото оно остаётся на картинке
  const reactions = m.interaction_info?.reactions?.reactions;
  const rr = reactions?.length ? reactionsRow(m, reactions) : null;
  if (rr && !bubbleless && !mediaOnly) { rr.append(meta); body.append(rr); }
  else { body.append(meta); if (rr) body.append(rr); }
  const tr = translations.get(trKey(m));
  if (tr) body.insertBefore(translationBlock(m, tr), meta.parentNode === body ? meta : rr);
  else if (autoTranslate.has(chat.id) && !m.is_outgoing) queueTranslate(m);
  // комментарии к постам канала
  const withThread = isChannel(chat) ? (album || [m]).find((x) => x.interaction_info?.reply_info)
    : !topic && chat.type._ === 'chatTypeSupergroup' ? (album || [m]).find((x) => x.interaction_info?.reply_info?.reply_count > 0) : null;
  if (withThread) body.append(commentsBar(withThread, !isChannel(chat)));
  const kb = m.reply_markup?._ === 'replyMarkupInlineKeyboard' ? inlineKeyboard(m) : null;
  if (!mediaOnly && !album) { const mb = body.querySelector(':scope > div > .media:first-child'); if (mb) syncMediaWidth(mb, body); }
  const row = h('div', { class: 'msg' + (out ? ' out' : ' in') + (group ? ' grp' : ''), 'data-id': m.id, 'data-sender': String(sid), 'data-date': String(m.date) },
    group ? h('div', { class: 'msg-av', onclick: (e) => { e.stopPropagation(); if (m.sender_id._ === 'messageSenderUser') emit('user-info', sid); } }, avatarFor(m.sender_id)) : null,
    h('div', { class: 'msg-col' }, body, kb));
  if (album) row.dataset.ids = album.map((x) => x.id).join(',');
  if ((album || [m]).some((x) => selected.has(x.id))) row.classList.add('selected');
  row.addEventListener('dblclick', (e) => { if (!m.libre_deleted && canSend() && !e.target.closest('a,button,.media,.doc')) setReply(m); });
  return row;
}

function albumCaption(album) {
  return album.map((x) => x.content.caption).find((cap) => cap?.text) || null;
}

function compact(n) {
  return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace('.0', '') + 'K' : String(n);
}

function avatarFor(sender) {
  if (sender._ === 'messageSenderUser') {
    const u = state.users.get(sender.user_id);
    return avatar(u || { id: sender.user_id, first_name: '?' }, 34);
  }
  return avatar(state.chats.get(sender.chat_id) || { id: sender.chat_id, title: '?' }, 34);
}

// щелчок по «Переслано от»: канал/чат — открываем на исходном посте, человека — его профиль
function forwardTarget(fi) {
  const o = fi?.origin;
  return o?._ === 'messageOriginChannel' || o?._ === 'messageOriginChat' || (o?._ === 'messageOriginUser' && o.sender_user_id);
}
async function openForwardOrigin(fi) {
  const o = fi.origin;
  if (o._ === 'messageOriginUser') { emit('user-info', o.sender_user_id); return; }
  const chatId = o._ === 'messageOriginChannel' ? o.chat_id : o.sender_chat_id;
  if (!state.chats.has(chatId)) {
    const c = await td({ _: 'getChat', chat_id: chatId }).catch(() => null);
    if (!c) { toast('Канал недоступен — возможно, он закрытый', 'bad'); return; }
    state.chats.set(c.id, c);
  }
  const msgId = o._ === 'messageOriginChannel' ? o.message_id : (fi.source?.chat_id === chatId ? fi.source.message_id : 0);
  if (msgId) emit('jump-to-message', { chat_id: chatId, id: msgId });
  else { emit('view', 'chats'); emit('open-chat', chatId); }
}

function forwardName(fi) {
  const o = fi.origin;
  switch (o?._) {
    case 'messageOriginUser': return userName(state.users.get(o.sender_user_id)) || 'пользователя';
    case 'messageOriginHiddenUser': return o.sender_name;
    case 'messageOriginChat': return state.chats.get(o.sender_chat_id)?.title || 'чата';
    case 'messageOriginChannel': return state.chats.get(o.chat_id)?.title || 'канала';
    default: return 'неизвестного';
  }
}

function replyBlock(m) {
  const id = m.reply_to.message_id;
  const box = h('div', { class: 'reply', onclick: (e) => { e.stopPropagation(); if (m.reply_to.chat_id === m.chat_id || !m.reply_to.chat_id) jumpTo(id); } }, h('b', {}, '…'), h('div', {}, ''));
  const fill = (r) => {
    box.firstChild.textContent = r ? senderName(r.sender_id) : 'Сообщение';
    box.lastChild.textContent = r ? preview(r) : 'удалено';
    if (r) box.style.setProperty('--reply-color', colorFor(senderId(r.sender_id)));
  };
  const local = msgs.get(id);
  if (local) fill(local);
  else td({ _: 'getRepliedMessage', chat_id: m.chat_id, message_id: m.id }).then(fill).catch(() => fill(null));
  return box;
}

function flashEl(el) {
  if (!el) return;
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 1600);
}

function jumpTo(id) {
  const el = nodes.get(id);
  if (el) {
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    flashEl(el);
    return;
  }
  loadAround(id, { flash: true });
}

function caption(c) {
  return c.caption?.text ? h('div', { class: 'text' }, formatted(c.caption)) : null;
}

// Сообщение только из 1–3 эмодзи показывается крупно, без пузыря — как в Telegram.
const segmenter = new Intl.Segmenter('ru', { granularity: 'grapheme' });
export function bigEmoji(ft) {
  const t = ft?.text?.trim();
  if (!t || t.length > 48) return 0;
  if ((ft.entities || []).some((e) => e.type._ !== 'textEntityTypeCustomEmoji')) return 0;
  const seg = [...segmenter.segment(t)].map((x) => x.segment).filter((x) => x.trim());
  if (!seg.length || seg.length > 3) return 0;
  const isEmoji = (g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u.test(g) && !/[\p{L}]/u.test(g);
  return seg.every(isEmoji) ? seg.length : 0;
}

function content(m) {
  const c = m.content;
  switch (c._) {
    case 'messageText': {
      const big = bigEmoji(c.text);
      if (big && !m.reply_to && !m.forward_info) {
        // 2–3 эмодзи без текста — каждый анимированный, как в Telegram (одиночный приходит как messageAnimatedEmoji)
        const plain = !(c.text.entities || []).length;
        if (plain && state.settings.animatedEmoji !== false) return h('div', { class: 'big-emoji anim n' + big }, [...segmenter.segment(c.text.text.trim())].map((x) => x.segment).filter((x) => x.trim()).map((e) => animatedEmojiView(e, { cls: 'anim-emoji big' })));
        return h('div', { class: 'big-emoji n' + big }, formatted(c.text, 'big'));
      }
      const box = h('div', { class: 'text' }, formatted(c.text));
      if (c.link_preview) box.append(linkPreview(c.link_preview));
      const card = cardIdOf(c.text.text);
      if (card) box.append(giftCardFor(card, m));
      return box;
    }
    case 'messageAnimatedEmoji': return c.animated_emoji?.sticker ? sticker(c.animated_emoji.sticker, 'sticker emoji-sticker') : h('div', { class: 'big-emoji n1' }, c.emoji);
    case 'messagePhoto': return h('div', {}, photo(c.photo, m), caption(c));
    case 'messageVideo': return h('div', {}, video(c.video, c.video.thumbnail, c.video.minithumbnail, false, false, m), caption(c));
    case 'messageAnimation': return h('div', {}, video(c.animation, c.animation.thumbnail, c.animation.minithumbnail, true, false, m), caption(c));
    case 'messageVideoNote': return video(c.video_note, c.video_note.thumbnail, c.video_note.minithumbnail, false, true, m);
    case 'messageSticker': return sticker(c.sticker);
    case 'messageAudio': return h('div', {}, audioCard(m), caption(c));
    case 'messageVoiceNote': return h('div', {}, voiceView(m), caption(c));
    case 'messageDocument': return h('div', {}, documentCard(c.document), caption(c));
    case 'messagePoll': return poll(c.poll, m);
    case 'messageContact': return h('div', { class: 'contact' }, avatar({ id: c.contact.user_id || 1, first_name: c.contact.first_name, last_name: c.contact.last_name }, 44),
      h('div', {}, h('b', {}, [c.contact.first_name, c.contact.last_name].filter(Boolean).join(' ')), h('div', { class: 'muted' }, state.settings.streamer ? 'номер скрыт' : c.contact.phone_number)));
    case 'messageLocation':
    case 'messageLiveLocation':
    case 'messageVenue': {
      const loc = c.location || c.venue.location;
      const url = `https://www.openstreetmap.org/?mlat=${loc.latitude}&mlon=${loc.longitude}#map=16/${loc.latitude}/${loc.longitude}`;
      return h('div', { class: 'location', onclick: () => window.libre.openLink(url) }, h('div', { class: 'loc-pin' }, '📍'),
        h('div', {}, h('b', {}, c.venue ? c.venue.title : 'Геопозиция'), h('div', { class: 'muted small' }, c.venue?.address || `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`)));
    }
    case 'messageCall': return h('div', { class: 'call' }, h('span', { class: 'call-ic' }, '📞'), h('div', {}, h('b', {}, (m.is_outgoing ? 'Исходящий ' : 'Входящий ') + (c.is_video ? 'видеозвонок' : 'звонок')), h('div', { class: 'muted small' }, c.duration ? duration(c.duration) : 'пропущен')));
    case 'messageDice': return h('div', { class: 'dice' }, h('div', { class: 'big-emoji n1' }, c.emoji), h('div', { class: 'dice-val' }, c.value ? 'выпало: ' + c.value : '…'));
    case 'messageStory': return h('button', { class: 'btn small story-msg', onclick: (e) => { e.stopPropagation(); import('./stories.js').then((s) => s.openStoryOf(c.story_poster_chat_id, c.story_id)); } }, '📖 Открыть историю');
    case 'messageRichMessage': return richMessage(m);
    case 'messagePaidMedia': {
      const first = c.media[0];
      const mini = first?.minithumbnail || first?.photo?.minithumbnail || first?.video?.minithumbnail || first?.cover?.minithumbnail;
      const open = first && first._ !== 'paidMediaPreview';
      let body;
      if (open && first._ === 'paidMediaPhoto') body = photo(first.photo, m);
      else if (open && first._ === 'paidMediaVideo') body = video(first.video, first.video.thumbnail, first.video.minithumbnail, false, false, m);
      else body = h('div', { class: 'paid-media', style: mini ? { backgroundImage: `url(${minithumb(mini)})` } : {} }, h('span', {}, `⭐ ${c.star_count} — платный пост`), h('small', {}, 'Открыть можно в официальном Telegram'));
      return h('div', {}, body, caption(c));
    }
    case 'messageChecklist': return h('div', { class: 'checklist' }, h('b', {}, formatted(c.list.title)), c.list.tasks.map((t) => h('div', { class: 'cl-task' + (t.completed_by ? ' done' : '') }, t.completed_by ? '☑ ' : '☐ ', formatted(t.text))));
    case 'messageGiveaway': return h('div', { class: 'giveaway' }, h('b', {}, '🎉 Розыгрыш'), h('div', {}, `Победителей: ${c.winner_count}`), h('div', { class: 'muted small' }, 'Итоги ' + new Date(c.parameters.winners_selection_date * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })));
    case 'messageGiveawayWinners': return h('div', { class: 'giveaway' }, h('b', {}, '🏆 Итоги розыгрыша'), h('div', {}, `Победителей: ${c.winner_count}`), c.prize_description ? h('div', { class: 'muted small' }, c.prize_description) : null);
    case 'messageGiftedStars': return h('div', { class: 'giveaway' }, h('b', {}, `⭐ ${c.star_count} звёзд в подарок`));
    case 'messageGiftedPremium': return h('div', { class: 'giveaway' }, h('b', {}, `💎 Telegram Premium в подарок`), h('div', { class: 'muted small' }, c.month_count ? `на ${c.month_count} мес.` : `на ${c.day_count} дн.`));
    case 'messageInvoice': return h('div', { class: 'giveaway' }, h('b', {}, c.product_info?.title || 'Счёт'), h('div', { class: 'muted small' }, c.product_info?.description ? formatted(c.product_info.description) : ''), h('div', {}, (c.total_amount / 100).toFixed(2) + ' ' + c.currency));
    case 'messageGame': return h('div', { class: 'giveaway' }, h('b', {}, '🎮 ' + (c.game?.title || 'Игра')), h('div', { class: 'muted small' }, 'Игры открываются в официальном Telegram'));
    case 'messageExpiredPhoto': case 'messageExpiredVideo': case 'messageExpiredVideoNote': case 'messageExpiredVoiceNote': return h('div', { class: 'muted' }, 'Исчезающее сообщение больше недоступно');
    case 'messageUnsupported': return h('div', { class: 'muted' }, 'Это сообщение не поддерживается в Libre для ПК');
    default: return h('div', { class: 'muted' }, preview(m));
  }
}

function linkPreview(lp) {
  const box = h('div', { class: 'link-preview', onclick: (e) => { e.stopPropagation(); openAnyLink(lp.url); } },
    lp.site_name ? h('div', { class: 'lp-site' }, lp.site_name) : null,
    lp.title ? h('div', { class: 'lp-title' }, lp.title) : null,
    lp.description?.text ? h('div', { class: 'lp-desc' }, lp.description.text.slice(0, 300)) : null);
  const ph = lp.type?.photo;
  if (ph?.sizes?.length) {
    const s = ph.sizes.filter((x) => x.photo && x.width <= 800).at(-1) || ph.sizes.at(-1);
    if (s?.photo) {
      const img = h('img', { class: 'lp-img', draggable: 'false' });
      download(s.photo, 2).then((p) => { if (p) img.src = fileUrl(p); else img.remove(); });
      box.append(img);
    }
  }
  return box;
}

function mediaBox(w, ht, mini, round = false) {
  const max = round ? 240 : 380;
  const k = Math.min(1, max / Math.max(w || max, 1), (round ? 240 : 440) / Math.max(ht || max, 1));
  // очень узкие и низкие картинки не обрезаем: показываем целиком на размытой подложке (.fit)
  const bw = Math.max(round ? 0 : 140, Math.round((w || max) * k)), bh = Math.max(round ? 0 : 60, Math.round((ht || max * 0.6) * k));
  const box = h('div', { class: 'media' + (round ? ' round' : '') + (!round && w && ht && Math.abs(bw / bh - w / ht) > 0.05 * (w / ht) ? ' fit' : ''), style: { width: bw + 'px', height: bh + 'px' } });
  const src = minithumb(mini);
  if (src) box.style.backgroundImage = `url(${src})`;
  return box;
}

// пузырь с подписью не шире самой картинки: длинная подпись переносится, а справа не остаётся пустоты
function syncMediaWidth(box, bubble = box.closest('.bubble.with-media:not(.album-bubble)')) {
  if (!bubble?.classList.contains('with-media') || !box.style.width) return;
  const w = parseFloat(box.style.width), hh = parseFloat(box.style.height), bw = Math.max(w, 230);
  bubble.style.setProperty('--mw', bw + 'px');
  bubble.style.setProperty('--mh', Math.min(440, Math.round(hh * bw / w)) + 'px');
  if (hh * bw / w > 440) box.classList.add('fit');
}

const photoSizes = (p) => (p?.sizes || []).filter((s) => s.photo);

function photo(p, m) {
  const sizes = photoSizes(p);
  const best = sizes.filter((s) => s.width <= 1280).at(-1) || sizes.at(-1);
  if (!best) return h('div', { class: 'muted' }, 'Фото');
  const box = mediaBox(best.width, best.height, p.minithumbnail);
  box.dataset.mid = m.id;
  download(best.photo, 4).then((path) => {
    if (!path) return;
    const img = h('img', { src: fileUrl(path), draggable: 'false' });
    // пока фото отправляется, Telegram не знает его размеров — берём их у самой картинки
    if (!best.width || !best.height) img.addEventListener('load', () => { const real = mediaBox(img.naturalWidth, img.naturalHeight, null); if (box.style.width) { box.style.width = real.style.width; box.style.height = real.style.height; box.classList.toggle('fit', real.classList.contains('fit')); syncMediaWidth(box); } }, { once: true });
    box.append(img);
  });
  return box;
}

function video(v, thumb, mini, isGif = false, round = false, m = null) {
  const box = mediaBox(v.width || v.length || 240, v.height || v.length || 240, mini, round);
  if (m) box.dataset.mid = m.id;
  if (thumb?.file && thumb.format?._ !== 'thumbnailFormatMpeg4') download(thumb.file, 2).then((p) => { if (p) box.style.backgroundImage = `url("${fileUrl(p)}")`; });
  const file = v.video || v.animation;
  if (isGif || round) {
    // GIF и кружки играют прямо в ленте без звука; щелчок по кружку включает звук
    if (isGif) box.append(h('span', { class: 'gif-badge' }, 'GIF'));
    if ((file?.size || 0) > 15e6) return box;
    download(file, 6).then((p) => {
      if (!p) return;
      const el = loopVideo(fileUrl(p));
      box.querySelector('video')?.remove();
      box.prepend(el);
      if (round) {
        box.append(h('span', { class: 'round-time' }, duration(v.duration)));
        box.onclick = (e) => {
          e.stopPropagation();
          if (el.muted) { el.muted = false; el.loop = false; el.currentTime = 0; el.play(); box.classList.add('sound'); if (player.playing) player.toggle(); }
          else { el.muted = true; el.loop = true; box.classList.remove('sound'); }
        };
        el.addEventListener('ended', () => { el.muted = true; el.loop = true; el.play(); box.classList.remove('sound'); });
      }
    });
  } else {
    box.append(h('div', { class: 'play-badge' }, h('span', { class: 'play-circle' }, icon('play', 30))),
      h('span', { class: 'media-dur' }, [v.duration ? duration(v.duration) : null, file?.size ? size(file.size) : null].filter(Boolean).join(' · ')));
  }
  return box;
}

function albumGrid(album) {
  const grid = h('div', { class: 'album n' + Math.min(album.length, 10) });
  for (const x of album) {
    const c = x.content;
    let cell;
    if (c._ === 'messagePhoto') cell = photo(c.photo, x);
    else if (c._ === 'messageVideo') cell = video(c.video, c.video.thumbnail, c.video.minithumbnail, false, false, x);
    else if (c._ === 'messageDocument') cell = h('div', { class: 'album-doc' }, documentCard(c.document));
    else if (c._ === 'messageAudio') cell = h('div', { class: 'album-doc' }, audioCard(x));
    else cell = h('div', { class: 'muted' }, preview(x));
    cell.style.width = '';
    cell.style.height = '';
    cell.dataset.mid = x.id;
    if (selected.has(x.id)) cell.classList.add('cell-selected');
    grid.append(cell);
  }
  return grid;
}

function sticker(s, cls = 'sticker') {
  return stickerView(s, { cls });
}

function audioCard(m) {
  const t = trackFromMessage(m);
  const isCur = () => player.current?.chatId === m.chat_id && player.current?.msgId === m.id;
  const btn = h('button', { class: 'round-btn' }, icon(isCur() && player.playing ? 'pause' : 'play'));
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isCur()) return player.toggle();
    const queue = sortedIds().map((id) => trackFromMessage(msgs.get(id))).filter(Boolean);
    const idx = queue.findIndex((x) => x.msgId === m.id);
    player.play(queue, Math.max(0, idx));
  });
  const sync = () => { if (btn.isConnected) setIcon(btn, isCur() && player.playing ? 'pause' : 'play'); };
  player.addEventListener('state', sync);
  player.addEventListener('track', sync);
  return h('div', { class: 'audio' }, btn,
    h('div', { class: 'audio-info' },
      h('div', { class: 'a-title' }, t.title),
      h('div', { class: 'muted' }, [t.performer, duration(t.duration), size(t.file.size)].filter(Boolean).join(' · '))),
    h('button', { class: 'icon-btn', title: 'В плейлист', onclick: (e) => { e.stopPropagation(); addToPlaylist(t); } }, icon('add', 20)));
}

const isPdf = (d) => /\.pdf$/i.test(d.file_name || '') || d.mime_type === 'application/pdf';

function documentCard(d) {
  const plug = /\.(libre|plugin)\.js$|\.libretheme$/i.test(d.file_name || '') && d.document.size <= 512 * 1024;
  const label = () => size(d.document.size) + (d.document.local?.is_downloading_completed && !plug ? ' · открыть' : plug ? ' · установить в Libre' : '');
  const status = h('div', { class: 'muted' }, label());
  const ext = (d.file_name?.includes('.') ? d.file_name.split('.').pop() : 'file').slice(0, 4).toUpperCase();
  const thumb = h('div', { class: 'doc-ic' + (isPdf(d) ? ' pdf' : '') }, ext);
  if (d.thumbnail?.file && !/Mpeg4|Tgs|Webm/.test(d.thumbnail.format?._ || '')) {
    download(d.thumbnail.file, 2).then((p) => { if (p) { thumb.style.backgroundImage = `url("${fileUrl(p)}")`; thumb.classList.add('has-thumb'); thumb.textContent = ''; } });
  }
  const card = h('div', { class: 'doc', title: plug ? 'Установить в Libre' : isPdf(d) ? 'Открыть PDF' : 'Открыть файл' }, thumb, h('div', { class: 'doc-info' }, h('div', { class: 'a-title' }, d.file_name || 'Файл'), status));
  card.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (document.body.classList.contains('selecting')) return;
    status.textContent = 'Загрузка…';
    const p = await download(d.document, 24);
    if (!p) { status.textContent = 'Не удалось загрузить'; return; }
    status.textContent = size(d.document.size) + (plug ? ' · установить в Libre' : ' · открыть');
    if (plug) { try { await installFile(await window.libre.plugins.read(p)); } catch (er) { toast(er.message, 'bad'); } return; }
    if (isPdf(d)) window.libre.openPdf(p, d.file_name).catch((er) => toast(er.message, 'bad'));
    else window.libre.openFile(p).catch(() => window.libre.showFile(p));
  });
  return card;
}

export function poll(p, m) {
  const total = p.total_voter_count || 0;
  const voted = p.options.some((o) => o.is_chosen) || p.is_closed;
  const quiz = p.type?._ === 'pollTypeQuiz';
  const multi = p.type?._ === 'pollTypeRegular' && p.type.allow_multiple_answers;
  const chosen = new Set();
  const submit = h('button', { class: 'btn small', hidden: true, onclick: (e) => { e.stopPropagation(); vote([...chosen]); } }, 'Голосовать');
  const vote = (ids) => td({ _: 'setPollAnswer', chat_id: m.chat_id, message_id: m.id, option_ids: ids }).catch((er) => toast(er.message, 'bad'));
  return h('div', { class: 'poll' + (voted ? ' voted' : '') },
    h('b', {}, formattedOr(p.question)),
    h('div', { class: 'muted small' }, p.is_closed ? 'Опрос завершён' : (p.is_anonymous ? 'Анонимный ' : 'Публичный ') + (quiz ? 'тест' : 'опрос'), ' · ', String(total), ' ', plural(total, 'голос', 'голоса', 'голосов')),
    p.options.map((o, i) => {
      const opt = h('div', { class: 'poll-opt' + (o.is_chosen ? ' on' : ''), onclick: voted ? null : (e) => {
        e.stopPropagation();
        if (!multi) return vote([i]);
        if (chosen.has(i)) chosen.delete(i); else chosen.add(i);
        opt.classList.toggle('picked', chosen.has(i));
        submit.hidden = !chosen.size;
      } },
      voted ? h('div', { class: 'poll-bar', style: { width: (o.vote_percentage || 0) + '%' } }) : h('span', { class: 'poll-radio' + (multi ? ' sq' : '') }),
      h('span', { class: 'poll-text' }, formattedOr(o.text)), voted ? h('span', { class: 'poll-pct' }, (o.vote_percentage || 0) + '%') : null);
      return opt;
    }),
    multi && !voted ? submit : null);
}

function formattedOr(t) {
  return t && typeof t === 'object' ? formatted(t) : String(t ?? '');
}

export function plural(n, one, few, many) {
  const a = n % 10;
  const b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}

function reactionsRow(m, reactions) {
  return h('div', { class: 'reactions' }, reactions.map((r) => {
    const t = r.type;
    const face = t._ === 'reactionTypeCustomEmoji' ? customEmoji(t.custom_emoji_id, 18) : (t._ === 'reactionTypeEmoji' && t.emoji ? reactionIcon(t.emoji, 18) : h('span', { class: 'r-emoji' }, t._ === 'reactionTypePaid' ? '⭐' : t.emoji || '★'));
    return h('button', { class: 'reaction' + (r.is_chosen ? ' on' : ''), title: r.is_chosen ? 'Убрать реакцию' : 'Поставить реакцию', onclick: (e) => { e.stopPropagation(); if (t._ !== 'reactionTypePaid') toggleReaction(m, t, r.is_chosen); } }, face, h('span', {}, compact(r.total_count)));
  }));
}

function toggleReaction(m, type, chosen) {
  const req = chosen
    ? { _: 'removeMessageReaction', chat_id: m.chat_id, message_id: m.id, reaction_type: type }
    : { _: 'addMessageReaction', chat_id: m.chat_id, message_id: m.id, reaction_type: type, is_big: false, update_recent_reactions: true };
  td(req).catch((e) => toast(/PREMIUM/i.test(e.message) ? 'Эта реакция доступна только с Telegram Premium' : /REACTION_INVALID|not available/i.test(e.message) ? 'В этом чате такая реакция недоступна' : e.message, 'bad'));
}

// Кнопки ботов под сообщением.
function inlineKeyboard(m) {
  return h('div', { class: 'inline-kb' }, m.reply_markup.rows.map((rowBtns) => h('div', { class: 'kb-row' }, rowBtns.map((b) =>
    h('button', { class: 'kb-btn', onclick: (e) => { e.stopPropagation(); pressButton(m, b); } }, b.text,
      /Url|WebApp/.test(b.type._) ? h('span', { class: 'kb-ext' }, '↗') : null)))));
}

async function pressButton(m, b) {
  const t = b.type;
  try {
    switch (t._) {
      case 'inlineKeyboardButtonTypeUrl':
      case 'inlineKeyboardButtonTypeLoginUrl':
      case 'inlineKeyboardButtonTypeWebApp':
        // ссылки Telegram открываем сразу внутри Libre, внешние — после подтверждения
        if (isTgLink(t.url)) openTgLink(t.url);
        else if (await modal({ title: 'Открыть ссылку?', text: t.url, ok: 'Открыть' })) window.libre.openLink(t.url);
        break;
      case 'inlineKeyboardButtonTypeCallback': {
        const a = await td({ _: 'getCallbackQueryAnswer', chat_id: m.chat_id, message_id: m.id, payload: { _: 'callbackQueryPayloadData', data: t.data } });
        if (a.text) { if (a.show_alert) await modal({ title: 'Сообщение бота', text: a.text, ok: 'OK', cancel: null }); else toast(a.text); }
        if (a.url) { if (isTgLink(a.url)) openTgLink(a.url); else if (await modal({ title: 'Открыть ссылку?', text: a.url, ok: 'Открыть' })) window.libre.openLink(a.url); }
        break;
      }
      case 'inlineKeyboardButtonTypeCopyText':
        await navigator.clipboard.writeText(t.text);
        toast('Скопировано');
        break;
      case 'inlineKeyboardButtonTypeUser': {
        const c = await td({ _: 'createPrivateChat', user_id: t.user_id, force: false });
        emit('open-chat', c.id);
        break;
      }
      default:
        toast('Эта кнопка пока работает только на телефоне');
    }
  } catch (e) {
    toast(e.message, 'bad');
  }
}

// ---------- просмотр фото и видео ----------

function mediaItems() {
  return sortedIds().map((id) => msgs.get(id)).filter((m) => ['messagePhoto', 'messageVideo', 'messageAnimation'].includes(m.content._));
}

function openViewer(msgId) {
  const items = mediaItems();
  let idx = items.findIndex((m) => m.id === msgId);
  if (idx < 0) return;
  let scale = 1;
  let tx = 0;
  let ty = 0;
  const stage = h('div', { class: 'viewer-stage' });
  const info = h('div', { class: 'viewer-info' });
  const counter = h('div', { class: 'viewer-count' });
  const capBox = h('div', { class: 'viewer-caption' });
  const prev = h('button', { class: 'viewer-nav left', title: 'Назад (←)', onclick: (e) => { e.stopPropagation(); go(-1); } }, icon('chevL', 36));
  const next = h('button', { class: 'viewer-nav right', title: 'Дальше (→)', onclick: (e) => { e.stopPropagation(); go(1); } }, icon('chevR', 36));
  const tools = h('div', { class: 'viewer-tools' },
    h('button', { class: 'icon-btn', title: 'Сохранить как…', onclick: (e) => { e.stopPropagation(); saveMedia(items[idx]); } }, icon('download')),
    h('button', { class: 'icon-btn', title: 'Переслать', onclick: (e) => { e.stopPropagation(); forwardPicker([items[idx].id]); } }, icon('forward')),
    h('button', { class: 'icon-btn', title: 'Показать в чате', onclick: (e) => { e.stopPropagation(); const id = items[idx].id; close(); jumpTo(id); } }, icon('chat')),
    h('button', { class: 'icon-btn', title: 'Закрыть (Esc)', onclick: (e) => { e.stopPropagation(); close(); } }, icon('close')));
  const back = h('div', { class: 'viewer', tabindex: '-1' }, h('div', { class: 'viewer-top' }, info, counter, tools), stage, prev, next, capBox);
  const apply = () => { const el = stage.querySelector('.viewer-media'); if (el) el.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`; stage.classList.toggle('zoomed', scale > 1); };
  const close = () => { back.querySelectorAll('video').forEach((v) => v.pause()); back.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => {
    if (document.querySelector('.modal-back')) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  };
  function go(d) {
    const n = idx + d;
    if (n < 0 || n >= items.length) return;
    idx = n;
    show();
  }
  async function show() {
    const m = items[idx];
    scale = 1; tx = 0; ty = 0;
    stage.querySelectorAll('video').forEach((v) => v.pause());
    clear(info).append(h('b', {}, senderName(m.sender_id) || chat.title), h('div', { class: 'small' }, new Date(m.date * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })));
    counter.textContent = items.length > 1 ? `${idx + 1} из ${items.length}` : '';
    prev.hidden = idx === 0;
    next.hidden = idx === items.length - 1;
    const cap = m.content.caption;
    clear(capBox).append(cap?.text ? formatted(cap) : '');
    capBox.hidden = !cap?.text;
    const c = m.content;
    clear(stage).append(h('div', { class: 'viewer-loading' }));
    let el;
    if (c._ === 'messagePhoto') {
      const sizes = photoSizes(c.photo);
      const mid = sizes.filter((s) => s.width <= 1280).at(-1);
      const quick = mid?.photo?.local?.is_downloading_completed ? mid : null;
      const preview2 = quick ? fileUrl(quick.photo.local.path) : minithumb(c.photo.minithumbnail);
      if (preview2) clear(stage).append(h('img', { src: preview2, class: 'viewer-media' + (quick ? '' : ' viewer-blur'), draggable: 'false' }));
      const p = await download(sizes.at(-1).photo, 32);
      if (items[idx] !== m || !back.isConnected || !p) return;
      el = h('img', { src: fileUrl(p), class: 'viewer-media', draggable: 'false' });
    } else {
      const v = c.video || c.animation;
      const p = await download(v.video || v.animation, 32);
      if (items[idx] !== m || !back.isConnected || !p) return;
      const gif = c._ === 'messageAnimation';
      el = h('video', { src: fileUrl(p), class: 'viewer-media', autoplay: true, controls: !gif, loop: gif, muted: gif, playsinline: true });
      if (player.playing && !gif) player.toggle();
    }
    clear(stage).append(el);
    apply();
  }
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    scale = Math.min(6, Math.max(1, scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    if (scale === 1) { tx = 0; ty = 0; }
    apply();
  }, { passive: false });
  let drag = null;
  stage.addEventListener('mousedown', (e) => { if (scale > 1) { drag = { x: e.clientX - tx, y: e.clientY - ty }; e.preventDefault(); } });
  back.addEventListener('mousemove', (e) => { if (drag) { tx = e.clientX - drag.x; ty = e.clientY - drag.y; apply(); } });
  back.addEventListener('mouseup', () => { drag = null; });
  stage.addEventListener('dblclick', (e) => { if (e.target.tagName === 'VIDEO') return; scale = scale > 1 ? 1 : 2.5; tx = 0; ty = 0; apply(); });
  back.addEventListener('click', (e) => { if (e.target === back || e.target === stage) close(); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(back);
  back.focus();
  show();
}

async function saveMedia(m) {
  const c = m.content;
  let file;
  let name;
  if (c._ === 'messagePhoto') { file = photoSizes(c.photo).at(-1)?.photo; name = `photo_${m.id}.jpg`; }
  else if (c._ === 'messageVideo') { file = c.video.video; name = c.video.file_name || `video_${m.id}.mp4`; }
  else if (c._ === 'messageAnimation') { file = c.animation.animation; name = c.animation.file_name || `gif_${m.id}.mp4`; }
  else if (c._ === 'messageDocument') { file = c.document.document; name = c.document.file_name || `file_${m.id}`; }
  else if (c._ === 'messageAudio') { file = c.audio.audio; name = c.audio.file_name || `audio_${m.id}.mp3`; }
  else if (c._ === 'messageVoiceNote') { file = c.voice_note.voice; name = `voice_${m.id}.ogg`; }
  else if (c._ === 'messageVideoNote') { file = c.video_note.video; name = `round_${m.id}.mp4`; }
  else if (c._ === 'messageSticker') { file = c.sticker.sticker; name = `sticker_${m.id}.${c.sticker.format?._ === 'stickerFormatWebm' ? 'webm' : c.sticker.format?._ === 'stickerFormatTgs' ? 'tgs' : 'webp'}`; }
  if (!file) return;
  if (!file.local?.is_downloading_completed) toast('Загрузка…');
  const p = await download(file, 32);
  if (!p) return toast('Не удалось загрузить', 'bad');
  const saved = await window.libre.saveAs(p, name).catch((e) => { toast(e.message, 'bad'); return null; });
  if (saved) toast('Сохранено');
}

// ---------- щелчки и выделение ----------

function onListClick(e) {
  const row = e.target.closest('.msg[data-id]');
  const media = e.target.closest('[data-mid]');
  if (document.body.classList.contains('selecting') || ((e.ctrlKey || e.metaKey) && row)) {
    if (!row || e.target.closest('a, .reaction, .kb-btn')) return;
    e.preventDefault();
    e.stopPropagation();
    const id = Number(row.dataset.id);
    const ids = media && row.dataset.ids ? [Number(media.dataset.mid)] : (row.dataset.ids ? row.dataset.ids.split(',').map(Number) : [id]);
    toggleSelect(ids);
    return;
  }
  if (media?.classList.contains('media') && !media.classList.contains('round')) {
    const m = msgs.get(Number(media.dataset.mid));
    if (m) openViewer(m.id);
  }
}

function toggleSelect(ids) {
  const allOn = ids.every((id) => selected.has(id));
  for (const id of ids) {
    const m = msgs.get(id);
    if (!m || m.id <= 0 || SERVICE.has(m.content._)) continue;
    if (allOn) selected.delete(id); else selected.add(id);
  }
  document.body.classList.add('selecting');
  for (const [id, el] of nodes) {
    const ids2 = el.dataset.ids ? el.dataset.ids.split(',').map(Number) : [id];
    el.classList.toggle('selected', ids2.some((x) => selected.has(x)));
    el.querySelectorAll('[data-mid]').forEach((cell) => cell.classList.toggle('cell-selected', selected.has(Number(cell.dataset.mid))));
  }
  renderSelectBar();
}

function renderSelectBar() {
  const bar = $('select-bar');
  const n = selected.size;
  clear(bar).append(
    h('button', { class: 'icon-btn', title: 'Отмена (Esc)', onclick: clearSelection }, icon('close')),
    h('div', { class: 'ab-title' }, n ? `Выбрано: ${n}` : 'Выберите сообщения'),
    h('button', { class: 'icon-btn', title: 'Копировать текст', disabled: !n, onclick: copySelected }, icon('copy')),
    h('button', { class: 'icon-btn', title: 'Переслать', disabled: !n, onclick: () => forwardPicker([...selected].sort((a, b) => a - b)) }, icon('forward')),
    h('button', { class: 'icon-btn danger', title: 'Удалить', disabled: !n, onclick: deleteSelected }, icon('delete')));
  bar.hidden = false;
  $('chat-head').hidden = true;
}

function clearSelection() {
  selected.clear();
  document.body.classList.remove('selecting');
  const bar = $('select-bar');
  if (bar && !bar.hidden) { bar.hidden = true; $('chat-head').hidden = false; }
  for (const el of nodes.values()) { el.classList.remove('selected'); el.querySelectorAll('.cell-selected').forEach((c) => c.classList.remove('cell-selected')); }
}

function copySelected() {
  const ids = [...selected].sort((a, b) => a - b);
  const text = ids.map((id) => {
    const m = msgs.get(id);
    const t = m.content.text?.text || m.content.caption?.text || preview(m);
    return ids.length > 1 ? `${senderName(m.sender_id)}, [${new Date(m.date * 1000).toLocaleString('ru-RU')}]\n${t}` : t;
  }).join('\n\n');
  navigator.clipboard.writeText(text);
  toast('Скопировано');
  clearSelection();
}

async function deleteSelected() {
  const ids = [...selected];
  const kept = ids.filter((id) => msgs.get(id)?.libre_deleted);
  const live = ids.filter((id) => !msgs.get(id)?.libre_deleted);
  const pr = await Promise.all(live.map((id) => props(msgs.get(id))));
  const deletable = live.filter((_, i) => pr[i].can_be_deleted_only_for_self || pr[i].can_be_deleted_for_all_users);
  if (!deletable.length && !kept.length) return toast('Эти сообщения нельзя удалить', 'bad');
  const forAll = deletable.length && pr.filter((p) => p.can_be_deleted_only_for_self || p.can_be_deleted_for_all_users).every((p) => p.can_be_deleted_for_all_users);
  const n = deletable.length + kept.length;
  const r = await modal({
    title: `Удалить ${n} ${plural(n, 'сообщение', 'сообщения', 'сообщений')}?`,
    text: deletable.length < live.length ? 'Часть выбранных сообщений удалить нельзя — они останутся.' : '',
    fields: forAll ? [{ name: 'all', label: chat.type._ === 'chatTypePrivate' ? 'Удалить и у собеседника' : 'Удалить для всех', type: 'checkbox', value: true }] : [],
    ok: 'Удалить', danger: true,
  });
  if (!r) return;
  const chatId = chat.id;
  for (const id of kept) { await window.libre.forgetKept(chatId, id); removeMessage(id); }
  if (deletable.length) td({ _: 'deleteMessages', chat_id: chatId, message_ids: deletable, revoke: !!forAll && (r === true || !!r.all) }).catch((e) => toast(e.message, 'bad'));
  clearSelection();
}

// Пересылка в любой чат — окно выбора, как в Telegram.
export async function forwardPicker(ids, fromChatId = chat?.id) {
  if (!ids.length || !fromChatId) return;
  const order = (c) => BigInt(c.positions?.find((p) => p.list._ === 'chatListMain')?.order || '0');
  const recent = [...state.chats.values()].filter((c) => order(c) > 0n).sort((a, b) => (order(b) > order(a) ? 1 : order(b) < order(a) ? -1 : 0));
  const meId = state.me?.id;
  const titleOf = (c) => (privateUserId(c) === meId ? 'Избранное' : c.title);
  const search = h('input', { class: 'pick-search', placeholder: 'Поиск чата', autocomplete: 'off' });
  const listBox = h('div', { class: 'pick-list' });
  const anon = h('input', { type: 'checkbox', checked: !!state.settings.anonForward });
  const fill = () => {
    const q = search.value.trim().toLowerCase();
    clear(listBox);
    const found = recent.filter((x) => !q || titleOf(x).toLowerCase().includes(q)).slice(0, 150);
    if (!found.length) listBox.append(h('div', { class: 'empty' }, 'Ничего не найдено'));
    for (const c of found) {
      const isMe = privateUserId(c) === meId;
      listBox.append(h('button', { type: 'button', class: 'pick-item', onclick: () => doIt(c.id) },
        isMe ? h('div', { class: 'avatar saved', style: { width: '40px', height: '40px' } }, icon('bookmarkFill', 20)) : avatar(c, 40),
        h('span', { class: 'pick-name' }, titleOf(c))));
    }
  };
  search.addEventListener('input', fill);
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); listBox.querySelector('.pick-item')?.click(); } });
  const body = h('div', { class: 'picker' }, search, listBox, h('label', { class: 'check-row' }, anon, h('span', {}, 'Скрыть автора (без «Переслано от»)')));
  const p = modal({ title: `Переслать ${ids.length > 1 ? ids.length + ' ' + plural(ids.length, 'сообщение', 'сообщения', 'сообщений') : 'сообщение'}`, body, ok: 'Отмена', cancel: null });
  fill();
  setTimeout(() => search.focus(), 30);
  async function doIt(target) {
    document.querySelector('.modal-back')?.remove();
    try {
      await td({ _: 'forwardMessages', chat_id: target, topic_id: null, from_chat_id: fromChatId, message_ids: ids, options: null, send_copy: anon.checked, remove_caption: false });
      toast('Переслано: ' + titleOf(state.chats.get(target) || { title: '' }));
      clearSelection();
    } catch (e) {
      toast(e.message, 'bad');
    }
  }
  return p;
}

// ---------- контекстное меню ----------

// Права на сообщение (изменить/удалить/закрепить) в TDLib 1.8.7x получаются отдельным запросом.
async function props(m) {
  if (!m || m.libre_deleted || m.id <= 0 || m.sending_state) return {};
  try {
    return await td({ _: 'getMessageProperties', chat_id: m.chat_id, message_id: m.id });
  } catch {
    return {};
  }
}

async function onContext(e) {
  const row = e.target.closest('[data-id]');
  if (!row) return;
  e.preventDefault();
  const cell = e.target.closest('[data-mid]');
  const m = msgs.get(Number(cell?.dataset.mid || row.dataset.id));
  if (!m) return;
  const x = e.clientX;
  const y = e.clientY;
  const sel = String(getSelection());
  const p = await props(m);
  const c = m.content;
  const text = c.text?.text || c.caption?.text || '';
  const t = trackFromMessage(m);
  const hasMedia = ['messagePhoto', 'messageVideo', 'messageAnimation', 'messageDocument', 'messageAudio', 'messageVoiceNote', 'messageVideoNote', 'messageSticker'].includes(c._);
  const live = !m.libre_deleted && m.id > 0;
  const groupIds = albumOf(m) && !cell ? albumMembers(albumOf(m)).map((z) => z.id) : [m.id];
  const chosen = (emoji) => !!m.interaction_info?.reactions?.reactions?.find((r) => r.is_chosen && r.type.emoji === emoji);
  contextMenu(x, y, [
    live && !SERVICE.has(c._) && reactionChoices().length
      ? { reactions: reactionChoices(), action: (emoji) => toggleReaction(m, { _: 'reactionTypeEmoji', emoji }, chosen(emoji)) } : null,
    live && canSend() && p.can_be_replied !== false ? { label: 'Ответить', icon: 'reply', action: () => setReply(m) } : null,
    p.can_be_edited && (c._ === 'messageText' || c.caption) ? { label: 'Изменить', icon: 'edit', action: () => setEdit(m) } : null,
    sel || text ? { label: sel ? 'Копировать выделенное' : 'Копировать текст', icon: 'copy', action: () => navigator.clipboard.writeText(sel || stripCard(text)).then(() => toast('Скопировано')) } : null,
    text && !m.libre_deleted ? { label: translations.has(trKey(m)) ? 'Показать оригинал' : 'Перевести', icon: 'translate', action: () => toggleTranslate(m) } : null,
    isChannel(chat) && m.interaction_info?.reply_info ? { label: 'Комментарии', icon: 'comment', action: () => emit('open-comments', { chatId: chat.id, messageId: m.id }) } : null,
    !isChannel(chat) && !topic && chat.type._ === 'chatTypeSupergroup' && m.id > 0 ? { label: 'Открыть ветку', icon: 'comment', action: () => emit('open-comments', { chatId: chat.id, messageId: m.id, kind: 'thread' }) } : null,
    p.can_get_link ? { label: 'Копировать ссылку', icon: 'link', action: () => copyLink(m) } : null,
    p.can_be_pinned ? { label: m.is_pinned ? 'Открепить' : 'Закрепить', icon: 'pin', action: () => pinMessage(m) } : null,
    live ? { label: 'Переслать', icon: 'forward', action: () => forwardPicker(albumOf(m) ? albumMembers(albumOf(m)).map((z) => z.id) : [m.id]) } : null,
    live ? { label: 'В Избранное', icon: 'bookmark', action: () => forwardToSaved(m) } : null,
    // GIF и стикеры сохраняются в облако Telegram — появятся и в официальном приложении
    m.content._ === 'messageAnimation' && m.content.animation?.animation?.remote?.id ? { label: 'Сохранить GIF', icon: 'bookmark', action: () => td({ _: 'addSavedAnimation', animation: { _: 'inputFileRemote', id: m.content.animation.animation.remote.id } }).then(() => toast('GIF сохранён')).catch((e) => toast(e.message, 'bad')) } : null,
    m.content._ === 'messageSticker' && m.content.sticker?.set_id && m.content.sticker.set_id !== '0' ? { label: 'Добавить набор стикеров', icon: 'add', action: async () => {
      const set = await td({ _: 'getStickerSet', set_id: m.content.sticker.set_id }).catch(() => null);
      if (!set) { toast('Набор недоступен', 'bad'); return; }
      if (set.is_installed) { toast(`Набор «${set.title}» уже добавлен`); return; }
      td({ _: 'changeStickerSet', set_id: set.id, is_installed: true, is_archived: false }).then(() => toast(`Набор «${set.title}» добавлен — он есть и в Telegram на телефоне`)).catch((e) => toast(e.message, 'bad'));
    } } : null,
    m.content._ === 'messageSticker' && m.content.sticker?.sticker?.remote?.id ? { label: 'В избранные стикеры', icon: 'bookmark', action: () => td({ _: 'addFavoriteSticker', sticker: { _: 'inputFileRemote', id: m.content.sticker.sticker.remote.id } }).then(() => toast('Добавлено в избранные')).catch((e) => toast(e.message, 'bad')) } : null,
    hasMedia ? { label: 'Сохранить как…', icon: 'download', action: () => saveMedia(m) } : null,
    m.edit_date ? { label: 'История правок', icon: 'history', action: () => showHistory(m) } : null,
    c._ === 'messagePoll' && c.poll.options.some((o) => o.is_chosen) && !c.poll.is_closed && c.poll.type?._ !== 'pollTypeQuiz' ? { label: 'Отменить голос', icon: 'close', action: () => td({ _: 'setPollAnswer', chat_id: m.chat_id, message_id: m.id, option_ids: [] }).catch((er) => toast(er.message, 'bad')) } : null,
    ...(m.libre_deleted ? [] : menuItems(m)),
    t ? { label: 'Играть следующим', icon: 'queue', action: () => player.enqueue(t, true) } : null,
    t ? { label: 'Добавить в плейлист', icon: 'music', action: () => addToPlaylist(t) } : null,
    live || m.libre_deleted ? { label: 'Выбрать', icon: 'select', action: () => toggleSelect(groupIds) } : null,
    m.libre_deleted ? { label: 'Убрать удалённое', icon: 'delete', danger: true, action: async () => { await window.libre.forgetKept(m.chat_id, m.id); removeMessage(m.id); } } : null,
    (p.can_be_deleted_only_for_self || p.can_be_deleted_for_all_users) ? { label: 'Удалить', icon: 'delete', danger: true, action: () => deleteMsg(m, p) } : null,
  ]);
}

// Быстрые реакции: если в чате разрешены только некоторые — показываем их.
function reactionChoices() {
  const ar = chat.available_reactions;
  if (ar?._ === 'chatAvailableReactionsSome') {
    const list = ar.reactions.filter((r) => r._ === 'reactionTypeEmoji').map((r) => r.emoji);
    return list.slice(0, 12);
  }
  return QUICK_REACTIONS;
}

async function copyLink(m) {
  try {
    const l = await td({ _: 'getMessageLink', chat_id: m.chat_id, message_id: m.id, media_timestamp: 0, checklist_task_id: 0, poll_option_id: '', for_album: !!albumOf(m), in_message_thread: false });
    await navigator.clipboard.writeText(l.link);
    toast('Ссылка скопирована');
  } catch (er) {
    toast(er.message, 'bad');
  }
}

async function pinMessage(m) {
  try {
    if (m.is_pinned) await td({ _: 'unpinChatMessage', chat_id: m.chat_id, message_id: m.id });
    else {
      const both = chat.type._ === 'chatTypePrivate' && privateUserId(chat) !== state.me?.id;
      const r = both ? await modal({ title: 'Закрепить сообщение?', fields: [{ name: 'all', label: 'Закрепить и у собеседника', type: 'checkbox', value: true }], ok: 'Закрепить' }) : true;
      if (!r) return;
      await td({ _: 'pinChatMessage', chat_id: m.chat_id, message_id: m.id, disable_notification: false, only_for_self: both ? !r.all : false });
    }
  } catch (e) {
    toast(e.message, 'bad');
  }
}

async function forwardToSaved(m) {
  try {
    await td({ _: 'forwardMessages', chat_id: state.me.id, topic_id: null, from_chat_id: m.chat_id, message_ids: [m.id], options: null, send_copy: !!state.settings.anonForward, remove_caption: false });
    toast('Сохранено в Избранное');
  } catch (e) {
    // в каналах с запретом пересылки сохраняем копию текста (allowSaveRestricted)
    const text = m.content.text?.text || m.content.caption?.text;
    if (text) {
      await td({ _: 'sendMessage', chat_id: state.me.id, input_message_content: { _: 'inputMessageText', text: { _: 'formattedText', text } } }).catch(() => {});
      toast('Пересылка запрещена — сохранён текст');
    } else toast(e.message, 'bad');
  }
}

async function deleteMsg(m, p) {
  const both = p.can_be_deleted_for_all_users && p.can_be_deleted_only_for_self;
  const r = await modal({
    title: albumOf(m) ? 'Удалить альбом?' : 'Удалить сообщение?',
    fields: both ? [{ name: 'all', label: chat.type._ === 'chatTypePrivate' ? 'Удалить и у собеседника' : 'Удалить для всех', type: 'checkbox', value: true }] : [],
    ok: 'Удалить', danger: true,
  });
  if (!r) return;
  const revoke = both ? !!r.all : !!p.can_be_deleted_for_all_users;
  const ids = albumOf(m) ? albumMembers(albumOf(m)).filter((z) => !z.libre_deleted).map((z) => z.id) : [m.id];
  td({ _: 'deleteMessages', chat_id: m.chat_id, message_ids: ids, revoke }).catch((e) => toast(e.message, 'bad'));
}

async function showHistory(m) {
  const list = await window.libre.history(m.chat_id, m.id);
  const body = h('div', { class: 'history' },
    list.length ? list.map((x) => h('div', { class: 'hist-item' }, h('div', { class: 'muted small' }, new Date(x.date * 1000).toLocaleString('ru-RU')), h('div', {}, x.content?.text?.text ?? x.content?.caption?.text ?? '(медиа)')))
      : h('p', { class: 'muted' }, 'Прежние версии не сохранены: правка была, пока Libre не был запущен или сообщение не было загружено.'),
    h('div', { class: 'hist-item now' }, h('div', { class: 'muted small' }, 'Сейчас'), h('div', {}, m.content.text?.text ?? m.content.caption?.text ?? '')));
  modal({ title: 'История правок', body, ok: 'Закрыть', cancel: null });
}

// ---------- ввод ----------

function setReply(m) {
  replyTo = m;
  if (m) editing = null;
  barUpdate();
}

function setEdit(m) {
  const input = $('composer-input');
  const wasEditing = !!editing;
  editing = m;
  if (m) {
    replyTo = null;
    // форматирование сообщения переносим в поле разметкой, чтобы оно не потерялось при изменении
    input.value = toMarkup(m.content.text ?? m.content.caption);
    input.__fmtPreview?.();
    autosize(input);
    input.focus();
  } else if (wasEditing) {
    input.value = '';
    input.__fmtPreview?.();
    autosize(input);
  }
  updateCalc();
  barUpdate();
}

async function editLast() {
  const last = sortedIds().reverse().map((id) => msgs.get(id)).find((x) => x.is_outgoing && !x.libre_deleted && x.content._ === 'messageText');
  if (last && (await props(last)).can_be_edited) setEdit(last);
}

function barUpdate() {
  const bar = $('reply-bar');
  const m = editing || replyTo;
  bar.hidden = !m;
  bar.classList.toggle('editing', !!editing);
  if (!m) return;
  $('reply-title').textContent = editing ? 'Редактирование' : 'Ответ ' + senderName(m.sender_id);
  $('reply-text').textContent = preview(m);
  $('composer-input').focus();
}

// PrizmaLinks: метки слежения в ссылках (utm_*, fbclid, si…) убираются перед отправкой.
const TRACKING = /^(utm_[a-z_]+|fbclid|gclid|dclid|gbraid|wbraid|yclid|ysclid|msclkid|mc_cid|mc_eid|igshid|igsh|ref_src|ref_url|_openstat|_hsenc|_hsmi|mkt_tok)$/i;
export function cleanLinks(text) {
  return text.replace(/https?:\/\/[^\s<>"]+/g, (raw) => {
    const tail = /[.,;:!?)]+$/.exec(raw)?.[0] || '';
    const urlText = tail ? raw.slice(0, -tail.length) : raw;
    try {
      const u = new URL(urlText);
      let changed = false;
      const yt = /(^|\.)youtu(\.be|be\.com)$/i.test(u.hostname);
      const sp = /(^|\.)spotify\.com$/i.test(u.hostname);
      for (const k of [...u.searchParams.keys()]) {
        if (TRACKING.test(k) || (k === 'si' && (yt || sp)) || (k === 'feature' && yt) || (k === 'pp' && yt)) { u.searchParams.delete(k); changed = true; }
      }
      if (!changed) return raw;
      let out = u.toString();
      if (!u.search) out = out.replace('?', '');
      return out + tail;
    } catch {
      return raw;
    }
  });
}

// отправка стикера/GIF из панели (учитывает ответ и ветку, как обычный текст)
export async function sendFromPanel(content, inline = null) {
  if (!chat || !canSend()) { toast('Сюда писать нельзя', 'bad'); return false; }
  const reply = replyTo;
  setReply(null);
  const base = { chat_id: chat.id, topic_id: topicField(), reply_to: reply ? { _: 'inputMessageReplyToMessage', message_id: reply.id } : null, options: null };
  try {
    if (inline) await td({ _: 'sendInlineQueryResultMessage', ...base, query_id: inline.queryId, result_id: inline.resultId, hide_via_bot: true });
    else await td({ _: 'sendMessage', ...base, reply_markup: null, input_message_content: content });
    if (!atLatest) toBottom();
    return true;
  } catch (e) {
    if (reply) setReply(reply);
    toast(e.message, 'bad');
    return false;
  }
}

let hooking = false;
async function sendText() {
  const input = $('composer-input');
  let text = input.value.trim();
  if (!text || !chat) return;
  if (!editing && hasSendHooks()) {
    if (hooking) return; // повторный Enter, пока плагин думает
    hooking = true;
    const from = chat, raw = input.value;
    const out = await beforeSend(text, chat.id).catch(() => text);
    hooking = false;
    if (out === null || !out.trim() || chat !== from || input.value !== raw) return;
    text = out.trim();
  }
  if (state.settings.cleanLinks !== false) text = cleanLinks(text);
  const formattedText = applyMentions(parseMarkup(text));
  if (!formattedText.text.trim()) return;
  const chatId = chat.id;
  const topicId = topicField();
  const edit = editing;
  const reply = replyTo;
  flySend($('send-btn'));
  input.value = '';
  input.__fmtPreview?.();
  autosize(input);
  updateCalc();
  try {
    if (edit) {
      setEdit(null);
      if (edit.content._ === 'messageText') await td({ _: 'editMessageText', chat_id: chatId, message_id: edit.id, input_message_content: { _: 'inputMessageText', text: formattedText } });
      else await td({ _: 'editMessageCaption', chat_id: chatId, message_id: edit.id, reply_markup: null, caption: formattedText, show_caption_above_media: false });
    } else {
      setReply(null);
      await td({
        _: 'sendMessage', chat_id: chatId, topic_id: topicId,
        reply_to: reply ? { _: 'inputMessageReplyToMessage', message_id: reply.id } : null,
        input_message_content: { _: 'inputMessageText', text: formattedText, clear_draft: true },
      });
      if (!atLatest) toBottom();
    }
  } catch (e) {
    if (!input.value) { input.value = text; input.__fmtPreview?.(); }
    if (edit) setEdit(edit); else if (reply) setReply(reply);
    toast(e.message, 'bad');
  }
}

// PrizmaInputCalc: если в поле пример (2+2*3, 15%), над полем появляется ответ — щелчок подставляет его.
function updateCalc() {
  const chip = $('calc-chip');
  if (!chip) return;
  const v = $('composer-input').value.trim();
  const r = state.settings.inputCalc !== false ? calc(v) : null;
  if (r === null) { chip.hidden = true; chip.dataset.value = ''; return; }
  const out = (Number.isInteger(r) ? String(r) : String(Number(r.toPrecision(12)))).replace('.', ',');
  chip.textContent = '= ' + out;
  chip.dataset.value = out;
  chip.hidden = false;
}

export function calc(src) {
  if (!src || src.length > 120 || !/^[\d\s+\-*/×÷:^().,%]+$/.test(src) || !/\d\s*[+\-*/×÷:^]\s*[-(]?\d|\d\s*%/.test(src)) return null;
  // «12:30» и «1.2.3» — время и версии, не примеры
  if (/^\d{1,2}:\d{2}$/.test(src.trim()) || /\d+\.\d+\.\d+/.test(src)) return null;
  const s = src.replace(/×/g, '*').replace(/[÷:]/g, '/').replace(/,/g, '.').replace(/\s+/g, '');
  let i = 0;
  const peek = () => s[i];
  function num() {
    const m = /^\d+(\.\d+)?/.exec(s.slice(i));
    if (!m) throw new Error('num');
    i += m[0].length;
    let v = Number(m[0]);
    if (peek() === '%') { i++; v /= 100; }
    return v;
  }
  function factor() {
    if (peek() === '-') { i++; return -factor(); }
    if (peek() === '+') { i++; return factor(); }
    let v;
    if (peek() === '(') { i++; v = expr(); if (peek() !== ')') throw new Error(')'); i++; }
    else v = num();
    if (peek() === '^') { i++; v = v ** factor(); }
    return v;
  }
  function term() {
    let v = factor();
    while (peek() === '*' || peek() === '/') {
      const op = s[i++];
      const r2 = factor();
      v = op === '*' ? v * r2 : v / r2;
    }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') {
      const op = s[i++];
      // 200+15% — проценты от первого числа, как в калькуляторе телефона
      const start = i;
      let r2 = term();
      if (/^\d+(\.\d+)?%$/.test(s.slice(start, i))) r2 *= v;
      v = op === '+' ? v + r2 : v - r2;
    }
    return v;
  }
  try {
    const v = expr();
    if (i !== s.length || !Number.isFinite(v)) return null;
    if (String(v) === s) return null;
    return v;
  } catch {
    return null;
  }
}

async function attach() {
  const files = await window.libre.pickFiles({ multi: true });
  if (files?.length) sendFiles(files);
}

async function onPaste(e) {
  const item = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'));
  if (!item || !chat) return;
  e.preventDefault();
  const blob = item.getAsFile();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const p = await window.libre.tempFile(bytes, 'png');
  sendFiles([p]);
}

// TDLib 1.8.71: файл внутри обёрток inputPhoto / inputVideo / inputDocument…
const local = (path) => ({ _: 'inputFileLocal', path });

const fileType = (p, asFile = false) => (IMG.test(p) && !asFile ? 'fileTypePhoto' : GIF.test(p) ? 'fileTypeAnimation' : AUD.test(p) ? 'fileTypeAudio' : VID.test(p) ? 'fileTypeVideo' : 'fileTypeDocument');

async function sendFiles(paths) {
  if (!chat) return;
  const target = chat;
  const up = startUploads([], fileType, (p) => (IMG.test(p) && state.settings.stripExif ? stripExif(p) : p));
  const ok = await askSend(paths, { caption: $('composer-input').value, onAdd: up.add, onDrop: up.drop });
  if (!ok) { up.cancel(); return; }
  if (chat !== target) { up.cancel(); toast('Чат уже другой — файлы не отправлены', 'bad'); return; }
  paths = ok.paths;
  const media = paths.filter((p) => IMG.test(p) || VID.test(p));
  $('composer-input').value = '';
  $('composer-input').__fmtPreview?.();
  autosize($('composer-input'));
  updateCalc();
  const chatId = chat.id;
  const topicId = topicField();
  const capText = ok.caption?.trim() ? (state.settings.cleanLinks !== false ? cleanLinks(ok.caption.trim()) : ok.caption.trim()) : '';
  const cap = capText ? parseMarkup(capText) : null;
  const build = async (p, withCap) => {
    const c2 = withCap ? cap : null;
    const { width = 0, height = 0, duration: sec = 0 } = ok.dims.get(p) || {};
    const ready = await up.get(p, fileType(p, ok.asFile));
    const local = (path) => ready || { _: 'inputFileLocal', path };
    if (IMG.test(p) && !ok.asFile) {
      const file = !ready && state.settings.stripExif ? await stripExif(p) : p;
      return { _: 'inputMessagePhoto', photo: { _: 'inputPhoto', photo: local(file), width, height }, caption: c2 };
    }
    if (GIF.test(p)) return { _: 'inputMessageAnimation', animation: { _: 'inputAnimation', animation: local(p), width, height }, caption: c2 };
    if (AUD.test(p)) return { _: 'inputMessageAudio', audio: { _: 'inputAudio', audio: local(p) }, caption: c2 };
    if (VID.test(p)) return { _: 'inputMessageVideo', video: { _: 'inputVideo', video: local(p), width, height, duration: sec, supports_streaming: true }, caption: c2 };
    return { _: 'inputMessageDocument', document: { _: 'inputDocument', document: local(p) }, caption: c2 };
  };
  try {
    if (ok.album && media.length > 1 && !ok.asFile) {
      for (let i = 0; i < media.length; i += 10) {
        const part = media.slice(i, i + 10);
        const contents = await Promise.all(part.map((p, j) => build(p, i === 0 && j === 0)));
        if (contents.length === 1) await td({ _: 'sendMessage', chat_id: chatId, topic_id: topicId, input_message_content: contents[0] });
        else await td({ _: 'sendMessageAlbum', chat_id: chatId, topic_id: topicId, input_message_contents: contents });
      }
      for (const p of paths.filter((x) => !media.includes(x))) await td({ _: 'sendMessage', chat_id: chatId, topic_id: topicId, input_message_content: await build(p, false) });
    } else {
      for (const [i, p] of paths.entries()) await td({ _: 'sendMessage', chat_id: chatId, topic_id: topicId, input_message_content: await build(p, i === 0) });
    }
  } catch (e) {
    toast(e.message, 'bad');
  }
}

// Удаление геоданных (PrizmaExif): фото перекодируется без метаданных.
async function stripExif(p) {
  try {
    // рисуем заново в окне: так учитывается поворот из EXIF, иначе снимки с телефона уходили бы на боку
    const [info] = await window.libre.previewFiles([p]);
    const bmp = info?.show ? await createImageBitmap(await (await fetch(fileUrl(p))).blob()).catch(() => null) : null;
    if (!bmp) return await window.libre.stripExif(p);
    const k = Math.min(1, 2560 / Math.max(bmp.width, bmp.height)); // больше Telegram в фото не хранит
    const c = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    return await window.libre.tempFile(new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer()), 'jpg');
  } catch {
    return p;
  }
}

async function searchInChat() {
  if (!chat) return;
  const chatId = chat.id;
  const r = await modal({ title: 'Поиск по чату', fields: [{ name: 'q', label: 'Текст' }], ok: 'Найти' });
  if (!r?.q?.trim()) return;
  const res = await td({ _: 'searchChatMessages', chat_id: chatId, topic_id: null, query: r.q.trim(), sender_id: null, from_message_id: 0, offset: 0, limit: 100, filter: null }).catch((e) => { toast(e.message, 'bad'); return null; });
  if (!res) return;
  const body = h('div', { class: 'search-results' }, res.messages.length ? res.messages.map((m) => h('div', { class: 'hist-item click', onclick: () => {
    document.querySelector('.modal-back')?.remove();
    emit('jump-to-message', { chat_id: chatId, id: m.id });
  } }, h('div', { class: 'muted small' }, senderName(m.sender_id), ' · ', new Date(m.date * 1000).toLocaleString('ru-RU')), h('div', {}, preview(m)))) : h('p', { class: 'muted' }, 'Ничего не найдено'));
  modal({ title: `Найдено: ${res.total_count ?? res.messages.length}`, body, ok: 'Закрыть', cancel: null });
}

export function openSearchInChat() {
  searchInChat();
}

export function currentChat() {
  return chat;
}

// ---------- перевод (PrizmaTranslate) ----------

const translations = new Map(); // id сообщения -> перевод
const autoTranslate = new Set(); // чаты с автопереводом входящих
const pendingTr = new Set();
const trKey = (m) => m.chat_id + ':' + m.id;

function msgText(m) {
  const t = m.content.text?.text || m.content.caption?.text || '';
  return stripCard(t).trim();
}

function translationBlock(m, text) {
  return h('div', { class: 'translation' }, h('div', { class: 'tr-label' }, icon('translate', 13), ' Перевод'), h('div', { class: 'tr-text' }, text));
}

async function showTranslation(m) {
  const text = msgText(m);
  if (!text) return;
  try {
    const out = await translate(text);
    if (!out || out.trim() === text) return;
    translations.set(trKey(m), out);
    const cur = msgs.get(m.id);
    if (cur && chat?.id === m.chat_id) replaceMessage(cur);
  } catch (e) {
    toast('Перевод не удался: ' + e.message, 'bad');
  }
}

function toggleTranslate(m) {
  if (translations.has(trKey(m))) {
    translations.delete(trKey(m));
    const cur = msgs.get(m.id);
    if (cur) replaceMessage(cur);
  } else showTranslation(m);
}

function queueTranslate(m) {
  const k = trKey(m);
  if (pendingTr.has(k) || !msgText(m) || SERVICE.has(m.content._)) return;
  pendingTr.add(k);
  setTimeout(() => showTranslation(m).finally(() => pendingTr.delete(k)), 50 + pendingTr.size * 120);
}

function toggleChatTranslate() {
  if (autoTranslate.has(chat.id)) {
    autoTranslate.delete(chat.id);
    for (const m of [...msgs.values()]) if (translations.delete(trKey(m))) replaceMessage(m);
    toast('Перевод чата выключен');
  } else {
    autoTranslate.add(chat.id);
    toast('Входящие сообщения будут переводиться');
    for (const m of msgs.values()) if (!m.is_outgoing) queueTranslate(m);
  }
}

// ---------- подарки Telegram в переписке ----------

function giftService(m) {
  const c = m.content;
  const who = m.is_outgoing ? 'Вы отправили подарок' : 'Подарок от ' + (senderName(m.sender_id) || chat?.title || 'друга');
  let st = null, title = '', sub = '', bg = '';
  if (c._ === 'messageGift') {
    st = c.gift?.sticker;
    title = findGift(c.gift?.id)?.title || 'Подарок';
    sub = c.gift?.star_count ? '⭐ ' + c.gift.star_count.toLocaleString('ru-RU') : '';
    if (c.text?.text) sub = c.text.text;
    const b = c.gift?.background;
    if (b) bg = `radial-gradient(circle at 50% 40%, ${hexColor(b.center_color)}, ${hexColor(b.edge_color)})`;
  } else {
    const u = c.gift;
    st = u?.model?.sticker;
    title = (u?.title || 'Подарок') + (u?.number ? ' #' + u.number.toLocaleString('ru-RU') : '');
    sub = [u?.model?.name, u?.backdrop?.name, u?.symbol?.name].filter(Boolean).join(' · ');
    const b = u?.backdrop?.colors;
    if (b) bg = `radial-gradient(circle at 50% 40%, ${hexColor(b.center_color)}, ${hexColor(b.edge_color)})`;
  }
  if (c._ === 'messageGift' && !findGift(c.gift?.id)) loadCatalog().then(() => { const cur = msgs.get(m.id); if (cur && findGift(c.gift?.id)) replaceMessage(cur); }).catch(() => {});
  return h('div', { class: 'service gift-service', 'data-id': m.id },
    h('div', { class: 'gs-card', style: bg ? { background: bg } : null },
      st ? stickerView(st, { cls: 'gs-st' }) : h('div', { class: 'st-emoji' }, '🎁'),
      h('b', {}, title), h('div', { class: 'gs-who' }, who), sub ? h('div', { class: 'gs-sub' }, sub) : null));
}

function hexColor(n) {
  return '#' + ((Number(n) >>> 0) & 0xFFFFFF).toString(16).padStart(6, '0');
}

// ---------- комментарии ----------

function commentsBar(m, isThread = false) {
  const ri = m.interaction_info.reply_info;
  const n = ri.reply_count || 0;
  const faces = (ri.recent_replier_ids || []).slice(0, 3).map((sd) => {
    const id = senderId(sd);
    const who = sd._ === 'messageSenderUser' ? state.users.get(id) || { id, first_name: '?' } : state.chats.get(id) || { id, title: '?' };
    return avatar(who, 22);
  });
  const unread = ri.last_message_id > ri.last_read_inbox_message_id && n > 0;
  return h('button', { class: 'comments-bar' + (unread ? ' unread' : ''), onclick: (e) => { e.stopPropagation(); emit('open-comments', { chatId: m.chat_id, messageId: m.id, kind: isThread ? 'thread' : 'comments' }); } },
    faces.length ? h('span', { class: 'cb-faces' }, faces) : icon('comment', 18),
    h('span', { class: 'cb-text' }, isThread ? `${n.toLocaleString('ru-RU')} ${plural(n, 'ответ', 'ответа', 'ответов')} в ветке` : n ? `${n.toLocaleString('ru-RU')} ${plural(n, 'комментарий', 'комментария', 'комментариев')}` : 'Прокомментировать'),
    icon('chevR', 18));
}

export { getUser, jumpTo };
