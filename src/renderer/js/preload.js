// Ускорение: медиа открытого чата скачиваются заранее, а прикреплённый файл уходит, пока вы пишете подпись.
import { td, state, on, download } from './state.js';

const LIMIT = [0, 10, 50].map((m) => m * 1048576);
const COUNT = [0, 12, 30];
let queue = [], busy = 0, chatId = 0;
const started = new Set();

function fileOf(m) {
  const c = m.content;
  switch (c?._) {
    case 'messageVideo': return c.video?.video;
    case 'messageAnimation': return c.animation?.animation;
    case 'messageVoiceNote': return c.voice_note?.voice;
    case 'messageVideoNote': return c.video_note?.video;
    case 'messagePhoto': return c.photo?.sizes?.at(-1)?.photo;
    default: return null;
  }
}
function pump() {
  while (busy < 3 && queue.length) {
    const f = queue.shift();
    busy++;
    started.add(f.id);
    download(f, 2).finally(() => { busy--; started.delete(f.id); pump(); });
  }
}
on('chat-opened', (id) => {
  if (id === chatId) return;
  chatId = id;
  queue = [];
  // из прежнего чата качать заранее больше незачем; то, что человек открыл сам, не трогаем
  for (const f of started) if (state.files.get(f)?.local?.is_downloading_active) td({ _: 'cancelDownloadFile', file_id: f, only_if_pending: true }).catch(() => {});
  busy = 0;
  started.clear();
});
on('history-ready', ({ id, list }) => {
  const lvl = state.settings.fastDownload | 0;
  if (!lvl || id !== chatId) return;
  const have = new Set([...started, ...queue.map((f) => f.id)]);
  queue = [...queue, ...list.slice(-COUNT[lvl]).reverse().map(fileOf).filter((f) => {
    if (!f || have.has(f.id)) return false;
    const k = state.files.get(f.id) || f;
    return !k.local?.is_downloading_completed && k.local?.can_be_downloaded !== false && (k.size || k.expected_size || 0) <= LIMIT[lvl];
  })];
  pump();
});

// ---------- отправка ----------
// начинаем загрузку и отдаём файл, на который потом сошлётся сообщение; отменили окно — останавливаем
export function startUploads(paths, typeOf, prepare) {
  const jobs = new Map();
  if (!state.settings.fastUpload) return { get: async () => null, cancel() {}, add() {}, drop() {} };
  let off = false;
  const stop = (f) => td({ _: 'cancelPreliminaryUploadFile', file_id: f.id }).catch(() => {});
  const add = (list) => list.forEach((p) => {
    if (jobs.has(p)) return;
    const kind = typeOf(p);
    jobs.set(p, { kind, job: Promise.resolve(prepare(p)).then((path) => td({ _: 'preliminaryUploadFile', file: { _: 'inputFileLocal', path }, file_type: { _: kind }, priority: 32 })).then((f) => { if (off) stop(f); return f; }).catch(() => null) });
  });
  add(paths);
  return {
    add,
    drop(p) { jobs.get(p)?.job.then((f) => f?.id && stop(f)); jobs.delete(p); },
    // готовый файл того же вида; если человек передумал («файлом» вместо фото), начатая загрузка не нужна
    async get(p, kind) {
      const j = jobs.get(p);
      const f = await j?.job;
      if (!f?.id) return null;
      if (j.kind !== kind) { stop(f); return null; }
      return { _: 'inputFileId', id: f.id };
    },
    cancel() { off = true; for (const { job } of jobs.values()) job.then((f) => f?.id && stop(f)); },
  };
}
