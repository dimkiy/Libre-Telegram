// Перевод сообщений — порт PrizmaTranslate: без Premium через Google или Яндекс (как на телефоне),
// с Premium или при выключенном «бесплатном переводе» — встроенным переводчиком Telegram.
import { td, state } from './state.js';

const cache = new Map(); // "lang|text" -> Promise<string>

export const LANGS = [['ru', 'Русский'], ['en', 'English'], ['uk', 'Українська'], ['be', 'Беларуская'], ['kk', 'Қазақша'], ['de', 'Deutsch'], ['es', 'Español'], ['fr', 'Français'], ['it', 'Italiano'], ['pl', 'Polski'], ['tr', 'Türkçe'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어'], ['ar', 'العربية']];

async function viaTelegram(text, to) {
  const r = await td({ _: 'translateText', text: { _: 'formattedText', text, entities: [] }, to_language_code: to, tone: '' });
  return r.text;
}

export function translate(text, to = state.settings.translateTo || 'ru') {
  const k = to + '|' + text;
  if (!cache.has(k)) {
    const free = state.settings.freeTranslate !== false && !state.me?.is_premium;
    const engine = state.settings.translateEngine === 'yandex' ? 'yandex' : 'google';
    const p = (free
      ? window.libre.translate(text, to, engine).catch(() => viaTelegram(text, to))
      : viaTelegram(text, to).catch(() => window.libre.translate(text, to, engine)))
      .catch((e) => { cache.delete(k); throw e; });
    cache.set(k, p);
    if (cache.size > 500) cache.delete(cache.keys().next().value);
  }
  return cache.get(k);
}
