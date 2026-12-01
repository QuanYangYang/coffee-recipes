/* 饮品配方生成 v5.1 - 本地存储（IndexedDB，失败时内存兜底）与设置（localStorage）
 * 新记录：{id, title, conditions:[{keyword,detail}], text, model, createdAt, updatedAt}
 * 旧记录：{recipe} 包装或裸 v3/v4 配方对象，normalizeRecipe 自动补 title 并保留 recipe 引用。
 */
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

  function newId() {
    return 'r_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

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

  function condPair(c) {
    c = c || {};
    return {
      keyword: String(c.keyword != null ? c.keyword : (c.label || '')),
      detail: String(c.detail != null ? c.detail : (c.value || ''))
    };
  }

  function normalizeRecipe(input) {
    if (!input || typeof input !== 'object') throw new Error('配方数据无效');
    const out = Object.assign({}, input);
    if (!out.id) out.id = newId();
    if (!out.createdAt) out.createdAt = nowIso();
    if (!out.updatedAt) out.updatedAt = nowIso();
    delete out.proxyToken;
    if (out.text != null || out.title != null || Array.isArray(out.conditions)) {
      // 新记录：标题 + 条件 + markdown 原文
      out.title = String(out.title != null && String(out.title).trim() ? out.title : (out.name || '未命名配方'));
      out.text = String(out.text || '');
      out.model = String(out.model || '');
      out.conditions = (Array.isArray(out.conditions) ? out.conditions : []).map(condPair);
    } else {
      // 旧记录：{recipe} 包装，或记录本身就是 v3/v4 配方
      if (!out.recipe || typeof out.recipe !== 'object') out.recipe = input;
      out.title = String(out.name || (out.recipe && out.recipe.name) || '未命名配方');
    }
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
    const found = await tx(db, 'readonly', function (store) { return reqToPromise(store.get(id)); });
    return found == null ? null : found;
  }

  async function put(recipe) {
    const db = await openDB();
    const out = normalizeRecipe(recipe);
    if (!db) { memoryMap().set(out.id, out); return out; }
    try {
      await tx(db, 'readwrite', function (store) { store.put(out); });
    } catch (err) {
      if (err && (err.name === 'QuotaExceededError' || /quota/i.test(err.message || ''))) {
        throw new Error('本地存储空间不足：请删除部分历史配方后重试。');
      }
      throw err;
    }
    return out;
  }

  async function saveRecipe(data) {
    const d = data || {};
    const out = {
      title: String(d.title != null && String(d.title).trim() ? d.title : '未命名配方'),
      conditions: (Array.isArray(d.conditions) ? d.conditions : []).map(condPair),
      text: String(d.text || ''),
      model: String(d.model || ''),
      updatedAt: nowIso()
    };
    if (d.id) {
      out.id = d.id;
      const existing = await get(d.id);
      if (existing && existing.createdAt) out.createdAt = existing.createdAt;
    }
    return put(out);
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
    const list = (recipes || []).filter(function (r) {
      return r && typeof r === 'object' && (r.title || r.name || r.id || r.text || r.recipe);
    });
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
    return { app: 'coffee-recipes', version: 2, exportedAt: nowIso(), recipes: recipes };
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
  const MODELS = ['deepseek-flash', 'qwen3.8-flash', 'qwen3.8-max', 'qwen4-max'];
  const DEFAULT_SETTINGS = {
    endpoint: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    apiKey: '',
    searchEnabled: false
  };
  let settingsMemory = null;

  function migrateSettings(s) {
    const out = Object.assign({}, DEFAULT_SETTINGS, s || {});
    delete out.provider;
    delete out.proxyToken;
    // 地址由用户自己配置（官方、代理、自建均可），这里只做去空格与去尾部斜杠；
    // 只有空值或非 http(s) 的字面量才回落到默认地址，避免把用户配置静默改掉。
    let endpoint = String(out.endpoint == null ? '' : out.endpoint).trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s]+$/i.test(endpoint)) endpoint = DEFAULT_SETTINGS.endpoint;
    out.endpoint = endpoint;
    out.model = String(out.model == null ? '' : out.model).trim();
    if (MODELS.indexOf(out.model) < 0) out.model = DEFAULT_SETTINGS.model;
    out.searchEnabled = out.searchEnabled === true;
    out.apiKey = String(out.apiKey || '');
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
    const next = migrateSettings(Object.assign({}, getSettings(), patch || {}));
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      else settingsMemory = next;
    } catch (err) {
      settingsMemory = next;
    }
    return Object.assign({}, next);
  }

  function getSettings() {
    if (settingsMemory) return Object.assign({}, settingsMemory);
    return readSettings();
  }

  return {
    DB_NAME: DB_NAME,
    SETTINGS_KEY: SETTINGS_KEY,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    all: all,
    get: get,
    put: put,
    saveRecipe: saveRecipe,
    remove: remove,
    clear: clear,
    count: count,
    importRecipes: importRecipes,
    exportData: exportData,
    storageInfo: storageInfo,
    getSettings: getSettings,
    saveSettings: saveSettings,
    _resetMemory: function () { memory = null; settingsMemory = null; dbPromise = null; mode = 'idb'; }
  };
});
