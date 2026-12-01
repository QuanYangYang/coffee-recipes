/* 咖啡配方生成器 - 本地存储（IndexedDB，失败时内存兜底）与设置（localStorage） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoffeeStorage = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DB_NAME = 'coffee-recipes';
  const DB_VERSION = 1;
  const STORE = 'recipes';
  const SETTINGS_KEY = 'coffee.settings.v1';

  let dbPromise = null;
  let memory = null; // Map id -> recipe，IndexedDB 不可用时使用
  let mode = 'idb';

  function nowIso() { return new Date().toISOString(); }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') { mode = 'memory'; resolve(null); return; }
      let req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); }
      catch (err) { mode = 'memory'; resolve(null); return; }
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { mode = 'memory'; resolve(null); };
      req.onblocked = function () { mode = 'memory'; resolve(null); };
    });
    return dbPromise;
  }

  function memoryMap() {
    if (!memory) memory = new Map();
    return memory;
  }

  function tx(db, modeName, fn) {
    return new Promise(function (resolve, reject) {
      const t = db.transaction(STORE, modeName);
      const store = t.objectStore(STORE);
      let result;
      try { result = fn(store); } catch (err) { reject(err); return; }
      t.oncomplete = function () { resolve(result); };
      t.onerror = function () { reject(t.error || new Error('IndexedDB 事务失败')); };
      t.onabort = function () { reject(t.error || new Error('IndexedDB 事务中止')); };
    });
  }

  function reqToPromise(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function normalizeRecipe(recipe) {
    if (!recipe || typeof recipe !== 'object') throw new Error('配方数据无效');
    const out = Object.assign({}, recipe);
    if (!out.id) out.id = 'r_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    if (!out.name) out.name = '未命名配方';
    if (!out.createdAt) out.createdAt = nowIso();
    if (!out.updatedAt) out.updatedAt = nowIso();
    return out;
  }

  async function all() {
    const db = await openDB();
    let list;
    if (!db) list = Array.from(memoryMap().values());
    else list = await tx(db, 'readonly', function (store) { return reqToPromise(store.getAll()); });
    list = list.slice().sort(function (a, b) {
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
    return list;
  }

  async function get(id) {
    const db = await openDB();
    if (!db) return memoryMap().get(id) || null;
    return tx(db, 'readonly', function (store) { return reqToPromise(store.get(id)); });
  }

  async function put(recipe) {
    const db = await openDB();
    const out = normalizeRecipe(recipe);
    if (!db) { memoryMap().set(out.id, out); return out; }
    try {
      await tx(db, 'readwrite', function (store) { store.put(out); });
    } catch (err) {
      if (err && (err.name === 'QuotaExceededError' || /quota/i.test(err.message || ''))) {
        throw new Error('本地存储空间不足：请删除部分历史配方，或减少图片数量后重试。');
      }
      throw err;
    }
    return out;
  }

  async function putMany(recipes) {
    const out = [];
    for (const r of recipes || []) out.push(await put(r));
    return out;
  }

  async function remove(id) {
    const db = await openDB();
    if (!db) { memoryMap().delete(id); return true; }
    await tx(db, 'readwrite', function (store) { store.delete(id); });
    return true;
  }

  async function clear() {
    const db = await openDB();
    if (!db) { memoryMap().clear(); return true; }
    await tx(db, 'readwrite', function (store) { store.clear(); });
    return true;
  }

  async function count() {
    const db = await openDB();
    if (!db) return memoryMap().size;
    return tx(db, 'readonly', function (store) { return reqToPromise(store.count()); });
  }

  async function importRecipes(recipes, opts) {
    const options = opts || {};
    const list = (recipes || []).filter(function (r) { return r && typeof r === 'object' && (r.name || r.id); });
    if (!list.length) throw new Error('导入文件中没有可用配方');
    if (options.mode === 'replace') await clear();
    let added = 0;
    let skipped = 0;
    for (const r of list) {
      const existing = r.id ? await get(r.id) : null;
      if (existing && options.mode !== 'replace') {
        const oldAt = String(existing.updatedAt || '');
        const newAt = String(r.updatedAt || '');
        if (newAt && oldAt && newAt <= oldAt) { skipped++; continue; }
      }
      await put(r);
      added++;
    }
    return { added: added, skipped: skipped, total: list.length };
  }

  async function exportData() {
    const recipes = await all();
    return { app: 'coffee-recipes', version: 1, exportedAt: nowIso(), recipes: recipes };
  }

  async function storageInfo() {
    const db = await openDB();
    const used = await count();
    let bytes = 0;
    try {
      const recipes = await all();
      bytes = JSON.stringify(recipes).length;
    } catch (err) { bytes = 0; }
    return { mode: db ? mode : 'memory', count: used, approxBytes: bytes };
  }

  /* ---------- 设置（localStorage，不可用时内存） ---------- */
  const DEFAULT_SETTINGS = {
    provider: 'api',
    endpoint: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    apiKey: ''
  };
  let settingsMemory = null;

  function migrateSettings(s) {
    const out = Object.assign({}, DEFAULT_SETTINGS, s || {});
    delete out.proxyToken;
    if (!out.endpoint || /^https?:\/\/(token-plan\.maas\.qianwenaiapi\.com|[^/]+\.workers\.dev|api\.openai\.com|dashscope\.aliyuncs\.com)/i.test(out.endpoint)) {
      out.endpoint = DEFAULT_SETTINGS.endpoint;
    }
    if (!out.model || /^(deepseek-chat|deepseek-reasoner|deepseek-v4[._-]?1[._-]?flash|qwen4-max|qwen3\.8-(max|flash))$/i.test(out.model)) {
      out.model = DEFAULT_SETTINGS.model;
    }
    out.provider = 'api';
    return out;
  }

  function readSettings() {
    let raw = null;
    try {
      if (typeof localStorage !== 'undefined') raw = localStorage.getItem(SETTINGS_KEY);
    } catch (err) { raw = null; }
    if (!raw) return Object.assign({}, DEFAULT_SETTINGS);
    try {
      return migrateSettings(JSON.parse(raw));
    } catch (err) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }
  function saveSettings(patch) {
    const next = migrateSettings(Object.assign({}, readSettings(), patch || {}));
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      else settingsMemory = next;
    } catch (err) {
      settingsMemory = next;
    }
    return next;
  }
  function getSettings() {
    if (settingsMemory) return Object.assign({}, settingsMemory);
    return readSettings();
  }

  return {
    DB_NAME: DB_NAME,
    all: all,
    get: get,
    put: put,
    putMany: putMany,
    remove: remove,
    clear: clear,
    count: count,
    importRecipes: importRecipes,
    exportData: exportData,
    storageInfo: storageInfo,
    getSettings: getSettings,
    saveSettings: saveSettings,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    _resetMemory: function () { memory = null; settingsMemory = null; dbPromise = null; mode = 'idb'; }
  };
});
