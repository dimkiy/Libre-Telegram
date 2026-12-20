// Панель эмодзи у поля ввода, как в Telegram: недавние и категории, цветной набор Noto.
// Обычные эмодзи доступны всем; премиум-эмодзи отправлять без Telegram Premium сервер не даёт.
import { h, clear } from './util.js';
import { animatedEmojiView } from './sticker.js';
import { state } from './state.js';
import { stickersPane, gifsPane, premiumPane } from './mediapanel.js';

let mode = 'emoji';

const CATS = [
  ['Смайлы', '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 🫠 😉 😊 😇 🥰 😍 🤩 😘 😗 ☺️ 😚 😙 🥲 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🫢 🫣 🤫 🤔 🫡 🤐 🤨 😐 😑 😶 🫥 😏 😒 🙄 😬 😮‍💨 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🤧 🥵 🥶 🥴 😵 😵‍💫 🤯 🤠 🥳 🥸 😎 🤓 🧐 😕 🫤 😟 🙁 ☹️ 😮 😯 😲 😳 🥺 🥹 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 ☠️ 💩 🤡 👹 👺 👻 👽 👾 🤖 😺 😸 😹 😻 😼 😽 🙀 😿 😾'],
  ['Жесты', '👋 🤚 🖐️ ✋ 🖖 🫱 🫲 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 🖕 👇 ☝️ 🫵 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 ✍️ 💅 🤳 💪 🦾 🧠 👀 👁️ 👅 👄 🫦 👶 🧒 👦 👧 🧑 👱 👨 🧔 👩 🧓 👴 👵 🙍 🙎 🙅 🙆 💁 🙋 🧏 🙇 🤦 🤷 👮 🕵️ 💂 🥷 👷 🤴 👸 🤵 👰 🤰 🎅 🤶 🦸 🦹 🧙 🧚 🧛 🧜 🧝 🧞 🧟 💆 💇 🚶 🧍 🧎 🏃 💃 🕺 👯 🧖 🧗 🏇 ⛷️ 🏂 🏌️ 🏄 🚣 🏊 ⛹️ 🏋️ 🚴 🤸 🤼 🤽 🤾 🤹 🧘 🛀 🛌 👭 👫 👬 💏 💑 👪'],
  ['Сердца', '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 🩷 🩵 🩶 💔 ❤️‍🔥 ❤️‍🩹 ❣️ 💕 💞 💓 💗 💖 💘 💝 💟 ☮️ ✝️ ☪️ 🕉️ ☸️ ✡️ 🔯 🕎 ☯️ ☦️ 🛐 ⛎ ♈ ♉ ♊ ♋ ♌ ♍ ♎ ♏ ♐ ♑ ♒ ♓ 🆔 ⚛️ 💯 💢 💥 💫 💦 💨 🕳️ 💬 👁️‍🗨️ 🗨️ 🗯️ 💭 💤 ✅ ☑️ ✔️ ❌ ❎ ➕ ➖ ➗ ✖️ ♾️ ‼️ ⁉️ ❓ ❔ ❕ ❗ 〰️ ⚠️ 🚸 🔱 ⚜️ 🔰 ♻️ 🌐 💠 Ⓜ️ 🌀 🔴 🟠 🟡 🟢 🔵 🟣 🟤 ⚫ ⚪ 🟥 🟧 🟨 🟩 🟦 🟪 🟫 ⬛ ⬜ 🔶 🔷 🔸 🔹 🔺 🔻 💎 🔘 🔳 🔲'],
  ['Природа', '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐻‍❄️ 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐒 🐔 🐧 🐦 🐤 🐣 🐥 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🪱 🐛 🦋 🐌 🐞 🐜 🪰 🪲 🪳 🦟 🦗 🕷️ 🦂 🐢 🐍 🦎 🦖 🦕 🐙 🦑 🦐 🦞 🦀 🐡 🐠 🐟 🐬 🐳 🐋 🦈 🐊 🐅 🐆 🦓 🦍 🦧 🐘 🦛 🦏 🐪 🐫 🦒 🦘 🦬 🐃 🐂 🐄 🐎 🐖 🐏 🐑 🦙 🐐 🦌 🐕 🐩 🦮 🐈 🐈‍⬛ 🪶 🐓 🦃 🦤 🦚 🦜 🦢 🦩 🕊️ 🐇 🦝 🦨 🦡 🦫 🦦 🦥 🐁 🐀 🐿️ 🦔 🌵 🎄 🌲 🌳 🌴 🪵 🌱 🌿 ☘️ 🍀 🎍 🪴 🎋 🍃 🍂 🍁 🍄 🐚 🪨 🌾 💐 🌷 🌹 🥀 🌺 🌸 🌼 🌻 🌞 🌝 🌛 🌜 🌚 🌕 🌖 🌗 🌘 🌑 🌒 🌓 🌔 🌙 🌎 🌍 🌏 🪐 💫 ⭐ 🌟 ✨ ⚡ ☄️ 💥 🔥 🌪️ 🌈 ☀️ 🌤️ ⛅ 🌥️ ☁️ 🌦️ 🌧️ ⛈️ 🌩️ 🌨️ ❄️ ☃️ ⛄ 🌬️ 💨 💧 💦 ☔ ☂️ 🌊 🌫️'],
  ['Еда', '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍈 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🍆 🥑 🥦 🥬 🥒 🌶️ 🫑 🌽 🥕 🫒 🧄 🧅 🥔 🍠 🥐 🥯 🍞 🥖 🥨 🧀 🥚 🍳 🧈 🥞 🧇 🥓 🥩 🍗 🍖 🦴 🌭 🍔 🍟 🍕 🫓 🥪 🥙 🧆 🌮 🌯 🫔 🥗 🥘 🫕 🥫 🍝 🍜 🍲 🍛 🍣 🍱 🥟 🦪 🍤 🍙 🍚 🍘 🍥 🥠 🥮 🍢 🍡 🍧 🍨 🍦 🥧 🧁 🍰 🎂 🍮 🍭 🍬 🍫 🍿 🍩 🍪 🌰 🥜 🍯 🥛 🍼 🫖 ☕ 🍵 🧃 🥤 🧋 🍶 🍺 🍻 🥂 🍷 🥃 🍸 🍹 🧉 🍾 🧊 🥄 🍴 🍽️ 🥣 🥡 🥢 🧂'],
  ['Занятия', '⚽ 🏀 🏈 ⚾ 🥎 🎾 🏐 🏉 🥏 🎱 🪀 🏓 🏸 🏒 🏑 🥍 🏏 🪃 🥅 ⛳ 🪁 🏹 🎣 🤿 🥊 🥋 🎽 🛹 🛼 🛷 ⛸️ 🥌 🎿 🏆 🥇 🥈 🥉 🏅 🎖️ 🏵️ 🎗️ 🎫 🎟️ 🎪 🤹 🎭 🩰 🎨 🎬 🎤 🎧 🎼 🎹 🥁 🪘 🎷 🎺 🪗 🎸 🪕 🎻 🎲 ♟️ 🎯 🎳 🎮 🎰 🧩 🎉 🎊 🎈 🎁 🎀 🪅 🪆 🎃 🎆 🎇 🧨 🎐 🎑 🧧'],
  ['Предметы', '⌚ 📱 📲 💻 ⌨️ 🖥️ 🖨️ 🖱️ 🕹️ 💽 💾 💿 📀 📼 📷 📸 📹 🎥 📽️ 🎞️ 📞 ☎️ 📟 📠 📺 📻 🎙️ 🎚️ 🎛️ 🧭 ⏱️ ⏲️ ⏰ 🕰️ ⌛ ⏳ 📡 🔋 🔌 💡 🔦 🕯️ 🧯 🛢️ 💸 💵 💴 💶 💷 🪙 💰 💳 💎 ⚖️ 🧰 🔧 🔨 ⚒️ 🛠️ ⛏️ 🔩 ⚙️ 🧱 ⛓️ 🧲 🔫 💣 🧨 🪓 🔪 🗡️ ⚔️ 🛡️ 🚬 ⚰️ 🔮 📿 🧿 💈 ⚗️ 🔭 🔬 🩹 🩺 💊 💉 🩸 🧬 🦠 🧫 🧪 🌡️ 🧹 🧺 🧻 🚽 🚿 🛁 🧼 🪥 🪒 🧽 🧴 🛎️ 🔑 🗝️ 🚪 🪑 🛋️ 🛏️ 🧸 🖼️ 🛍️ 🛒 🎁 🎈 ✉️ 📩 📨 📧 💌 📥 📤 📦 🏷️ 📪 📫 📬 📭 📮 📜 📃 📄 📑 🧾 📊 📈 📉 🗒️ 🗓️ 📆 📅 🗑️ 📇 🗃️ 🗳️ 🗄️ 📋 📁 📂 🗂️ 🗞️ 📰 📓 📔 📒 📕 📗 📘 📙 📚 📖 🔖 🧷 🔗 📎 🖇️ 📐 📏 🧮 📌 📍 ✂️ 🖊️ 🖋️ ✒️ 🖌️ 🖍️ 📝 ✏️ 🔍 🔎 🔏 🔐 🔒 🔓'],
  ['Транспорт', '🚗 🚕 🚙 🚌 🚎 🏎️ 🚓 🚑 🚒 🚐 🛻 🚚 🚛 🚜 🦯 🦽 🦼 🛴 🚲 🛵 🏍️ 🛺 🚨 🚔 🚍 🚘 🚖 🚡 🚠 🚟 🚃 🚋 🚞 🚝 🚄 🚅 🚈 🚂 🚆 🚇 🚊 🚉 ✈️ 🛫 🛬 🛩️ 💺 🛰️ 🚀 🛸 🚁 🛶 ⛵ 🚤 🛥️ 🛳️ ⛴️ 🚢 ⚓ 🪝 ⛽ 🚧 🚦 🚥 🚏 🗺️ 🗿 🗽 🗼 🏰 🏯 🏟️ 🎡 🎢 🎠 ⛲ ⛱️ 🏖️ 🏝️ 🏜️ 🌋 ⛰️ 🏔️ 🗻 🏕️ ⛺ 🏠 🏡 🏘️ 🏚️ 🏗️ 🏭 🏢 🏬 🏣 🏤 🏥 🏦 🏨 🏪 🏫 🏩 💒 🏛️ ⛪ 🕌 🕍 🛕 🕋 ⛩️ 🛤️ 🛣️ 🗾 🎑 🏞️ 🌅 🌄 🌠 🎇 🎆 🌇 🌆 🏙️ 🌃 🌌 🌉 🌁'],
  ['Флаги', '🏁 🚩 🎌 🏴 🏳️ 🏳️‍🌈 🏴‍☠️ 🇷🇺 🇺🇦 🇧🇾 🇰🇿 🇺🇿 🇰🇬 🇹🇯 🇦🇲 🇦🇿 🇬🇪 🇲🇩 🇱🇻 🇱🇹 🇪🇪 🇺🇸 🇬🇧 🇩🇪 🇫🇷 🇮🇹 🇪🇸 🇵🇹 🇳🇱 🇧🇪 🇨🇭 🇦🇹 🇵🇱 🇨🇿 🇸🇰 🇭🇺 🇷🇴 🇧🇬 🇷🇸 🇭🇷 🇬🇷 🇹🇷 🇮🇱 🇦🇪 🇸🇦 🇪🇬 🇮🇳 🇨🇳 🇯🇵 🇰🇷 🇹🇭 🇻🇳 🇮🇩 🇦🇺 🇨🇦 🇲🇽 🇧🇷 🇦🇷 🇨🇱 🇫🇮 🇸🇪 🇳🇴 🇩🇰 🇮🇸 🇮🇪'],
];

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
  const body = h('div', { class: 'emoji-body' });
  const tabs = h('div', { class: 'emoji-tabs' });
  const sections = [];
  const all = recent.length ? [['Недавние', recent.join(' ')], ...CATS] : CATS;
  for (const [name, list] of all) {
    const sec = h('div', { class: 'emoji-sec' }, h('div', { class: 'emoji-title' }, name),
      h('div', { class: 'emoji-grid' }, list.split(' ').filter(Boolean).map((em) => h('button', { class: 'emoji-btn', title: em, onclick: () => insert(input, em) }, em))));
    sections.push(sec);
    body.append(sec);
    tabs.append(h('button', { class: 'emoji-tab', title: name, onclick: () => sec.scrollIntoView({ block: 'start' }) }, list.split(' ')[0]));
  }
  // переключатель внизу, как в Telegram: Эмодзи · Стикеры · GIF
  const pane = h('div', { class: 'mp-pane', hidden: true });
  const modes = h('div', { class: 'mp-modes' });
  const setMode = (m) => {
    mode = m;
    [...modes.children].forEach((b) => b.classList.toggle('on', b.dataset.m === m));
    tabs.hidden = body.hidden = m !== 'emoji';
    pane.hidden = m === 'emoji';
    if (m === 'stickers') stickersPane(pane, close, opts.send);
    else if (m === 'gif') gifsPane(pane, close, opts.send, opts.chatOf);
    else if (m === 'premium') premiumPane(pane, close, input);
    else clear(pane);
  };
  for (const [m, label] of [['emoji', 'Эмодзи'], ['premium', 'Премиум'], ['stickers', 'Стикеры'], ['gif', 'GIF']]) modes.append(h('button', { 'data-m': m, onclick: () => setMode(m) }, label));
  panel = h('div', { class: 'emoji-panel' }, tabs, body, pane, modes);
  // наведение на эмодзи — его анимированная версия, как превью в Telegram
  let prevT = 0, prev = null;
  const hidePrev = () => { clearTimeout(prevT); prev?.remove(); prev = null; };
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
