// Простое JSON-хранилище в папке данных приложения (аналог SharedPreferences в Android-версии).
const fs = require('node:fs');
const path = require('node:path');

class Store {
  constructor(file, defaults) {
    this.file = file;
    this.data = structuredClone(defaults);
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      this.data = deepMerge(this.data, saved);
    } catch {
      // файла ещё нет — остаёмся на значениях по умолчанию
    }
    this.timer = null;
  }

  get(key) {
    return key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), this.data);
  }

  set(key, value) {
    const parts = key.split('.');
    let o = this.data;
    for (const k of parts.slice(0, -1)) {
      if (typeof o[k] !== 'object' || o[k] === null) o[k] = {};
      o = o[k];
    }
    o[parts.at(-1)] = value;
    this.save();
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 300);
  }

  flush() {
    clearTimeout(this.timer);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }
}

function deepMerge(base, extra) {
  if (typeof base !== 'object' || base === null || Array.isArray(base)) return extra;
  const out = { ...base };
  for (const [k, v] of Object.entries(extra || {})) {
    out[k] = k in base ? deepMerge(base[k], v) : v;
  }
  return out;
}

module.exports = { Store };
