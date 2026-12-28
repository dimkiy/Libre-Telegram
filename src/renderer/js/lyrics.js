// Текст играющего трека: один запрос на трек, им пользуются раздел «Музыка», остров в шапке и фон переписки.
import { player } from './player.js';

export function parseLrc(text) {
  const out = [];
  for (const line of (text || '').split(/\r?\n/)) {
    const times = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const words = line.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of times) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text: words });
  }
  return out.sort((a, b) => a.t - b.t);
}

const EMPTY = { lines: [], plain: '', instrumental: false };
let key = '', job = null, ready = null;
const keyOf = (t) => (t ? t.chatId + ':' + t.msgId : '');

// текст текущего трека; ответ на прежний трек новому не достанется
export function loadLyrics() {
  const t = player.current;
  const k = keyOf(t);
  if (k === key && job) return job;
  key = k;
  ready = null;
  if (!t) return (job = Promise.resolve(EMPTY));
  job = window.libre.lyrics({ artist: t.performer, title: t.title, duration: t.duration })
    .then((r) => (r ? { lines: parseLrc(r.syncedLyrics), plain: r.plainLyrics || '', instrumental: !!r.instrumental } : EMPTY), () => EMPTY)
    .then((l) => { if (key === k) ready = l; return l; });
  return job;
}
export const lyricsNow = () => (key === keyOf(player.current) ? ready : null);
export function forgetLyrics() { key = ''; job = null; ready = null; }

export function lineAt(lines, now = player.audio.currentTime + 0.25) {
  let lo = 0, hi = lines.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (lines[m].t <= now) lo = m + 1; else hi = m; }
  return lo - 1;
}
