// Папки с чатами — создание, изменение, удаление и порядок прямо в Libre. Всё пишется в аккаунт Telegram,
// поэтому сразу появляется в официальном приложении на телефоне (и наоборот, через updateChatFolders).
import { h, clear, toast, modal } from './util.js';
import { td, state, on } from './state.js';
import { avatar } from './chats.js';
import { icon } from './icons.js';

const TYPES = [
  ['include_contacts', 'Контакты'], ['include_non_contacts', 'Не контакты'], ['include_groups', 'Группы'],
  ['include_channels', 'Каналы'], ['include_bots', 'Боты'],
];
const EXCLUDES = [['exclude_muted', 'Без звука'], ['exclude_read', 'Прочитанные'], ['exclude_archived', 'Архивные']];
const ICONS = ['', 'All', 'Unread', 'Unmuted', 'Bots', 'Channels', 'Groups', 'Private', 'Custom', 'Setup', 'Cat', 'Crown', 'Favorite', 'Flower', 'Game', 'Home', 'Love', 'Mask', 'Party', 'Sport', 'Study', 'Trade', 'Travel', 'Work', 'Airplane', 'Book', 'Light', 'Like', 'Money', 'Note', 'Palette'];

const titleOf = (f) => (f.name?.text?.text ?? f.title ?? 'Папка').trim() || 'Папка';
const chatTitle = (id) => state.chats.get(id)?.title || 'Чат';

export async function pageFolders(box) {
  const redraw = () => { if (box.isConnected) { clear(box); pageFolders(box); } };
  const off = on('updateChatFolders', () => { off?.(); redraw(); });
  const folders = window.__libreFolders || [];
  const move = async (i, d) => {
    const ids = folders.map((f) => f.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try { await td({ _: 'reorderChatFolders', chat_folder_ids: ids, main_chat_list_position: 0 }); } catch (e) { toast(e.message, 'bad'); }
  };
  const rows = folders.map((f, i) => h('div', { class: 'set-row folder-row' },
    h('span', { class: 'menu-ic' }, icon('folder', 22)),
    h('div', { class: 'grow', style: { cursor: 'pointer' }, onclick: () => editFolder(f.id) }, h('div', {}, titleOf(f)), h('div', { class: 'muted small' }, 'Нажмите, чтобы изменить')),
    h('button', { class: 'icon-btn', title: 'Выше', disabled: i === 0, onclick: () => move(i, -1) }, '▲'),
    h('button', { class: 'icon-btn', title: 'Ниже', disabled: i === folders.length - 1, onclick: () => move(i, 1) }, '▼'),
    h('button', { class: 'icon-btn', title: 'Удалить папку', onclick: async () => {
      if (!(await modal({ title: 'Удалить папку?', text: `«${titleOf(f)}» исчезнет и здесь, и в Telegram на телефоне. Сами чаты останутся.`, ok: 'Удалить' }))) return;
      try { await td({ _: 'deleteChatFolder', chat_folder_id: f.id, leave_chat_ids: [] }); toast('Папка удалена'); } catch (e) { toast(e.message, 'bad'); }
    } }, icon('delete', 20))));
  box.append(
    h('h3', {}, 'Мои папки'),
    h('div', { class: 'set-group' }, ...rows,
      h('button', { class: 'set-row menu-row', onclick: () => editFolder(0) }, h('span', { class: 'menu-ic' }, icon('add', 22)), h('span', { class: 'menu-label' }, 'Создать папку'))),
    h('p', { class: 'muted small set-hint' }, 'Папки хранятся в аккаунте Telegram: изменения сразу видны в официальном приложении. Чат можно добавить в папку и правым щелчком в списке чатов.'));
}

function emptyFolder() {
  return { _: 'chatFolder', name: { _: 'chatFolderName', text: { _: 'formattedText', text: '', entities: [] }, animate_custom_emoji: false }, icon: null, color_id: -1, is_shareable: false,
    pinned_chat_ids: [], included_chat_ids: [], excluded_chat_ids: [], exclude_muted: false, exclude_read: false, exclude_archived: false,
    include_contacts: false, include_non_contacts: false, include_bots: false, include_groups: false, include_channels: false };
}

export async function editFolder(id) {
  let f;
  try { f = id ? await td({ _: 'getChatFolder', chat_folder_id: id }) : emptyFolder(); } catch (e) { toast(e.message, 'bad'); return; }
  f = { ...emptyFolder(), ...f };
  const included = new Set(f.included_chat_ids);
  const excluded = new Set(f.excluded_chat_ids);
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(); } });
  const close = () => { back.remove(); document.removeEventListener('keydown', esc, true); };
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', esc, true);
  const name = h('input', { class: 'fe-name', maxlength: 12, placeholder: 'Название папки (до 12 символов)', value: f.name?.text?.text || '' });
  const iconSel = h('select', { class: 'fe-icon' }, ICONS.map((n) => h('option', { value: n, selected: (f.icon?.name || '') === n }, n || 'Значок: авто')));
  const flags = {};
  const check = (k, label) => { const cb = h('input', { type: 'checkbox', checked: !!f[k] }); flags[k] = cb; return h('label', { class: 'fe-check' }, cb, h('span', {}, label)); };
  const incBox = h('div', { class: 'fe-chips' });
  const excBox = h('div', { class: 'fe-chips' });
  const drawChips = () => {
    clear(incBox).append(...[...included].map((cid) => h('span', { class: 'fe-chip' }, chatTitle(cid), h('button', { title: 'Убрать', onclick: () => { included.delete(cid); drawChips(); } }, '×'))));
    clear(excBox).append(...[...excluded].map((cid) => h('span', { class: 'fe-chip' }, chatTitle(cid), h('button', { title: 'Убрать', onclick: () => { excluded.delete(cid); drawChips(); } }, '×'))));
    if (!included.size) incBox.append(h('span', { class: 'muted small' }, 'Нет'));
    if (!excluded.size) excBox.append(h('span', { class: 'muted small' }, 'Нет'));
  };
  drawChips();
  const save = async () => {
    const text = name.value.trim();
    if (!text) { toast('Введите название папки', 'bad'); name.focus(); return; }
    const folder = { ...f, _: 'chatFolder', name: { _: 'chatFolderName', text: { _: 'formattedText', text, entities: [] }, animate_custom_emoji: false },
      icon: iconSel.value ? { _: 'chatFolderIcon', name: iconSel.value } : null,
      included_chat_ids: [...included], excluded_chat_ids: [...excluded].filter((x) => !included.has(x)),
      pinned_chat_ids: (f.pinned_chat_ids || []).filter((x) => included.has(x)) };
    for (const [k, cb] of Object.entries(flags)) folder[k] = cb.checked;
    const anyType = TYPES.some(([k]) => folder[k]);
    if (!anyType && !folder.included_chat_ids.length) { toast('Добавьте в папку чаты или типы чатов', 'bad'); return; }
    try {
      if (id) await td({ _: 'editChatFolder', chat_folder_id: id, folder });
      else await td({ _: 'createChatFolder', folder });
      toast(id ? 'Папка сохранена' : 'Папка создана — она появится и в Telegram на телефоне');
      close();
    } catch (e) { toast(e.message, 'bad'); }
  };
  back.append(h('div', { class: 'modal folder-editor' },
    h('h2', {}, id ? 'Изменить папку' : 'Новая папка'),
    h('div', { class: 'fe-row' }, name, iconSel),
    h('div', { class: 'fe-sec' }, 'Типы чатов'), h('div', { class: 'fe-checks' }, TYPES.map(([k, l]) => check(k, l))),
    h('div', { class: 'fe-sec' }, 'Чаты в папке', h('button', { class: 'btn small ghost', onclick: () => pickChats(included, drawChips) }, '+ Добавить')), incBox,
    h('div', { class: 'fe-sec' }, 'Не показывать', h('button', { class: 'btn small ghost', onclick: () => pickChats(excluded, drawChips) }, '+ Исключить')), excBox,
    h('div', { class: 'fe-checks' }, EXCLUDES.map(([k, l]) => check(k, l))),
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn ghost', onclick: close }, 'Отмена'), h('button', { class: 'btn primary', onclick: save }, 'Сохранить'))));
  document.body.append(back);
  name.focus();
}

// выбор чатов с поиском (галочки)
function pickChats(set, done) {
  const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(); } });
  const close = () => { back.remove(); document.removeEventListener('keydown', esc, true); done(); };
  const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', esc, true);
  const search = h('input', { class: 'mp-search', placeholder: 'Поиск чатов' });
  const list = h('div', { class: 'fe-pick' });
  const all = [...state.chats.values()].filter((c) => c.positions?.length).sort((a, b) => {
    const o = (c) => BigInt(c.positions.find((p) => p.list._ === 'chatListMain')?.order || '0');
    return o(b) > o(a) ? 1 : -1;
  });
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    clear(list).append(...all.filter((c) => !q || (c.title || '').toLowerCase().includes(q)).slice(0, 200).map((c) => {
      const cb = h('input', { type: 'checkbox', checked: set.has(c.id), onchange: () => { if (cb.checked) set.add(c.id); else set.delete(c.id); } });
      return h('label', { class: 'fe-pick-row' }, cb, avatar(c, 32), h('span', {}, c.title || 'Чат'));
    }));
  };
  search.addEventListener('input', draw);
  draw();
  back.append(h('div', { class: 'modal folder-editor' }, h('h2', {}, 'Выберите чаты'), search, list,
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', onclick: close }, 'Готово'))));
  document.body.append(back);
  search.focus();
}

// правый щелчок по чату → «В папку»: добавить/убрать
export async function toggleChatInFolder(chatId, folderId, inFolder) {
  try {
    if (!inFolder) await td({ _: 'addChatToList', chat_id: chatId, chat_list: { _: 'chatListFolder', chat_folder_id: folderId } });
    else {
      const f = await td({ _: 'getChatFolder', chat_folder_id: folderId });
      f.included_chat_ids = f.included_chat_ids.filter((x) => x !== chatId);
      f.pinned_chat_ids = f.pinned_chat_ids.filter((x) => x !== chatId);
      if (!f.excluded_chat_ids.includes(chatId)) f.excluded_chat_ids.push(chatId);
      await td({ _: 'editChatFolder', chat_folder_id: folderId, folder: f });
    }
    toast(inFolder ? 'Убрано из папки' : 'Добавлено в папку');
  } catch (e) { toast(e.message, 'bad'); }
}
export { titleOf as folderTitleOf };
