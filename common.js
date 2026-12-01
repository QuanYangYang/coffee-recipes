/* 饮品配方生成 v5.1 - 常用条件
 * 浏览器：window.CoffeeCommon；Node：module.exports
 * 元素形态 {label, value}，对应卡片的 关键词(keyword) / 补充(detail)。
 * load() 读取；save(list) 整表覆盖写入：NFKC 归一、按 label+value 去重、稳定排序、上限 MAX。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.CoffeeCommon = factory(root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const KEY = 'coffee.common.v1';
  const MAX = 20;
  let memory = null;

  function norm(s) {
    let v = String(s == null ? '' : s);
    if (v.normalize) v = v.normalize('NFKC');
    return v.replace(/[\u3000\s]+/g, ' ').trim().toLowerCase();
  }

  function normalize(item) {
    if (!item || typeof item !== 'object') return null;
    const label = String(item.label != null ? item.label : (item.keyword || '')).trim();
    const value = String(item.value != null ? item.value : (item.detail || '')).trim();
    if (!label && !value) return null;
    return { label: label, value: value };
  }

  function same(a, b) {
    return norm(a.label) === norm(b.label) && norm(a.value) === norm(b.value);
  }

  function sortItems(items) {
    return items.slice().sort(function (a, b) {
      const la = norm(a.label);
      const lb = norm(b.label);
      if (la !== lb) return la < lb ? -1 : 1;
      const va = norm(a.value);
      const vb = norm(b.value);
      if (va !== vb) return va < vb ? -1 : 1;
      return 0;
    });
  }

  function clean(list) {
    const out = [];
    (Array.isArray(list) ? list : []).forEach(function (item) {
      const n = normalize(item);
      if (n && !out.some(function (x) { return same(x, n); })) out.push(n);
    });
    return sortItems(out).slice(0, MAX);
  }

  function read() {
    if (memory) return memory;
    try {
      const raw = root.localStorage && root.localStorage.getItem(KEY);
      if (!raw) return [];
      return clean(JSON.parse(raw));
    } catch (err) {
      return [];
    }
  }

  function write(items) {
    memory = items;
    try {
      if (root.localStorage) root.localStorage.setItem(KEY, JSON.stringify(items));
    } catch (err) { /* 隐私模式/配额不足时仅内存 */ }
    return items;
  }

  function load() {
    return read().map(function (x) { return { label: x.label, value: x.value }; });
  }

  function save(list) {
    return write(clean(list)).map(function (x) { return { label: x.label, value: x.value }; });
  }

  function _reset() {
    memory = null;
    try { if (root.localStorage) root.localStorage.removeItem(KEY); } catch (err) { /* ignore */ }
  }

  return {
    KEY: KEY,
    MAX: MAX,
    normalize: normalize,
    load: load,
    save: save,
    _reset: _reset
  };
});
