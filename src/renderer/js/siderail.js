// Боковая полоса значков слева от списка чатов (включается вместе со «Стеклом» или отдельно).
import { h, toast } from './util.js';
import { state, on, emit, setSetting } from './state.js';
import { icon } from './icons.js';

const GHOST = ['hideOnline', 'hideTyping', 'invisibleRead'];
const ghostOn = () => GHOST.every((k) => state.settings[k]);
let rail = null;

const go = (view) => { document.querySelector('#pane .info-panel .icon-btn')?.click(); document.body.classList.toggle('has-chat', view !== 'chats'); emit('view', view); };
const page = (name) => { document.body.classList.add('has-chat'); emit('view', 'settings'); emit('settings-open', name); };

export function initSideRail() {
  const b = (id, ic, title, fn) => h('button', { 'data-id': id, title, 'aria-label': title, onclick: fn }, icon(ic, 24));
  rail = h('nav', { id: 'siderail', 'aria-label': 'Быстрые разделы' },
    h('button', { class: 'sr-logo', title: 'Меню', 'aria-label': 'Меню', onclick: () => document.getElementById('menu-btn').click() }, h('img', { src: 'icon.png', alt: '' })),
    b('chats', 'chat', 'Чаты', () => { import('./feed.js').then((f) => f.closeFeed()); go('chats'); }),
    b('feed', 'feed', 'Лента каналов', () => { go('chats'); document.body.classList.add('has-chat'); import('./feed.js').then((f) => f.openFeed()); }),
    b('music', 'music', 'Музыка', () => go('music')),
    b('search', 'search', 'Поиск (Ctrl+K)', () => { go('chats'); document.getElementById('chat-search').focus(); }),
    b('saved', 'bookmark', 'Избранное', () => emit('open-chat', state.me.id)),
    b('ghost', 'eye', 'Невидимка', async () => {
      const v = !ghostOn();
      for (const k of GHOST) await setSetting(k, v);
      if (v && state.settings.alwaysOnline) await setSetting('alwaysOnline', false);
      toast(v ? 'Невидимка включена: без онлайна, «печатает» и прочтений' : 'Невидимка выключена');
    }),
    b('plugins', 'select', 'Плагины', () => page('plugins')),
    b('settings', 'settings', 'Настройки', () => go('settings')),
    h('span', { class: 'sr-gap' }),
    b('wall', 'sparkle', 'Обои', () => import('./wallpaper.js').then((w) => w.openWallpaperPicker(0))));
  document.getElementById('sidebar').prepend(rail);
  on('settings', ({ k }) => { if (GHOST.includes(k)) sync(); });
  on('view', sync);
  new MutationObserver(sync).observe(document.getElementById('pane'), { childList: true });
  sync();
}
function sync() {
  requestAnimationFrame(() => {
    const cur = document.querySelector('#pane .feed-pane') ? 'feed' : ['music', 'settings', 'chats'].find((v) => !document.getElementById('view-' + v).hidden);
    for (const b of rail.querySelectorAll('[data-id]')) b.classList.toggle('on', b.dataset.id === cur || (b.dataset.id === 'ghost' && ghostOn()));
  });
}
