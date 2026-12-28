// Окно отправки файлов: миниатюры того, что уйдёт, подпись, альбом и «файлом».
import { h, clear, size, duration, fileUrl, toast } from './util.js';
import { icon } from './icons.js';
import { state } from './state.js';

export const IMG = /\.(jpe?g|png|webp)$/i;
export const GIF = /\.gif$/i;
export const AUD = /\.(mp3|m4a|flac|ogg|opus|wav|aac)$/i;
export const VID = /\.(mp4|mov|webm|mkv)$/i;
const nameOf = (p) => p.split(/[\\/]/).pop();
const plural = (n, a, b, c) => { const x = n % 100, y = n % 10; return x > 10 && x < 20 ? c : y === 1 ? a : y > 1 && y < 5 ? b : c; };
const LIMIT = 2e9; // больше Telegram не примет без Premium

// размеры картинки или видео: без них Telegram не знает форму кадра, пока файл отправляется
const waitFor = (el, ok, bad) => new Promise((res) => { el.addEventListener(ok, () => res(true), { once: true }); el.addEventListener(bad, () => res(false), { once: true }); setTimeout(() => res(false), 8000); });

function thumbOf(it) {
  if (it.show && (IMG.test(it.path) || GIF.test(it.path) || /\.bmp$/i.test(it.path))) {
    const img = h('img', { alt: '', draggable: 'false', src: fileUrl(it.path) });
    it.dims = waitFor(img, 'load', 'error').then((ok) => (ok ? { width: img.naturalWidth, height: img.naturalHeight } : {}));
    img.addEventListener('error', () => img.replaceWith(fileIcon(it)));
    return img;
  }
  if (it.show && VID.test(it.path)) {
    const v = h('video', { muted: true, preload: 'metadata', src: fileUrl(it.path) + '#t=0.1' });
    const box = h('div', { class: 'sb-video' }, v, h('span', { class: 'play-circle' }, icon('play', 24)));
    it.dims = waitFor(v, 'loadedmetadata', 'error').then((ok) => {
      if (!ok || !v.videoWidth) { v.remove(); return {}; }
      const d = Number.isFinite(v.duration) ? Math.round(v.duration) : 0;
      if (d) box.append(h('span', { class: 'media-dur' }, duration(d)));
      return { width: v.videoWidth, height: v.videoHeight, duration: d };
    });
    return box;
  }
  it.dims = Promise.resolve({});
  return fileIcon(it);
}
const fileIcon = (it) => h('div', { class: 'sb-file' }, AUD.test(it.path) ? icon('music', 30) : h('b', {}, (/\.([^.]{1,5})$/.exec(it.path)?.[1] || 'файл').toUpperCase()));

// up — уже начатые загрузки; onAdd/onDrop сообщают о добавленных и убранных файлах
export async function askSend(paths, { caption = '', onAdd, onDrop } = {}) {
  let items = [];
  const load = async (list) => {
    const fresh = list.filter((p) => !items.some((x) => x.path === p));
    const info = await window.libre.previewFiles(fresh).catch(() => fresh.map((path) => ({ path, size: 0 })));
    const good = [];
    for (const it of info) {
      if (it.error) toast(`«${nameOf(it.path)}»: ${it.error}`, 'bad');
      else if (!it.size) toast(`«${nameOf(it.path)}» пустой — Telegram такие файлы не принимает`, 'bad');
      else if (it.size > LIMIT) toast(`«${nameOf(it.path)}» больше 2 ГБ — Telegram его не примет`, 'bad');
      else good.push(it);
    }
    for (const it of good) it.el = null;
    items.push(...good);
    return good.map((x) => x.path);
  };
  const ok1 = await load(paths);
  if (!items.length) return null;
  onAdd?.(ok1);

  return new Promise((resolve) => {
    const grid = h('div', { class: 'sb-grid' });
    const head = h('h3', {});
    const note = h('p', { class: 'muted small sb-note' });
    const cap = h('textarea', { class: 'sb-cap', rows: 1, placeholder: 'Добавить подпись…', maxlength: 4096, 'aria-label': 'Подпись' });
    cap.value = caption;
    const grow = () => { cap.style.height = 'auto'; cap.style.height = Math.min(cap.scrollHeight, 130) + 'px'; };
    cap.addEventListener('input', grow);
    const check = (label, value) => { const i = h('input', { type: 'checkbox', checked: value }); i.addEventListener('change', () => draw()); return { i, row: h('label', { class: 'check-row' }, i, h('span', {}, label)) }; };
    const album = check('Одним альбомом', true), asFile = check('Без сжатия (файлом)', false);
    const send = h('button', { type: 'submit', class: 'btn primary' });
    const close = (v) => { back.remove(); document.removeEventListener('keydown', esc, true); for (const it of items) it.el?.querySelector('video')?.removeAttribute('src'); resolve(v); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(null); } };
    const form = h('form', { class: 'modal send-box', onsubmit: async (e) => {
      e.preventDefault();
      if (send.disabled) return;
      send.disabled = true;
      const dims = new Map();
      for (const it of items) dims.set(it.path, await it.dims);
      close({ paths: items.map((x) => x.path), dims, caption: cap.value, album: album.i.checked, asFile: asFile.i.checked });
    } },
    head, grid, note, cap, album.row, asFile.row,
    h('div', { class: 'modal-actions' },
      h('button', { type: 'button', class: 'btn ghost sb-more', onclick: async () => { const more = await window.libre.pickFiles({ multi: true }); if (more?.length) add(more); } }, icon('add', 18), 'Ещё'),
      h('button', { type: 'button', class: 'btn ghost', onclick: () => close(null) }, 'Отмена'), send));
    const back = h('div', { class: 'modal-back', onmousedown: (e) => { if (e.target === back) close(null); } }, form);
    const add = async (list) => { const got = await load(list); if (got.length) { onAdd?.(got); draw(); } };
    cap.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
    // ещё файлы можно бросить прямо в это окно или вставить из буфера
    back.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); });
    back.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); add([...e.dataTransfer.files].map((f) => window.libre.filePath(f)).filter(Boolean)); });
    form.addEventListener('paste', async (e) => {
      const f = [...e.clipboardData.items].find((i) => i.type.startsWith('image/'))?.getAsFile();
      if (!f) return;
      e.preventDefault();
      e.stopPropagation();
      add([await window.libre.tempFile(new Uint8Array(await f.arrayBuffer()), 'png')]);
    });

    function draw() {
      const n = items.length, media = items.filter((x) => IMG.test(x.path) || VID.test(x.path)), pics = items.filter((x) => IMG.test(x.path));
      const what = asFile.i.checked || !media.length || media.length < n ? [n, 'файл', 'файла', 'файлов'] : pics.length === n ? [n, 'фото', 'фото', 'фото'] : pics.length ? [n, 'медиафайл', 'медиафайла', 'медиафайлов'] : [n, 'видео', 'видео', 'видео'];
      head.textContent = `Отправить ${n} ${plural(...what)}`;
      grid.className = 'sb-grid n' + Math.min(n, 4) + (asFile.i.checked ? ' as-file' : '');
      for (const it of items) {
        it.el ??= h('figure', { class: 'sb-item' }, thumbOf(it),
          h('figcaption', {}, h('span', { class: 'sb-name', title: nameOf(it.path) }, nameOf(it.path)), h('span', { class: 'muted' }, size(it.size))),
          h('button', { type: 'button', class: 'sb-del', title: 'Не отправлять', onclick: () => {
            items = items.filter((x) => x !== it);
            it.el.remove();
            onDrop?.(it.path);
            if (items.length) draw(); else close(null);
          } }, icon('close', 16)));
        if (it.el.parentNode !== grid) grid.append(it.el);
      }
      album.row.hidden = media.length < 2 || asFile.i.checked;
      asFile.row.hidden = !pics.length;
      const exif = pics.length && state.settings.stripExif && !asFile.i.checked;
      note.hidden = !exif && !(pics.length && asFile.i.checked);
      note.textContent = exif ? 'Геоданные и EXIF будут удалены из фото.' : 'Файл уйдёт как есть: в исходном качестве, вместе с геоданными, если они в нём есть.';
      clear(send).append('Отправить', n > 1 ? ' ' + n : '');
    }
    document.body.append(back);
    document.addEventListener('keydown', esc, true);
    draw();
    grow();
    cap.focus();
    cap.setSelectionRange(cap.value.length, cap.value.length);
  });
}
