// Упоминания по @ в поле ввода, как в Telegram: список участников с аватарками,
// ↑/↓ — выбор, Enter или Tab — вставить, Esc — закрыть. У кого нет @username — вставляется имя-ссылка.
import { h, clear } from './util.js';
import { td, state, getUser, userName } from './state.js';
import { avatar } from './chats.js';
import { on } from './state.js';

let pop = null, items = [], sel = 0, reqSeq = 0;
const pending = []; // { name, user_id } — имена без @username, превращаются в ссылки при отправке

export function initMentions() {
  const input = document.getElementById('composer-input');
  if (!input) return;
  on('open-chat', () => { pending.length = 0; close(); });
  input.addEventListener('input', () => update(input));
  input.addEventListener('click', () => update(input));
  input.addEventListener('keydown', (e) => {
    if (!pop) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); move(e.key === 'ArrowDown' ? 1 : -1); }
    else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { if (items[sel]) { e.preventDefault(); e.stopImmediatePropagation(); pick(input, items[sel]); } }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  }, true);
  input.addEventListener('blur', () => setTimeout(close, 150));
}

function query(input) {
  const before = input.value.slice(0, input.selectionStart);
  const m = /(^|\s)@([\p{L}\p{N}_]{0,32})$/u.exec(before);
  return m ? { q: m[2], start: before.length - m[2].length - 1 } : null;
}

async function update(input) {
  const q = query(input);
  const chat = state.chats.get(window.__libreOpenChat);
  if (!q || !chat || chat.type._ === 'chatTypeSecret') return close();
  const seq = ++reqSeq;
  let users = [];
  if (chat.type._ === 'chatTypeBasicGroup' || chat.type._ === 'chatTypeSupergroup') {
    const r = await td({ _: 'searchChatMembers', chat_id: chat.id, query: q.q, limit: 30, filter: null }).catch(() => null);
    const ids = (r?.members || []).map((m) => m.member_id?.user_id).filter((id) => id && id !== state.me?.id);
    users = (await Promise.all(ids.map((id) => state.users.get(id) || getUser(id).catch(() => null)))).filter(Boolean);
  } else if (chat.type._ === 'chatTypePrivate') {
    const u = state.users.get(chat.type.user_id);
    const name = (userName(u) + ' ' + (u?.usernames?.active_usernames?.[0] || '')).toLowerCase();
    if (u && u.id !== state.me?.id && (!q.q || name.includes(q.q.toLowerCase()))) users = [u];
  }
  if (seq !== reqSeq) return;
  if (!users.length) return close();
  items = users.slice(0, 30).map((u) => ({ u, q }));
  sel = 0;
  draw(input);
}

function draw(input) {
  if (!pop) {
    pop = h('div', { class: 'mention-pop' });
    document.getElementById('composer').append(pop);
  }
  clear(pop).append(...items.map((it, i) => {
    const uname = it.u.usernames?.active_usernames?.[0];
    return h('button', { type: 'button', class: 'mp-row' + (i === sel ? ' on' : ''), onmousedown: (e) => { e.preventDefault(); pick(input, it); }, onmouseenter: () => { sel = i; mark(); } },
      avatar(it.u, 32), h('span', { class: 'mp-name' }, userName(it.u)), uname ? h('span', { class: 'mp-user muted small' }, '@' + uname) : null);
  }));
}

function mark() {
  [...(pop?.children || [])].forEach((b, i) => b.classList.toggle('on', i === sel));
  pop?.children[sel]?.scrollIntoView({ block: 'nearest' });
}

function move(d) {
  sel = (sel + d + items.length) % items.length;
  mark();
}

function pick(input, { u, q }) {
  const uname = u.usernames?.active_usernames?.[0];
  const text = uname ? '@' + uname : (u.first_name || userName(u));
  if (!uname) pending.push({ name: text, user_id: u.id });
  const end = input.selectionStart;
  input.value = input.value.slice(0, q.start) + text + ' ' + input.value.slice(end);
  const pos = q.start + text.length + 1;
  input.setSelectionRange(pos, pos);
  input.dispatchEvent(new Event('input'));
  close();
  input.focus();
}

function close() {
  reqSeq++;
  pop?.remove();
  pop = null;
  items = [];
}

// при отправке: имена людей без @username становятся ссылками на профиль (textEntityTypeMentionName)
export function applyMentions(ft) {
  if (!pending.length) return ft;
  const entities = [...(ft.entities || [])];
  const busy = (o, l) => entities.some((e) => o < e.offset + e.length && e.offset < o + l);
  for (const p of pending) {
    let from = 0, idx;
    while ((idx = ft.text.indexOf(p.name, from)) >= 0) {
      if (!busy(idx, p.name.length)) { entities.push({ _: 'textEntity', offset: idx, length: p.name.length, type: { _: 'textEntityTypeMentionName', user_id: p.user_id } }); break; }
      from = idx + p.name.length;
    }
  }
  pending.length = 0;
  entities.sort((a, b) => a.offset - b.offset);
  return { ...ft, entities };
}
