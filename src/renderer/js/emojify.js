// Цветные эмодзи Noto (как в Telegram на Android) по всему окну.
// Эмодзи в тексте заменяются картинкой, а сам символ остаётся внутри невидимым —
// поэтому выделение и копирование работают как с обычным текстом.
import MAP from '../emoji/map.js';

// Полные последовательности (флаги, семьи, оттенки кожи, 1️⃣) или одиночный значок без FE0F (❤, ☺).
const RE = /\p{RGI_Emoji}|\p{Extended_Pictographic}️?/gv;
const SKIP = new Set(['TEXTAREA', 'INPUT', 'SCRIPT', 'STYLE', 'SELECT', 'OPTION', 'CODE', 'PRE', 'svg', 'TITLE']);
const key = (s) => s.replace(/️/g, '');

function fileFor(seq) {
  const f = MAP[key(seq)];
  if (!f) return null;
  // значки до U+2600 (©, ®, ™, стрелки) без FE0F в тексте оставляем буквами, как Telegram
  if (!seq.includes('️') && [...seq].length === 1 && seq.codePointAt(0) < 0x2600 && !/\p{Emoji_Presentation}/u.test(seq)) return null;
  return f;
}

export function emojiNode(seq) {
  const f = fileFor(seq);
  if (!f) return document.createTextNode(seq);
  const el = document.createElement('span');
  el.className = 'emo';
  el.style.backgroundImage = `url("emoji/${f}.png")`;
  const inner = document.createElement('span');
  inner.textContent = seq;
  el.append(inner);
  return el;
}

function skip(node) {
  for (let p = node.parentNode; p && p !== document.body; p = p.parentNode) {
    if (SKIP.has(p.nodeName) || p.classList?.contains('emo') || p.isContentEditable || p.classList?.contains('no-emo')) return true;
  }
  return false;
}

function processText(t) {
  const s = t.nodeValue;
  if (!s || s.length > 20000) return;
  RE.lastIndex = 0;
  if (!RE.test(s)) return;
  if (skip(t)) return;
  RE.lastIndex = 0;
  const frag = document.createDocumentFragment();
  let last = 0;
  let changed = false;
  for (const m of s.matchAll(RE)) {
    const node = emojiNode(m[0]);
    if (node.nodeType === 3) continue;
    if (m.index > last) frag.append(s.slice(last, m.index));
    frag.append(node);
    last = m.index + m[0].length;
    changed = true;
  }
  if (!changed) return;
  if (last < s.length) frag.append(s.slice(last));
  t.replaceWith(frag);
}

function processTree(root) {
  if (root.nodeType === 3) return processText(root);
  if (root.nodeType !== 1 || SKIP.has(root.nodeName) || root.classList?.contains('emo')) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const list = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) list.push(n);
  list.forEach(processText);
}

let queue = new Set();
let scheduled = false;

function flush() {
  scheduled = false;
  const items = [...queue];
  queue = new Set();
  for (const n of items) if (n.isConnected) processTree(n);
}

export function initEmojify() {
  processTree(document.body);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') queue.add(r.target);
      else for (const n of r.addedNodes) queue.add(n);
    }
    if (!scheduled && queue.size) {
      scheduled = true;
      // до следующей отрисовки — чтобы символы системного шрифта не мелькали
      queueMicrotask(flush);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
