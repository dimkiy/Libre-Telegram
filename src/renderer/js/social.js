// Раздел «Libre»: профиль, статусы, достижения, кланы и стены через сервер Libre Cloud.
// Порт PrizmaSocial / PrizmaStatusSheet / PrizmaClans / PrizmaClanSheet / PrizmaWall.
import { h, clear, toast, modal, contextMenu } from './util.js';
import { state, on, emit, userName, getUser } from './state.js';
import { avatar } from './chats.js';
import { icon } from './icons.js';

const api = (method, path, body) => window.libre.cloud.call(method, path, body);
const $ = (id) => document.getElementById(id);

export const ACH = {
  libre: ['Свой в Libre', 'Пользуется Libre', '🛡', '#5fae8b'],
  early: ['Ранний', 'С Libre с самого начала', '⏳', '#d99a2b'],
  dj: ['Диджей', 'Провёл эфиры «Слушать вместе»', '🎧', '#a35dc1'],
  listener: ['Слушатель', 'Подключался к эфирам друзей', '👥', '#b0607a'],
  nfc: ['Рукопожатие', 'Обменялся контактом, коснувшись телефонов', '🤝', '#4c7bd9'],
  meloman: ['Меломан', 'Собрал 30 треков в плейлистах', '♥', '#c8643b'],
  founder: ['Основатель клана', 'Основал клан', '🏰', '#6b7c93'],
  wall: ['Душа компании', 'Написал 10 записей на стенах', '💬', '#5fae8b'],
  popular: ['Популярный', '1000 просмотров профиля', '👁', '#4c7bd9'],
};
export const STATUS = [['В сети', 'online'], ['Нет на месте', 'idle'], ['Не беспокоить', 'dnd'], ['Невидимка', 'invisible']];
const ROLES = ['Участник', 'Офицер', 'Глава'];

let tab = 'clan';
let viewing = 0; // чей профиль открыт

export function initSocial() {
  $('social-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    if (b.dataset.tab === 'profile') { emit('user-info', state.me.id); return; }
    tab = b.dataset.tab; viewing = 0; render();
  });
  // профиль Libre теперь часть обычного профиля (панель информации)
  on('libre-profile', (uid) => emit('user-info', uid));
  on('view', (v) => { if (v === 'social') render(); });
}

function tabs() {
  $('social-tabs').querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab && !viewing));
}

async function render() {
  tabs();
  const box = clear($('social-body'));
  if (!(await window.libre.get('ui.cloudConnected'))) return renderConnect(box);
  box.append(h('div', { class: 'empty' }, 'Загрузка…'));
  try {
    if (tab === 'profile') { tab = 'clan'; tabs(); await renderClan(box); }
    else if (tab === 'clan') await renderClan(box);
    else if (tab === 'top') await renderTop(box);
  } catch (e) {
    clear(box).append(errorBox(e));
  }
}

function errorBox(e) {
  return h('div', { class: 'empty' },
    h('p', {}, e.status === 404 ? 'Этот человек не пользуется Libre.' : 'Не удалось связаться с Libre Cloud: ' + e.message),
    h('button', { class: 'btn small', onclick: render }, 'Повторить'));
}

function renderConnect(box) {
  box.append(h('div', { class: 'connect' },
    h('div', { class: 'big-logo' }, icon('sparkle', 64)),
    h('h2', {}, 'Libre Cloud'),
    h('p', { class: 'muted' }, 'Профиль Libre, статусы, достижения, кланы и стены хранятся на сервере Libre. Для входа Libre откроет мини-приложение бота Libre от вашего имени — так же, как Android-версия. Номер телефона и переписка на сервер не передаются.'),
    h('button', { class: 'btn primary', onclick: async (e) => {
      e.target.disabled = true;
      e.target.textContent = 'Подключение…';
      try {
        await api('GET', '/v1/profile/' + state.me.id).catch((er) => { if (er.status !== 404) throw er; });
        await window.libre.set('ui.cloudConnected', true);
        syncAchievements();
        toast('Libre Cloud подключён');
        render();
      } catch (er) {
        toast('Не удалось подключиться: ' + er.message, 'bad');
        e.target.disabled = false;
        e.target.textContent = 'Подключить';
      }
    } }, 'Подключить')));
}

// Достижения, которые считает клиент (meloman), — как PrizmaCloud.syncAchievements.
async function syncAchievements() {
  const pls = (await window.libre.get('music.playlists')) || [];
  const count = pls.reduce((s, p) => s + p.tracks.length, 0);
  const list = count >= 30 ? [{ id: 'meloman', desc: `${count} треков в плейлистах` }] : [];
  api('PUT', '/v1/achievements', { list }).catch(() => {});
}

// ---------- профиль ----------

async function renderProfile(box, uid) {
  const isMe = uid === state.me.id;
  const user = await getUser(uid);
  const p = await api('GET', '/v1/profile/' + uid);
  if (!isMe) api('POST', '/v1/view/' + uid).catch(() => {});
  clear(box);
  const banner = h('div', { class: 'banner' });
  if (p.banner?.url) {
    if (p.banner.video) banner.append(h('video', { src: p.banner.url + '?v=' + p.banner.ver, autoplay: true, loop: true, muted: true }));
    else banner.style.backgroundImage = `url("${p.banner.url}?v=${p.banner.ver}")`;
  }
  const st = p.status;
  box.append(
    h('div', { class: 'profile-card' },
      banner,
      h('div', { class: 'profile-main' },
        avatar(user, 84),
        h('div', {},
          h('h2', {}, userName(user), p.clan ? h('span', { class: 'clan-tag', style: { background: clanColor(p.clan.color) } }, p.clan.tag) : null),
          h('div', { class: 'muted' }, user?.usernames?.active_usernames?.[0] ? '@' + user.usernames.active_usernames[0] : ''),
          st ? h('div', { class: 'libre-st libre-s' + st.s }, '● ', STATUS[st.s][0], st.text ? ' · ' + st.text : '', st.until ? ' · до ' + new Date(st.until * 1000).toLocaleString('ru-RU', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) : '') : null),
        isMe ? h('button', { class: 'btn small', onclick: editStatus }, 'Статус') : h('button', { class: 'btn small ghost', onclick: () => td_openChat(uid) }, 'Написать')),
      h('div', { class: 'stats' },
        stat('в Libre с', new Date(p.since * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })),
        p.views != null ? stat('просмотры профиля', p.views.toLocaleString('ru-RU')) : null,
        p.clan ? stat('клан', p.clan.name) : null,
        p.playlist ? stat('плейлист', `${p.playlist.name} · ${p.playlist.count}`) : null)),
    h('h3', {}, 'Достижения'),
    h('div', { class: 'ach-grid' }, (p.ach || []).map((a) => {
      const [name, desc, ic, color] = ACH[a.id] || [a.id, '', '★', '#6b7c93'];
      return h('div', { class: 'ach', title: a.desc || desc, style: { '--ach': color } }, h('div', { class: 'ach-ic' }, ic), h('b', {}, name), h('div', { class: 'muted small' }, a.desc || desc));
    })),
    h('h3', {}, 'Стена'),
    await wallBlock(uid, isMe));
}

function td_openChat(uid) {
  window.libre.td({ _: 'createPrivateChat', user_id: uid, force: false }).then((c) => emit('open-chat', c.id)).catch((e) => toast(e.message, 'bad'));
}

function stat(label, value) {
  return h('div', { class: 'stat' }, h('b', {}, value), h('span', { class: 'muted small' }, label));
}

export function clanColor(c) {
  if (!c) return 'var(--accent)';
  const n = Number(c) >>> 0;
  return '#' + (n & 0xffffff).toString(16).padStart(6, '0');
}

export async function editStatus() {
  const r = await modal({
    title: 'Статус Libre',
    text: 'Его увидят пользователи Libre: цвет кружка у аватарки и подпись в профиле.',
    fields: [
      { name: 's', label: 'Статус', type: 'select', value: 0, options: STATUS.map(([n], i) => [i, n]) },
      { name: 'text', label: 'Подпись', placeholder: 'например, «на паре до 15:00»', max: 64 },
      { name: 'until', label: 'Сколько держать', type: 'select', value: 0, options: [[0, 'Пока не сменю'], [3600, '1 час'], [4 * 3600, '4 часа'], [86400, 'Сутки'], [7 * 86400, 'Неделю']] },
    ],
    ok: 'Сохранить',
  });
  if (!r) return;
  const until = Number(r.until) ? Math.floor(Date.now() / 1000) + Number(r.until) : 0;
  try {
    await api('PUT', '/v1/status', { s: Number(r.s), text: r.text, until });
    toast('Статус обновлён');
    emit('libre-status-changed');
  } catch (e) {
    toast(e.message, 'bad');
  }
}

// ---------- стена ----------

export async function wallBlock(owner, isMe) {
  const box = h('div', { class: 'wall' });
  let w;
  try {
    w = await api('GET', `/v1/wall/${owner}?mutual=${await isMutual(owner) ? 1 : 0}`);
  } catch (e) {
    return h('div', { class: 'muted' }, 'Стена недоступна: ' + e.message);
  }
  if (w.canPost) box.append(composer(owner));
  if (isMe) box.append(h('div', { class: 'wall-settings muted small' }, 'Кто может писать: ',
    h('select', { onchange: (e) => api('PUT', '/v1/wall-settings', { who: Number(e.target.value), hidden: w.hidden }).then(() => toast('Сохранено')) },
      [[0, 'все'], [1, 'взаимные контакты'], [2, 'никто']].map(([v, l]) => h('option', { value: v, selected: w.who === v }, l))),
    h('label', { class: 'inline' }, h('input', { type: 'checkbox', checked: w.hidden, onchange: (e) => api('PUT', '/v1/wall-settings', { who: w.who, hidden: e.target.checked }).then(() => toast('Сохранено')) }), ' скрыть стену')));
  if (!w.posts.length) box.append(h('div', { class: 'empty small' }, w.hidden && !isMe ? 'Стена скрыта' : 'Записей пока нет'));
  for (const p of w.posts) box.append(post(p, w, owner));
  return box;
}

async function isMutual(uid) {
  if (uid === state.me.id || uid < 0) return false;
  const u = await getUser(uid);
  return !!u?.is_mutual_contact;
}

function composer(owner) {
  const ta = h('textarea', { placeholder: owner === state.me.id ? 'Что у вас нового?' : 'Написать на стене…', rows: 2, maxlength: 2000 });
  return h('form', { class: 'wall-compose', onsubmit: async (e) => {
    e.preventDefault();
    const text = ta.value.trim();
    if (!text) return;
    try {
      await api('POST', '/v1/wall/' + owner, { text, name: userName(state.me), mutual: await isMutual(owner) });
      ta.value = '';
      render();
    } catch (er) {
      toast(er.message, 'bad');
    }
  } }, ta, h('button', { class: 'btn small primary' }, 'Опубликовать'));
}

function post(p, w, owner) {
  const likeBtn = h('button', { class: 'chip' + (p.liked ? ' on' : '') }, '♥ ', String(p.likes));
  likeBtn.addEventListener('click', async () => {
    try {
      const r = await api('POST', `/v1/post/${p.id}/like`);
      likeBtn.classList.toggle('on', r.liked);
      likeBtn.lastChild.textContent = String(r.likes);
    } catch (e) { toast(e.message, 'bad'); }
  });
  const comments = h('div', { class: 'comments' }, (p.last || []).map(comment));
  const el = h('div', { class: 'post' },
    h('div', { class: 'post-head' }, h('b', { class: 'click', onclick: () => emit('libre-profile', p.author) }, p.name || 'Пользователь Libre'), h('span', { class: 'muted small' }, ' · ' + new Date(p.date * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })),
      (p.author === state.me.id || owner === state.me.id || w.moderator) ? h('button', { class: 'icon-btn', onclick: (e) => contextMenu(e.clientX, e.clientY, [
        { label: 'Удалить запись', danger: true, action: async () => { await api('DELETE', '/v1/post/' + p.id).catch((er) => toast(er.message, 'bad')); el.remove(); } },
      ]) }, icon('more', 20)) : h('button', { class: 'icon-btn', title: 'Пожаловаться', onclick: async () => { if (await modal({ title: 'Пожаловаться на запись?', ok: 'Пожаловаться', danger: true })) api('POST', `/v1/post/${p.id}/report`).then(() => toast('Жалоба отправлена')); } }, '⚑')),
    h('div', { class: 'post-text' }, p.text),
    p.photo ? h('img', { class: 'post-photo', src: p.photo }) : null,
    h('div', { class: 'post-actions' }, likeBtn,
      h('button', { class: 'chip', onclick: () => openComments(p, comments, w) }, '💬 ', String(p.comments))),
    comments);
  return el;
}

function comment(c) {
  return h('div', { class: 'comment' }, h('b', {}, c.name || 'Пользователь'), ' ', c.text);
}

async function openComments(p, box, w) {
  try {
    const r = await api('GET', '/v1/post/' + p.id);
    clear(box).append(...r.comments.map(comment));
    if (w.canComment) {
      const inp = h('input', { placeholder: 'Комментарий…', maxlength: 500 });
      box.append(h('form', { class: 'comment-form', onsubmit: async (e) => {
        e.preventDefault();
        if (!inp.value.trim()) return;
        try {
          const c = await api('POST', `/v1/post/${p.id}/comments`, { text: inp.value.trim(), name: userName(state.me) });
          e.target.before(comment(c));
          inp.value = '';
        } catch (er) { toast(er.message, 'bad'); }
      } }, inp));
      inp.focus();
    }
  } catch (e) {
    toast(e.message, 'bad');
  }
}

// ---------- кланы ----------

async function renderClan(box) {
  const { clan } = await api('GET', '/v1/clan/my');
  clear(box);
  if (!clan) {
    box.append(h('div', { class: 'connect' },
      h('div', { class: 'big-logo' }, '🏰'),
      h('h2', {}, 'Вы не в клане'),
      h('p', { class: 'muted' }, 'Создайте свой клан или вступите по коду приглашения.'),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn primary', onclick: createClan }, 'Создать клан'),
        h('button', { class: 'btn', onclick: joinClan }, 'Вступить по коду'))));
    return;
  }
  const me = clan.myRole ?? 0;
  box.append(
    h('div', { class: 'clan-head', style: { '--clan': clanColor(clan.color) } },
      h('div', { class: 'clan-badge' }, clan.tag),
      h('div', {}, h('h2', {}, clan.name), h('div', { class: 'muted' }, `Уровень ${clan.level} · рейтинг ${clan.rating} · ${clan.members} участников`)),
      h('div', { class: 'row-btns' },
        me >= 1 ? h('button', { class: 'btn small', onclick: () => invite(clan) }, 'Пригласить') : null,
        me >= 2 ? h('button', { class: 'btn small ghost', onclick: () => editClan(clan) }, 'Изменить') : null,
        h('button', { class: 'btn small danger', onclick: () => leaveClan(clan, me) }, me >= 2 ? 'Распустить' : 'Выйти'))),
    h('h3', {}, 'Участники'),
    h('div', { class: 'members' }, clan.list.map((m) => h('div', { class: 'member' },
      h('b', { class: 'click', onclick: () => emit('libre-profile', m.user) }, m.name || 'id' + m.user),
      h('span', { class: 'muted small' }, ROLES[m.role]),
      me >= 1 && m.user !== state.me.id && m.role < me ? h('button', { class: 'icon-btn', onclick: (e) => contextMenu(e.clientX, e.clientY, [
        me >= 2 ? { label: m.role ? 'Сделать участником' : 'Сделать офицером', action: () => api('POST', `/v1/clan/${clan.id}/role`, { user: m.user, role: m.role ? 0 : 1 }).then(render, (er) => toast(er.message, 'bad')) } : null,
        { label: 'Исключить', danger: true, action: () => api('POST', `/v1/clan/${clan.id}/kick`, { user: m.user }).then(render, (er) => toast(er.message, 'bad')) },
      ]) }, icon('more', 20)) : null))),
    h('h3', {}, 'Стена клана'),
    await wallBlock(-clan.id, false));
}

async function createClan() {
  const r = await modal({ title: 'Новый клан', fields: [
    { name: 'name', label: 'Название (2–32 символа)', max: 32 },
    { name: 'tag', label: 'Тег (2–5 символов)', max: 5, placeholder: 'LBR' },
    { name: 'color', label: 'Цвет', type: 'color', value: '#8b7cf6' },
  ], ok: 'Создать' });
  if (!r) return;
  try {
    await api('POST', '/v1/clan', { name: r.name, tag: r.tag, color: (0xff000000 | parseInt(r.color.slice(1), 16)) >>> 0, my_name: userName(state.me) });
    toast('Клан создан');
    render();
  } catch (e) {
    toast({ 'tag taken': 'Тег уже занят', 'bad name or tag': 'Проверьте название и тег', 'already in a clan': 'Вы уже в клане' }[e.message] || e.message, 'bad');
  }
}

async function joinClan() {
  const r = await modal({ title: 'Вступить в клан', fields: [{ name: 'code', label: 'Код или ссылка приглашения' }], ok: 'Дальше' });
  if (!r?.code) return;
  const code = r.code.trim().split('/').pop();
  try {
    const c = await api('GET', '/v1/clan/code/' + encodeURIComponent(code));
    if (!(await modal({ title: `Вступить в «${c.name}» [${c.tag}]?`, text: `${c.members} участников · уровень ${c.level}`, ok: 'Вступить' }))) return;
    await api('POST', '/v1/clan/join', { code, my_name: userName(state.me) });
    toast('Добро пожаловать в клан!');
    render();
  } catch (e) {
    toast({ 'bad code': 'Код не найден', 'clan full': 'В клане нет мест', 'already in a clan': 'Вы уже в клане' }[e.message] || e.message, 'bad');
  }
}

async function invite(clan) {
  try {
    const r = await api('POST', `/v1/clan/${clan.id}/invite`);
    await navigator.clipboard.writeText(r.link);
    modal({ title: 'Приглашение в клан', text: `Ссылка скопирована. Код: ${r.code}\n${r.link}`, ok: 'Готово', cancel: null });
  } catch (e) {
    toast(e.message, 'bad');
  }
}

async function editClan(clan) {
  const r = await modal({ title: 'Клан', fields: [
    { name: 'name', label: 'Название', value: clan.name, max: 32 },
    { name: 'color', label: 'Цвет', type: 'color', value: clanColor(clan.color) },
  ] });
  if (!r) return;
  api('POST', `/v1/clan/${clan.id}/edit`, { name: r.name, color: (0xff000000 | parseInt(r.color.slice(1), 16)) >>> 0 }).then(render, (e) => toast(e.message, 'bad'));
}

async function leaveClan(clan, role) {
  const disband = role >= 2;
  if (!(await modal({ title: disband ? `Распустить «${clan.name}»?` : `Выйти из «${clan.name}»?`, text: disband ? 'Клан и его стена будут удалены для всех.' : '', ok: disband ? 'Распустить' : 'Выйти', danger: true }))) return;
  (disband ? api('DELETE', '/v1/clan/' + clan.id) : api('POST', '/v1/clan/leave')).then(render, (e) => toast(e.message, 'bad'));
}

async function renderTop(box) {
  const { clans } = await api('GET', '/v1/clans/top');
  clear(box).append(h('h3', {}, 'Топ кланов'),
    h('div', { class: 'members' }, clans.map((c, i) => h('div', { class: 'member' },
      h('span', { class: 'rank' }, i + 1),
      h('span', { class: 'clan-tag', style: { background: clanColor(c.color) } }, c.tag),
      h('b', {}, c.name),
      h('span', { class: 'muted small' }, `ур. ${c.level} · ${c.rating} · ${c.members} чел.`)))),
    clans.length ? '' : h('div', { class: 'empty' }, 'Кланов пока нет'));
}
