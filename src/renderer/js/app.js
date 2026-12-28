// Точка входа окна Libre.
import { toast } from './util.js';
import { td, state, on, emit, handleUpdate, loadSettings, setSetting } from './state.js';
import { showSetup, renderAuth, authConnection, showStartError } from './auth.js';
import { initChats, loadList } from './chats.js';
import { initChat } from './chat.js';
import { initMusic, refreshMusic } from './music.js';
import { initSocial } from './social.js';
import { renderSettings, initSettings } from './settings.js';
import { hydrateIcons } from './icons.js';
import { initNotifications } from './notify.js';
import { initSnow } from './snow.js';
import { initEmoji } from './emoji.js';
import { initEmojify } from './emojify.js';
import { initInfo } from './info.js';
import { initGifts } from './gifts.js';
import { initWallpaper } from './wallpaper.js';
import { initComments } from './comments.js';
import { initLook, setTheme, isNight, applyAppIcon } from './look.js';
import { initWallet, starsText } from './wallet.js';
import { initStories } from './stories.js';
import { initTogether } from './together.js';
import { initMentions } from './mentions.js';
import { initDock } from './dock.js';
import { avatar, badges } from './chats.js';
import { h, clear } from './util.js';
import { userName } from './state.js';
import { PANE, EMBEDDED } from './features.js';
import { initPane, openPaneChat } from './pane.js';
import { initIsland } from './island.js';
import { initMediaBar } from './mediabar.js';
import { initPlugins } from './userplugins.js';
import { initSideRail } from './siderail.js';
import { initSplit } from './split.js';
import { loadThemes } from './usertheme.js';
import { player } from './player.js';
import { initMotion, slideIn } from './motion.js';
import { initHints, glassNotice } from './hints.js';

const $ = (id) => document.getElementById(id);
let view = 'chats';
let ready = false;

const VIEWS = ['chats', 'music', 'social', 'settings'];
function setView(v) {
  const from = view;
  view = v;
  document.body.classList.toggle('on-libre', v !== 'chats');
  document.querySelectorAll('#rail [data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  closeDrawer();
  for (const name of VIEWS) $('view-' + name).hidden = name !== v;
  if (from !== v) slideIn($('view-' + v), Math.sign(VIEWS.indexOf(v) - VIEWS.indexOf(from)));
  if (v === 'music') refreshMusic();
  if (v === 'settings') renderSettings();
}

// ---------- боковое меню, как в Telegram Desktop ----------
function openDrawer() {
  const me = state.me ? (state.users.get(state.me.id) || state.me) : null;
  clear($('drawer-head')).append(
    h('div', { class: 'dh-row' }, avatar(me, 56),
      h('button', { class: 'icon-btn dh-night', title: 'Ночной режим', onclick: toggleNight }, h('span', { 'data-icon': 'moon' }))),
    h('div', { class: 'dh-name' }, me ? userName(me) : '', me ? badges(me, null) : null),
    h('div', { class: 'dh-phone muted' }, state.settings.streamer || !me?.phone_number ? '' : '+' + me.phone_number));
  hydrateIcons($('drawer-head'));
  $('drawer-stars').textContent = '⭐ ' + starsText();
  $('night-toggle').checked = isNight();
  $('drawer').hidden = false;
  $('drawer-back').hidden = false;
  requestAnimationFrame(() => document.body.classList.add('drawer-open'));
}
function closeDrawer() {
  document.body.classList.remove('drawer-open');
  $('drawer').hidden = true;
  $('drawer-back').hidden = true;
}
async function toggleNight() {
  const t = state.settings.theme || 'night';
  const map = { tg: 'tg-light', 'tg-light': 'tg', night: 'day', amoled: 'day', day: 'night', darkblue: 'blue', blue: 'darkblue', arctic: 'darkblue' };
  await setTheme(map[t] || 'night');
  $('night-toggle').checked = isNight();
}

async function onAuth(st) {
  state.auth = st;
  renderAuth(st);
  if (st._ === 'authorizationStateReady' && !ready) {
    ready = true;
    state.me = await td({ _: 'getMe' });
    state.users.set(state.me.id, state.me);
    $('app').hidden = false;
    if (PANE) { emit('ready', state.me); openPaneChat(); return; }
    loadList({ _: 'chatListMain' });
    emit('ready', state.me);
    setTimeout(() => glassNotice().catch(() => {}), 1200);
  }
  if (st._ === 'authorizationStateClosed' || st._ === 'authorizationStateLoggingOut') {
    ready = false;
    $('app').hidden = true;
  }
}

async function main() {
  initEmojify();
  await loadSettings();
  await loadThemes().catch(() => {});
  window.libre.onUpdate((u) => {
    handleUpdate(u);
    if (u._ === 'updateAuthorizationState') onAuth(u.authorization_state);
    if (u._ === 'updateConnectionState') authConnection(u.state);
  });
  window.libre.onProxyChanged(() => emit('proxy-changed'));
  window.libre.onError((m) => toast(m, 'bad'));
  // настройку поменяли в другом окне Libre
  window.libre.onStored(({ k, v }) => {
    if (k === 'settings') return;
    const m = /^settings\.(\w+)$/.exec(k);
    if (m) { state.settings[m[1]] = v; emit('settings', { k: m[1], v }); }
    if (k === 'ui.themes') loadThemes().then(() => emit('settings', { k: 'userTheme' }));
  });
  window.libre.onFocus((f) => document.body.classList.toggle('blurred', !f && !!state.settings.screenBlur));

  // 0.7: оформление Libre для Android. Один раз переводим прежние темы на темы Android; темы Telegram Desktop остались в списке
  const THEME_OF = { dark: 'night', light: 'day' };
  if (!PANE && !(await window.libre.get('ui.themeAndroid'))) {
    const t = state.settings.theme;
    await setTheme({ ...THEME_OF, tg: 'night', 'tg-light': 'day' }[t] || t || 'night');
    if (state.settings.look?.radius === 16) await setSetting('look', { ...state.settings.look, radius: 17 });
    await window.libre.set('ui.themeAndroid', true);
  } else if (THEME_OF[state.settings.theme]) await setTheme(THEME_OF[state.settings.theme]); // пришла из старой облачной копии
  initLook();
  hydrateIcons();
  if (PANE) return startPane();
  const openSearch = () => { if (view !== 'chats') emit('view', 'chats'); $('chat-search').focus(); $('chat-search').select(); };
  const closeSearch = () => {
    const s = $('chat-search');
    if (s.value) { s.value = ''; s.dispatchEvent(new Event('input')); }
    s.blur();
  };
  $('search-toggle').addEventListener('click', openSearch);
  $('search-close').addEventListener('click', closeSearch);
  $('chat-search').addEventListener('input', () => { $('search-close').hidden = !$('chat-search').value; });
  $('chat-search').addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSearch(); });
  $('menu-btn').addEventListener('click', openDrawer);
  $('drawer-back').addEventListener('click', closeDrawer);
  $('night-toggle').addEventListener('change', toggleNight);
  document.querySelectorAll('.page-back').forEach((b) => b.addEventListener('click', () => { document.body.classList.remove('has-chat'); emit('view', 'chats'); }));
  window.libre.info().then((i) => { $('drawer-ver').textContent = i.version; });

  initNotifications();
  initChats();
  initDock();
  initChat();
  initMusic();
  initTogether();
  initSocial();
  initSnow();
  initEmoji();
  initMentions();
  initSettings();
  initInfo();
  initGifts();
  initComments();
  initWallpaper();
  initIsland();
  initMediaBar();
  initPlugins();
  initSideRail();
  initSplit();
  initMotion();
  initHints();
  // окна чатов просят включить трек или открыть раздел здесь
  window.libre.onRelay(({ type, detail }) => {
    if (type === 'play') { const t = detail.queue?.[detail.index]; if (t && player.current?.chatId === t.chatId && player.current?.msgId === t.msgId) player.toggle(); else player.play(detail.queue || [], detail.index); }
    else if (type === 'enqueue') player.enqueue(detail.track, detail.next);
    else { document.body.classList.add('has-chat'); emit(type, detail); }
  });
  initWallet();
  initStories();
  applyAppIcon().catch(() => {});
  window.libre.onTrim(() => { import('./sticker.js').then((m) => m.trimStickers()); window.libre.clearWebCache(); });

  $('rail').addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (a) {
      closeDrawer();
      const act = a.dataset.act;
      if (act === 'profile') emit('user-info', state.me.id);
      else if (act === 'saved') emit('open-chat', state.me.id);
      else if (act === 'feed') { emit('view', 'chats'); import('./feed.js').then((f) => f.openFeed()); }
      else { document.body.classList.add('has-chat'); emit('view', 'settings'); emit('settings-open', act); }
      return;
    }
    const b = e.target.closest('[data-view]');
    if (!b) return;
    // узкое окно: «Чаты» показывает список, остальные вкладки — раздел справа
    document.body.classList.toggle('has-chat', b.dataset.view !== 'chats');
    emit('view', b.dataset.view);
  });
  on('view', (v) => { if (v !== view) setView(v); });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'k') { e.preventDefault(); openSearch(); }
    if (e.key === 'Escape' && document.body.classList.contains('drawer-open')) closeDrawer();
    if (e.ctrlKey && e.key === ',') { e.preventDefault(); emit('view', 'settings'); }
    if (e.key === 'MediaPlayPause') import('./player.js').then(({ player }) => player.toggle());
  });

  const info = await window.libre.info();
  if (!info.hasCreds) showSetup();
  await connect();
  setView('chats');
}

async function connect() {
  let r;
  // движок не запустился (например, не загрузилась tdjson.dll) — говорим об этом, а не оставляем пустое окно
  try { r = await window.libre.start(); } catch (e) { showStartError(e.message); return; }
  if (r.conn) authConnection(r.conn);
  // TDLib уже работает (окно перезагрузили или это второй чат) — забираем то, что он прислал раньше
  if (r.auth?._ === 'authorizationStateReady') {
    const s = await td({ _: 'getCurrentState' }).catch(() => null);
    for (const u of s?.updates || []) if (u._ !== 'updateAuthorizationState') handleUpdate(u);
  }
  if (r.auth) await onAuth(r.auth);
}

// вторая половина экрана или отдельное окно: только переписка и профиль
async function startPane() {
  initPane();
  initMotion();
  initChat();
  initEmoji();
  initMentions();
  initInfo();
  initGifts();
  initComments();
  initWallpaper();
  initSnow();
  window.libre.onTrim(() => { import('./sticker.js').then((m) => m.trimStickers()); window.libre.clearWebCache(); });
  await connect();
  on('chat', (c) => { if (!EMBEDDED && c.id === window.__libreOpenChat) document.title = c.title; });
  on('chat-opened', (id) => { const c = state.chats.get(id); if (!EMBEDDED && c) { document.title = c.title; document.querySelector('#titlebar span').textContent = c.title; } });
  const c = state.chats.get(PANE);
  if (!EMBEDDED && c) { document.title = c.title; document.querySelector('#titlebar span').textContent = c.title; }
}

main().catch((e) => {
  console.error(e);
  toast('Ошибка запуска: ' + e.message, 'bad');
});

// страховка: окно целиком никогда не прокручивается (иначе интерфейс уезжает под полосу окна)
const pinPage = () => { if (document.documentElement.scrollTop || document.body.scrollTop) { document.documentElement.scrollTop = 0; document.body.scrollTop = 0; } };
document.addEventListener('scroll', (e) => { if (e.target === document || e.target === document.body) pinPage(); }, true);

// журнал ошибок интерфейса (последние 50) — для проверок и «Сообщить об ошибке»
window.__libreErrors = [];
const noteErr = (msg) => { window.__libreErrors.push(String(msg).slice(0, 300)); if (window.__libreErrors.length > 50) window.__libreErrors.shift(); };
window.addEventListener('error', (e) => noteErr((e.message || 'error') + ' @ ' + (e.filename || '').split('/').pop() + ':' + e.lineno));
window.addEventListener('unhandledrejection', (e) => noteErr('promise: ' + (e.reason?.message || e.reason)));
