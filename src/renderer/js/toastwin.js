// Окошко уведомлений Libre (как всплывающие уведомления Telegram Desktop): справа внизу, до трёх штук,
// с аватаркой, кнопками «Ответить» и «Прочитать». Само скрывается через несколько секунд.
const stack = document.getElementById('stack');
const live = new Map(); // id -> {el, timer}
const MAX = 3;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function fit() {
  requestAnimationFrame(() => window.toastApi.size(Math.ceil(stack.getBoundingClientRect().height)));
}

function remove(id, tell = true) {
  const it = live.get(id);
  if (!it) return;
  live.delete(id);
  clearTimeout(it.timer);
  it.el.classList.add('out');
  setTimeout(() => { it.el.remove(); fit(); if (tell && !live.size) window.toastApi.click(0, 'empty'); }, 180);
}

function arm(id, ms) {
  const it = live.get(id);
  if (!it) return;
  clearTimeout(it.timer);
  it.timer = setTimeout(() => remove(id), ms);
}

window.toastApi.onShow((n) => {
  // повтор из того же чата заменяет прошлое уведомление, как в Telegram
  for (const [id, it] of live) if (it.chat === n.chatId) remove(id, false);
  while (live.size >= MAX) remove(live.keys().next().value, false);
  const box = el('div', 'n' + (n.light ? ' light' : ''));
  let av;
  if (n.photo) { av = el('img', 'av'); av.src = n.photo; av.onerror = () => av.replaceWith(letter()); } else av = letter();
  function letter() { const a = el('div', 'av', n.initials || '?'); a.style.background = n.color || '#5288c1'; return a; }
  const body = el('div', 'body');
  body.append(el('div', 'title', n.title), el('div', 'text', n.text));
  if (n.canReply) {
    const acts = el('div', 'acts');
    const rep = el('button', '', 'Ответить');
    const read = el('button', '', 'Прочитать');
    rep.onclick = (e) => {
      e.stopPropagation();
      acts.replaceWith(replyBox());
    };
    read.onclick = (e) => { e.stopPropagation(); window.toastApi.click(n.id, 'read'); remove(n.id); };
    acts.append(rep, read);
    body.append(acts);
  }
  function replyBox() {
    const row = el('div', 'reply');
    const inp = el('input');
    inp.placeholder = 'Ваш ответ…';
    inp.maxLength = 4096;
    const send = el('button', '', '➤');
    send.className = 'x';
    send.style.position = 'static';
    const go = () => { const t = inp.value.trim(); if (!t) return; window.toastApi.click(n.id, 'reply', t); remove(n.id); };
    send.onclick = (e) => { e.stopPropagation(); go(); };
    inp.onclick = (e) => e.stopPropagation();
    inp.onkeydown = (e) => { if (e.key === 'Enter') go(); if (e.key === 'Escape') remove(n.id); };
    row.append(inp, send);
    clearTimeout(live.get(n.id)?.timer); // пока пишут ответ — не прячем
    window.toastApi.click(n.id, 'focus');
    setTimeout(() => inp.focus(), 30);
    fit();
    return row;
  }
  const x = el('button', 'x', '✕');
  x.title = 'Закрыть';
  x.onclick = (e) => { e.stopPropagation(); remove(n.id); };
  box.append(av, body, x);
  box.onclick = () => { window.toastApi.click(n.id, 'open'); remove(n.id); };
  box.onmouseenter = () => clearTimeout(live.get(n.id)?.timer);
  box.onmouseleave = () => { if (!box.querySelector('.reply')) arm(n.id, 3000); };
  stack.append(box);
  live.set(n.id, { el: box, chat: n.chatId, timer: 0 });
  arm(n.id, n.timeout || 6000);
  fit();
});

window.toastApi.onRemove((ids) => { for (const id of ids) remove(id); });
