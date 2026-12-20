// Только для тестов (LIBRE_TL=путь к td_api.tl): проверяет запросы к TDLib по схеме,
// чтобы ошибки вида «InputFile is not specified» ловились без настоящего аккаунта.
const fs = require('fs');

function loadSchema(file) {
  const ctors = new Map(); // имя конструктора -> { type, fields: Map(name -> type) }
  const byType = new Map(); // тип -> Set(конструкторов)
  let functions = false;
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (line === '---functions---') { functions = true; continue; }
    if (!line || line.startsWith('//')) continue;
    const m = line.match(/^(\w+)\s*(.*?)=\s*([\w<>.]+);$/);
    if (!m) continue;
    const fields = new Map();
    for (const f of m[2].trim().split(/\s+/).filter(Boolean)) {
      const [n, t] = f.split(':');
      if (t) fields.set(n, t);
    }
    ctors.set(m[1], { type: m[3], fields, fn: functions });
    if (!functions) {
      if (!byType.has(m[3])) byType.set(m[3], new Set());
      byType.get(m[3]).add(m[1]);
    }
  }
  return { ctors, byType };
}

const PRIM = new Set(['double', 'string', 'int32', 'int53', 'int64', 'Bool', 'bytes', 'Int32', 'Int53']);

function check(schema, obj, where, errs, expect) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
  const name = obj._;
  if (typeof name !== 'string') { errs.push(`${where}: нет поля «_»`); return; }
  if (name.startsWith('mock') || name.startsWith('libre')) return;
  const c = schema.ctors.get(name);
  if (!c) { errs.push(`${where}: неизвестный тип ${name}`); return; }
  if (expect) {
    const ok = expect === name || (schema.byType.get(expect)?.has(name));
    if (!ok) errs.push(`${where}: ожидался ${expect}, передан ${name}`);
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === '_' || k === '@extra' || k.startsWith('libre_')) continue;
    const t = c.fields.get(k);
    if (!t) { errs.push(`${where}.${k}: у ${name} нет такого поля`); continue; }
    checkValue(schema, v, t, `${where}.${k}`, errs);
  }
}

function checkValue(schema, v, t, where, errs) {
  if (v === null || v === undefined) return;
  const vec = t.match(/^vector<(.+)>$/);
  if (vec) {
    if (!Array.isArray(v)) { errs.push(`${where}: нужен массив`); return; }
    v.forEach((x, i) => checkValue(schema, x, vec[1], `${where}[${i}]`, errs));
    return;
  }
  if (PRIM.has(t)) {
    if (typeof v === 'object') errs.push(`${where}: нужен ${t}, передан объект ${v._ || ''}`);
    return;
  }
  if (typeof v !== 'object') { errs.push(`${where}: нужен объект ${t}, передано ${typeof v}`); return; }
  check(schema, v, where, errs, t);
}

function createChecker(file) {
  let schema;
  try { schema = loadSchema(file); } catch (e) { console.error('[tl] схема не прочитана:', e.message); return null; }
  return (req) => {
    const errs = [];
    check(schema, req, req?._ || 'запрос', errs, null);
    const c = schema.ctors.get(req?._);
    if (c && !c.fn && !String(req._).startsWith('mock')) errs.push(`${req._}: это не функция TDLib`);
    return errs;
  };
}

module.exports = { createChecker };
