// Вшивает api_id/api_hash в сборку — как Android-версия берёт их из local.properties
// в BuildConfig. После этого пользователь видит только вход по номеру, как в Telegram.
//
// Откуда берутся ключи (первое найденное):
//   1. переменные окружения TELEGRAM_APP_ID / TELEGRAM_APP_HASH;
//   2. файл .env в корне проекта;
//   3. local.properties Android-версии: путь в LIBRE_ANDROID_PROPS или ./local.properties.
// Результат — src/main/keys.json (в git не попадает).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const out = path.join(root, 'src', 'main', 'keys.json');

function readProps(file) {
  const res = {};
  if (!file || !fs.existsSync(file)) return res;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*[=:]\s*(.*?)\s*$/);
    if (m) res[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return res;
}

const sources = [
  ['переменные окружения', process.env],
  ['.env', readProps(path.join(root, '.env'))],
  ['local.properties', readProps(process.env.LIBRE_ANDROID_PROPS || path.join(root, 'local.properties'))],
];

for (const [name, src] of sources) {
  const apiId = Number(src.TELEGRAM_APP_ID);
  const apiHash = String(src.TELEGRAM_APP_HASH || '').trim();
  if (Number.isInteger(apiId) && apiId > 0 && /^[0-9a-f]{32}$/i.test(apiHash)) {
    fs.writeFileSync(out, JSON.stringify({ apiId, apiHash }));
    console.log(`[keys] ключи Telegram API вшиты в сборку (источник: ${name}, api_id ${apiId})`);
    process.exit(0);
  }
}

if (fs.existsSync(out)) fs.unlinkSync(out);
console.warn('[keys] ВНИМАНИЕ: ключи Telegram API не найдены. Сборка спросит их при первом запуске.\n' +
  '       Положите TELEGRAM_APP_ID и TELEGRAM_APP_HASH в .env (или укажите LIBRE_ANDROID_PROPS=путь\\к\\local.properties).');
if (process.argv.includes('--strict')) process.exit(1);
