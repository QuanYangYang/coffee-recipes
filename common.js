/* 饮品配方生成 - 常用条件（缓存前缀）
 * 浏览器：window.CoffeeCommon；Node：module.exports
 * 常用条件是全局基线：每次生成都放在固定前缀里，便于上游做前缀缓存。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoffeeCommon = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const KEY = 'coffee.common.v1';
  const MAX = 20;
  let memory = null;

  function norm(s) {
    let v = String(s == null ? '' : s);
    if (v.normalize) v = v.normalize('NFKC');
    return v.replace(/[\u3000\s]+/g, ' ').trim().toLowerCase();
  }

  function cleanKnown(known) {
    if (!known || typeof known !== 'object') return null;
    const specs = Array.isArray(known.specs) ? known.specs.filter(function (s) {
      return s && s.label != null && s.value != null;
    }).map(function (s) { return { label: String(s.label), value: String(s.value) }; }) : [];
    return {
      id: known.id || '',
      label: String(known.label || ''),
      kind: known.kind || '',
      specs: specs,
      notes: String(known.notes || ''),
      enabled: true
    };
  }

  function normalize(item) {
    if (!item) return null;
    const label = String(item.label != null ? item.label : (item.keyword || '')).trim();
    const value = String(item.value != null ? item.value : (item.detail || '')).trim();
    if (!label && !value) return null;
    return {
      id: String(item.id || ('c_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6))),
      label: label,
      value: value,
      known: cleanKnown(item.known)
    };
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
      return String(a.id) < String(b.id) ? -1 : (String(a.id) > String(b.id) ? 1 : 0);
    });
  }

  function read() {
    if (memory) return memory;
    try {
      const raw = root.localStorage && root.localStorage.getItem(KEY);
      if (!raw) return [];
      const data = JSON.parse(raw);
      if (!Array.isArray(data)) return [];
      const out = [];
      for (const item of data) {
        const n = normalize(item);
        if (n && !out.some(function (x) { return same(x, n); })) out.push(n);
      }
      return sortItems(out);
    } catch (err) {
      return [];
    }
  }

  function write(items) {
    const clean = sortItems(items.slice(0, MAX));
    memory = clean;
    try {
      if (root.localStorage) root.localStorage.setItem(KEY, JSON.stringify(clean));
    } catch (err) { /* 隐私模式/配额不足时仅内存 */ }
    return clean;
  }

  function list() { return read(); }

  function save(item) {
    const n = normalize(item);
    if (!n) return list();
    const items = read();
    const idx = items.findIndex(function (x) { return same(x, n); });
    if (idx >= 0) {
      n.id = items[idx].id;
      items[idx] = n;
    } else {
      items.push(n);
    }
    return write(items);
  }

  function remove(id) {
    return write(read().filter(function (x) { return x.id !== id; }));
  }

  function has(item) {
    const n = normalize(item);
    if (!n) return false;
    return read().some(function (x) { return same(x, n); });
  }

  function toggle(item) {
    const n = normalize(item);
    if (!n) return { active: false, items: list() };
    const items = read();
    const idx = items.findIndex(function (x) { return same(x, n); });
    if (idx >= 0) {
      items.splice(idx, 1);
      return { active: false, items: write(items) };
    }
    items.push(n);
    return { active: true, items: write(items) };
  }

  function serialize(items) {
    const list = sortItems((items || []).map(normalize).filter(Boolean)).slice(0, MAX);
    const lines = ['常用条件（缓存前缀，固定顺序，不要改写）：'];
    if (!list.length) {
      lines.push('（无）');
      return lines.join('\n');
    }
    list.forEach(function (c, i) {
      let line = (i + 1) + '. ' + (c.label || '（补充）') + '｜' + (c.value || '（未写补充）');
      if (c.known) {
        const bits = [];
        if (c.known.label) bits.push(c.known.label);
        (c.known.specs || []).forEach(function (s) { bits.push(s.label + ' ' + s.value); });
        if (c.known.notes) bits.push(c.known.notes);
        if (bits.length) line += '｜已录入：' + bits.join('；');
      }
      lines.push(line);
    });
    lines.push('说明：以上是常用基线；本次条件在后一条消息中，冲突时以本次条件为准。');
    return lines.join('\n');
  }

  function _reset() {
    memory = null;
    try { if (root.localStorage) root.localStorage.removeItem(KEY); } catch (err) { /* ignore */ }
  }

  return {
    KEY: KEY,
    MAX: MAX,
    normalize: normalize,
    list: list,
    save: save,
    remove: remove,
    has: has,
    toggle: toggle,
    serialize: serialize,
    _reset: _reset
  };
});
