// Два чата рядом, отдельные окна и вкладки быстрых чатов. Вторая половина — та же страница в рамке,
// клиент Telegram у всех один (в основном процессе), поэтому вход и данные общие.
import { h, clear, toast, contextMenu } from './util.js';
import { td, state, on, emit } from './state.js';
import { avatar } from './chats.js';
import { icon } from './icons.js';
import { PANE } from './features.js';
import { isMuted } from './notify.js';

let frame = null, grip = null, splitId = 0, ratio = 0.5;
export const splitChat = () => splitId;

const app = () => document.getElementById('app');
const setRatio = (r) => { ratio = Math.max(0.25, Math.min(0.75, r)); app().style.setProperty('--split', ratio); };

export function openSplit(id) {
  if (PANE) return;
  if (innerWidth < 1000) { toast('Для двух чатов рядом окно узковато — расширьте его', 'bad'); return; }
  if (frame && splitId === id) return;
  const fresh = () => {
    splitId = id;
    grip ??= h('div', { id: 'split-grip', title: 'Потяните, чтобы изменить ширину', onmousedown: drag });
    frame = h('iframe', { id: 'split', title: 'Второй чат', allow: 'microphone *; autoplay *', src: 'index.html?pane=' + id });
    app().append(grip, frame);
    document.body.classList.add('split');
    window.libre.set('ui.split', { id, ratio });
  };
  if (frame) closeSplit(true).then(fresh); else fresh();
}

// просим страницу сохранить черновик и закрыть чат, потом убираем рамку
export function closeSplit(keep = false) {
  if (!frame) return Promise.resolve();
  const f = frame;
  frame = null;
  splitId = 0;
  f.contentWindow?.postMessage({ libre: 'close' }, '*');
  f.style.visibility = 'hidden';
  if (!keep) { document.body.classList.remove('split'); grip?.remove(); window.libre.set('ui.split', { id: 0, ratio }); }
  return new Promise((ok) => setTimeout(() => { f.remove(); ok(); }, 160));
}

function drag(e) {
  e.preventDefault();
  document.body.classList.add('split-drag');
  const box = app().getBoundingClientRect(), left = document.getElementById('sidebar').getBoundingClientRect().right;
  const move = (ev) => setRatio((ev.clientX - left) / (box.right - left));
  const up = () => { document.body.classList.remove('split-drag'); removeEventListener('mousemove', move); removeEventListener('mouseup', up); window.libre.set('ui.split', { id: splitId, ratio }); };
  addEventListener('mousemove', move);
  addEventListener('mouseup', up);
}

// ---------- вкладки быстрых чатов ----------
let tabs = [], bar = null, current = 0;
const saveTabs = () => window.libre.set('ui.quickTabs', tabs);
export const inTabs = (id) => tabs.includes(id);
export function toggleTab(id) {
  if (inTabs(id)) tabs = tabs.filter((x) => x !== id); else tabs.push(id);
  saveTabs();
  drawTabs();
}
export function addTab(id, at = tabs.length) {
  const old = tabs.indexOf(id);
  if (old >= 0) { tabs.splice(old, 1); if (old < at) at--; }
  tabs.splice(at, 0, id);
  saveTabs();
  drawTabs();
}
const tabsOn = () => !!state.settings.quickTabs;

let queued = false;
const soon = () => { if (queued) return; queued = true; setTimeout(() => { queued = false; drawTabs(); }, 200); };
function drawTabs() {
  if (!bar) return;
  bar.hidden = !tabsOn();
  document.body.classList.toggle('has-qt', tabsOn());
  if (bar.hidden) return;
  clear(bar).append(...tabs.map((id) => {
    const c = state.chats.get(id);
    if (!c) return null;
    const me = id === state.me?.id;
    const n = c.unread_count;
    return h('button', { class: 'qt' + (id === current ? ' on' : ''), draggable: 'true', 'data-chat': id, title: me ? 'Избранное' : c.title, onclick: () => emit('open-chat', id), onauxclick: (e) => { if (e.button === 1) toggleTab(id); } },
      me ? h('span', { class: 'avatar saved qt-av' }, icon('bookmarkFill', 14)) : avatar(c, 24), h('span', { class: 'qt-name' }, me ? 'Избранное' : c.title),
      n ? h('span', { class: 'badge' + (isMuted(c) ? ' grey' : '') }, n > 99 ? '99+' : String(n)) : null,
      h('span', { class: 'qt-x', title: 'Убрать вкладку', onclick: (e) => { e.stopPropagation(); toggleTab(id); } }, icon('close', 14)));
  }).filter(Boolean), h('button', { class: 'qt-add', title: 'Добавить открытый чат. Ещё можно перетащить чат из списка', onclick: (e) => {
    if (current && !inTabs(current)) { toggleTab(current); return; }
    const r = e.currentTarget.getBoundingClientRect();
    const items = [...state.chats.values()].filter((c) => !inTabs(c.id) && c.last_message && c.positions?.some((p) => p.list._ === 'chatListMain')).sort((a, b) => b.last_message.date - a.last_message.date).slice(0, 8);
    if (items.length) contextMenu(r.left, r.top - 60 - items.length * 46, items.map((c) => ({ label: c.id === state.me?.id ? 'Избранное' : c.title, action: () => toggleTab(c.id) })));
  } }, icon('add', 18)));
}

const dragId = (e) => (e.dataTransfer.types.includes('application/x-libre-chat') ? 1 : 0);
export async function initSplit() {
  bar = h('nav', { id: 'quick-tabs', 'aria-label': 'Быстрые чаты', hidden: true });
  document.getElementById('view-chats').append(bar);
  const saved = (await window.libre.get('ui.split')) || {};
  setRatio(Number(saved.ratio) || 0.5);
  tabs = ((await window.libre.get('ui.quickTabs')) || []).map(Number).filter(Boolean);
  drawTabs();
  on('ready', async () => {
    for (const id of tabs) if (!state.chats.has(id)) await td({ _: 'getChat', chat_id: id }).then((c) => state.chats.set(id, c)).catch(() => {});
    drawTabs();
    if (saved.id && innerWidth >= 1000) setTimeout(() => openSplit(saved.id), 600);
  });
  on('chat', (c) => { if (tabsOn() && inTabs(c.id)) soon(); });
  on('chat-opened', (id) => { current = id; drawTabs(); });
  on('settings', ({ k }) => { if (k === 'quickTabs') drawTabs(); });
  on('open-split', openSplit);
  addEventListener('message', (e) => {
    if (!frame || e.source !== frame.contentWindow) return; // слушаем только свою рамку
    if (e.data?.libre === 'closed') closeSplit();
    if (e.data?.libre === 'chat' && Number.isSafeInteger(e.data.id) && e.data.id) { splitId = e.data.id; window.libre.set('ui.split', { id: splitId, ratio }); }
  });

  // перетаскивание: из списка — на вкладки или на правую половину окна
  document.getElementById('chatlist').addEventListener('dragstart', dragStart);
  bar.addEventListener('dragstart', dragStart);
  bar.addEventListener('dragover', (e) => { if (dragId(e)) { e.preventDefault(); e.stopPropagation(); bar.classList.add('drop'); } });
  bar.addEventListener('dragleave', (e) => { if (!bar.contains(e.relatedTarget)) bar.classList.remove('drop'); });
  bar.addEventListener('drop', (e) => {
    if (!dragId(e)) return;
    e.preventDefault();
    e.stopPropagation();
    bar.classList.remove('drop');
    const all = [...bar.querySelectorAll('.qt')];
    const at = all.findIndex((el) => { const r = el.getBoundingClientRect(); return e.clientX < r.left + r.width / 2; });
    addTab(Number(e.dataTransfer.getData('application/x-libre-chat')), at < 0 ? tabs.length : at);
  });
}
function dragStart(e) {
  const id = e.target.closest?.('[data-chat]')?.dataset.chat;
  if (!id) return;
  e.dataTransfer.setData('application/x-libre-chat', id);
  e.dataTransfer.effectAllowed = 'move';
  dropZone(Number(id));
}

// Подсказка «Открыть рядом» видна, только пока чат держат над перепиской. Одному dragend верить нельзя: если строка
// чата за время перетаскивания перерисовалась, браузер его не пришлёт — подсказка осталась бы висеть.
let endDrag = null;
function dropZone(id) {
  endDrag?.();
  const pane = document.getElementById('pane');
  let zone = null, timer = 0;
  const hide = () => { clearTimeout(timer); zone?.remove(); zone = null; };
  const over = (e) => {
    clearTimeout(timer);
    timer = setTimeout(hide, 700); // пока чат держат, dragover приходит постоянно, даже без движения мыши
    if (innerWidth < 1000 || !pane.contains(e.target) || document.getElementById('quick-tabs')?.contains(e.target)) { hide(); return; }
    if (!zone) pane.append(zone = h('div', { id: 'split-zone' }, h('span', {}, icon('copy', 20), 'Отпустите здесь — чат откроется рядом')));
    const r = pane.getBoundingClientRect(), on2 = e.clientX > r.left + r.width / 2;
    zone.classList.toggle('on', on2);
    if (on2) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }
  };
  const drop = (e) => {
    const hit = zone?.classList.contains('on');
    end();
    if (hit) { e.preventDefault(); e.stopPropagation(); openSplit(id); }
  };
  const end = () => {
    hide();
    endDrag = null;
    for (const [t, f] of evs) removeEventListener(t, f, true);
  };
  // мышь и клавиши во время перетаскивания молчат: их событие значит, что оно уже закончилось
  const evs = [['dragover', over], ['drop', drop], ['dragend', end], ['mousemove', end], ['mousedown', end], ['keydown', end], ['blur', (e) => e.target === window && hide()]];
  for (const [t, f] of evs) addEventListener(t, f, true);
  endDrag = end;
}
