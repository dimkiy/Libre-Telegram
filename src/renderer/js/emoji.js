// Панель эмодзи у поля ввода, как в Telegram: все эмодзи в том же порядке, недавние, поиск, оттенки кожи.
// Обычные эмодзи доступны всем; премиум-эмодзи отправлять без Telegram Premium сервер не даёт.
import { h, clear, debounce } from './util.js';
import { CATS, TONES } from './emojilist.js';
import { animatedEmojiView } from './sticker.js';
import { td, state } from './state.js';
import { stickersPane, gifsPane, premiumPane } from './mediapanel.js';

let mode = 'emoji';
const ICONS = { 'Недавние': '🕑', 'Смайлы и люди': '😀', 'Животные и природа': '🐻', 'Еда и напитки': '🍔', 'Активность': '⚽', 'Путешествия': '🚗', 'Предметы': '💡', 'Символы': '❤️', 'Флаги': '🏁' };
const COLS = 8, ROW = 40, CHUNK = COLS * 8;

// выбранный оттенок кожи запоминается для каждого эмодзи, как в Telegram
let toneOf = {};
try { toneOf = JSON.parse(localStorage.getItem('libre.emojiTone') || '{}') || {}; } catch { toneOf = {}; }
const shown = (em) => (toneOf[em] && TONES[em]?.split(' ').includes(toneOf[em]) ? toneOf[em] : em);

// Эмодзи больше 1800: кнопки создаются кусками, когда до них долистали. Высота куска известна заранее,
// поэтому прокрутка и переход по разделам не прыгают.
function grids(list, make, root) {
  const out = [];
  const obs = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { obs.unobserve(e.target); e.target.append(...e.target.__list.map(make)); }
  }, { root, rootMargin: '200px' });
  for (let i = 0; i < list.length; i += CHUNK) {
    const part = list.slice(i, i + CHUNK);
    const g = h('div', { class: 'emoji-grid', style: { minHeight: Math.ceil(part.length / COLS) * ROW + 'px' } });
    g.__list = part;
    out.push(g);
    obs.observe(g);
  }
  return out;
}


let panel = null;
let panelBtn = null;
let recent = [];
try { recent = JSON.parse(localStorage.getItem('libre.recentEmoji') || '[]'); } catch { recent = []; }

export function initEmoji() {
  const btn = document.querySelector('#composer [data-icon="emoji"]');
  if (!btn) return;
  btn.title = 'Эмодзи, стикеры и GIF';
  btn.addEventListener('click', (e) => { e.stopPropagation(); toggleMediaPanel(btn); });
  document.addEventListener('mousedown', (e) => { if (panel && !panel.contains(e.target) && !panelBtn?.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel) { e.stopPropagation(); close(); } }, true);
}

function close() {
  panel?.remove();
  panel = null;
  panelBtn = null;
}

// Панель «Эмодзи · Стикеры · GIF». По умолчанию — у поля ввода чата; комментарии передают
// своё поле ввода, место для панели и свою отправку (в ветку обсуждения).
// opts: { input, host, send(content, inline), chatOf() }
export function toggleMediaPanel(btn, opts = {}) {
  // панель могла пропасть при смене чата — тогда открываем заново, а не «закрываем» невидимую
  if (panel?.isConnected && panelBtn === btn) return close();
  close();
  panelBtn = btn;
  const input = opts.input || document.getElementById('composer-input');
  let prevT = 0, prev = null;
  const hidePrev = () => { clearTimeout(prevT); prev?.remove(); prev = null; };
  const body = h('div', { class: 'emoji-body' });
  const tabs = h('div', { class: 'emoji-tabs' });
  const sections = [];
  const plainBtn = (em) => h('button', { class: 'emoji-btn', title: em, onclick: () => insert(input, em) }, em);
  // точка в углу — есть оттенки кожи: правая кнопка мыши показывает выбор
  const btnOf = (base) => {
    const em = shown(base);
    if (!TONES[base]) return plainBtn(em);
    const b = h('button', { class: 'emoji-btn toned', title: em, onclick: () => insert(input, b.title), oncontextmenu: (e) => {
      e.preventDefault();
      e.stopPropagation();
      hidePrev();
      panel.querySelector('.emoji-tones')?.remove();
      const all = [base, ...TONES[base].split(' ')];
      const box = h('div', { class: 'emoji-tones' + (all.length > 6 ? ' many' : '') }, all.map((v) => h('button', { class: 'emoji-btn' + (v === b.title ? ' on' : ''), title: v, onclick: () => {
        if (v === base) delete toneOf[base]; else toneOf[base] = v;
        try { localStorage.setItem('libre.emojiTone', JSON.stringify(toneOf)); } catch { /* нет места */ }
        b.title = v;
        clear(b).append(v);
        box.remove();
        insert(input, v);
      } }, v)));
      panel.append(box);
      const r = b.getBoundingClientRect(), pr = panel.getBoundingClientRect();
      box.style.left = Math.max(6, Math.min(pr.width - box.offsetWidth - 6, r.left - pr.left + r.width / 2 - box.offsetWidth / 2)) + 'px';
      box.style.top = Math.max(6, r.top - pr.top - box.offsetHeight - 4) + 'px';
    } }, em);
    return b;
  };
  // поиск словами на русском и английском: словари Telegram, поэтому находит то же, что и телефон
  const found = h('div', { class: 'emoji-found', hidden: true });
  const search = h('input', { class: 'mp-search', placeholder: 'Поиск эмодзи' });
  const searchBox = h('div', { class: 'mp-top' }, search);
  const find = async () => {
    const q = search.value.trim();
    found.hidden = !q;
    for (const s of sections) s.hidden = !!q;
    if (!q) return;
    const r = await td({ _: 'searchEmojis', text: q, input_language_codes: ['ru', 'en'] }).catch(() => null);
    if (search.value.trim() !== q) return;
    const list = [...new Set((r?.emoji_keywords || []).map((k) => k.emoji))].slice(0, 160);
    clear(found).append(...(list.length ? [h('div', { class: 'emoji-title' }, 'Найдено'), h('div', { class: 'emoji-grid' }, list.map(btnOf))] : [h('div', { class: 'empty small' }, 'Ничего не найдено. Попробуйте другое слово.')]));
    body.scrollTop = 0;
  };
  search.addEventListener('input', debounce(find, 250));
  body.append(found);
  const all = recent.length ? [['Недавние', recent.join(' ')], ...CATS] : CATS;
  for (const [name, list] of all) {
    const sec = h('div', { class: 'emoji-sec' }, h('div', { class: 'emoji-title' }, name),
      grids(list.split(' ').filter(Boolean), name === 'Недавние' ? plainBtn : btnOf, body));
    sections.push(sec);
    body.append(sec);
    tabs.append(h('button', { class: 'emoji-tab', title: name, onclick: () => { search.value = ''; find(); body.scrollTop = sec.offsetTop - body.offsetTop; } }, ICONS[name]));
  }
  // переключатель внизу, как в Telegram: Эмодзи · Стикеры · GIF
  const pane = h('div', { class: 'mp-pane', hidden: true });
  const modes = h('div', { class: 'mp-modes' });
  const setMode = (m) => {
    mode = m;
    [...modes.children].forEach((b) => b.classList.toggle('on', b.dataset.m === m));
    tabs.hidden = body.hidden = searchBox.hidden = m !== 'emoji';
    pane.hidden = m === 'emoji';
    if (m === 'stickers') stickersPane(pane, close, opts.send);
    else if (m === 'gif') gifsPane(pane, close, opts.send, opts.chatOf);
    else if (m === 'premium') premiumPane(pane, close, input, opts.chatOf);
    else clear(pane);
  };
  for (const [m, label] of [['emoji', 'Эмодзи'], ['premium', 'Премиум'], ['stickers', 'Стикеры'], ['gif', 'GIF']]) modes.append(h('button', { 'data-m': m, onclick: () => setMode(m) }, label));
  panel = h('div', { class: 'emoji-panel' }, tabs, searchBox, body, pane, modes);
  // наведение на эмодзи — его анимированная версия, как превью в Telegram

  body.addEventListener('mouseover', (e) => {
    const b = e.target.closest('.emoji-btn');
    if (!b || state.settings.animatedEmoji === false) return;
    hidePrev();
    prevT = setTimeout(() => {
      if (!panel || !b.isConnected) return;
      const r = b.getBoundingClientRect(), pr = panel.getBoundingClientRect();
      prev = h('div', { class: 'emoji-preview', style: { left: Math.max(4, Math.min(pr.width - 100, r.left - pr.left + r.width / 2 - 48)) + 'px', top: Math.max(4, r.top - pr.top - 104) + 'px' } }, animatedEmojiView(b.title, { loop: true }));
      panel.append(prev);
    }, 450);
  });
  body.addEventListener('mouseleave', hidePrev);
  body.addEventListener('scroll', hidePrev, { passive: true });
  body.addEventListener('mousedown', hidePrev);
  panel.addEventListener('mousedown', (e) => { if (!e.target.closest('.emoji-tones')) panel.querySelector('.emoji-tones')?.remove(); });
  body.addEventListener('scroll', () => panel?.querySelector('.emoji-tones')?.remove(), { passive: true });
  (opts.host || document.getElementById('chat')).append(panel);
  body.addEventListener('scroll', () => {
    const top = body.scrollTop + 4;
    let cur = 0;
    sections.forEach((s, i) => { if (s.offsetTop - body.offsetTop <= top) cur = i; });
    [...tabs.children].forEach((t, i) => t.classList.toggle('on', i === cur));
  });
  tabs.firstChild?.classList.add('on');
  setMode(mode);
}

function insert(input, em) {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.value = input.value.slice(0, start) + em + input.value.slice(end);
  const pos = start + em.length;
  input.focus();
  input.setSelectionRange(pos, pos);
  input.dispatchEvent(new Event('input'));
  recent = [em, ...recent.filter((x) => x !== em)].slice(0, 32);
  try { localStorage.setItem('libre.recentEmoji', JSON.stringify(recent)); } catch { /* нет места */ }
}
