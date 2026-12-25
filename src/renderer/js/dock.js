// Нижняя панель вкладок (порт MainTabsLayout и GlassTabView): стеклянная «пилюля», подпись только у открытой вкладки.
import { state, emit, on } from './state.js';
import { avatar } from './chats.js';
import { TABS } from '../design/android.js';
import { playClip } from './tgs.js';

const anims = {};
let dock = null;

// какая вкладка открыта — смотрим на то, что сейчас на экране
function current() {
  if (document.querySelector('#pane .feed-pane')) return 'feed';
  if (document.querySelector('#pane .info-panel')?.dataset.user === String(state.me?.id)) return 'profile';
  if (!document.getElementById('view-settings').hidden) return 'settings';
  if (!document.getElementById('view-chats').hidden) return 'chats';
  return '';
}

function sync() {
  const cur = current();
  for (const b of dock.children) {
    const sel = b.dataset.tab === cur;
    const was = b.classList.contains('on');
    b.classList.toggle('on', sel);
    if (was !== sel) { const a = anims[b.dataset.tab]; a?.recolor(); if (sel) a?.goToAndPlay(); }
    b.setAttribute('aria-current', sel ? 'page' : 'false');
  }
}

function drawMe() {
  const me = state.me && (state.users.get(state.me.id) || state.me);
  if (me) dock.querySelector('.dock-me').replaceChildren(avatar(me, 22));
}

export function initDock() {
  dock = document.getElementById('dock');
  for (const el of dock.querySelectorAll('[data-lottie]')) {
    anims[el.closest('button').dataset.tab] = playClip(el, 'tab-' + el.dataset.lottie, () => TABS[el.dataset.lottie], { loop: false, autoplay: false, tint: true, at: 'end' });
  }
  dock.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]')?.dataset.tab;
    if (!t) return;
    if (t === 'profile') { emit('user-info', state.me.id); return; }
    document.querySelector('#pane .info-panel .icon-btn')?.click();
    document.body.classList.toggle('has-chat', t !== 'chats');
    if (t === 'feed') { emit('view', 'chats'); import('./feed.js').then((f) => f.openFeed()); return; }
    if (t === 'chats') import('./feed.js').then((f) => f.closeFeed());
    emit('view', t);
  });
  on('ready', drawMe);
  on('user', (u) => { if (u.id === state.me?.id) drawMe(); });
  // разделы открываются и закрываются из разных мест (меню, Esc, кнопка «назад») — следим за самой областью
  new MutationObserver(sync).observe(document.getElementById('pane'), { childList: true, subtree: false });
  for (const s of document.querySelectorAll('#pane > .view')) new MutationObserver(sync).observe(s, { attributes: true, attributeFilter: ['hidden'] });
  sync();
}
