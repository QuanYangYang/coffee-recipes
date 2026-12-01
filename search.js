/* 咖啡配方生成器 - 模糊搜索（无依赖，浏览器/Node 通用） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoffeeSearch = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ALIASES = [
    ['拿铁', 'latte', '那提'],
    ['美式', 'americano'],
    ['卡布奇诺', 'cappuccino', '卡布'],
    ['馥芮白', 'flat white', '澳白'],
    ['摩卡', 'mocha'],
    ['浓缩', 'espresso'],
    ['手冲', 'v60', 'pour over'],
    ['冷萃', 'cold brew'],
    ['玛奇朵', 'macchiato'],
    ['可塔朵', 'cortado'],
    ['爱乐压', 'aeropress'],
    ['法压', 'french press'],
    ['摩卡壶', 'moka'],
    ['燕麦奶', 'oat milk', 'oatly'],
    ['豆奶', 'soy milk'],
    ['椰奶', 'coconut milk']
  ];

  function toHalf(s) {
    return String(s == null ? '' : s)
      .replace(/[\uFF01-\uFF5E]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); })
      .replace(/\u3000/g, ' ');
  }
  function normalize(s) {
    return toHalf(s).toLowerCase()
      .replace(/[，。；：、！？,.!?;:()[\]{}【】"'“”‘’·/\\|_+=~`@#$%^&*<>-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function bigrams(s) {
    const out = [];
    for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
    return out;
  }
  function dice(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length < 2 || b.length < 2) return 0;
    const A = bigrams(a);
    const B = bigrams(b);
    const map = {};
    for (const x of A) map[x] = (map[x] || 0) + 1;
    let hit = 0;
    for (const x of B) {
      if (map[x]) { hit++; map[x]--; }
    }
    return (2 * hit) / (A.length + B.length);
  }
  function isSubsequence(hay, q) {
    let i = 0;
    for (let j = 0; j < hay.length && i < q.length; j++) if (hay[j] === q[i]) i++;
    return i === q.length;
  }
  function buildHaystack(recipe) {
    let hay = normalize([
      recipe.name,
      recipe.role,
      (recipe.usedConditions || []).join(' '),
      recipe.summary,
      recipe.drink && recipe.drink.name,
      recipe.recommendation && recipe.recommendation.reason,
      (recipe.conditionReview || []).map(function (c) { return c.label + ' ' + c.value + ' ' + c.reason + ' ' + c.suggestion; }).join(' '),
      (recipe.machineSettings || []).map(function (m) { return m.device + ' ' + m.parameter + ' ' + m.value + ' ' + m.why; }).join(' '),
      (recipe.params || []).map(function (p) { return p.label + ' ' + p.value + ' ' + (p.why || ''); }).join(' '),
      (recipe.steps || []).map(function (s) { return s.title + ' ' + s.detail + ' ' + (s.cue || '') + ' ' + (s.why || ''); }).join(' '),
      (recipe.troubleshooting || []).map(function (t) { return t.problem + ' ' + t.cause + ' ' + t.fix; }).join(' '),
      (recipe.notes || []).join(' '),
      (recipe.warnings || []).join(' '),
      (recipe.tags || []).join(' '),
      recipe.contentText || '',
      ((recipe.inputs && recipe.inputs.conditions) || []).map(function (c) {
        return c.label + ' ' + c.value + ' ' + (c.known ? (c.known.label + ' ' + (c.known.specs || []).map(function (s) { return s.label + ' ' + s.value; }).join(' ')) : '') + ' ' + ((c.images || []).map(function (i) { return i.caption || ''; }).join(' '));
      }).join(' ')
    ].join(' '));
    for (const group of ALIASES) {
      if (group.some(function (a) { return hay.indexOf(normalize(a)) >= 0; })) {
        hay += ' ' + normalize(group.join(' '));
      }
    }
    return hay;
  }
  function snippet(recipe, q) {
    const raw = String(recipe.contentText || recipe.summary || '');
    const low = raw.toLowerCase();
    let idx = q ? low.indexOf(q) : -1;
    if (idx < 0) {
      for (const tok of q.split(' ')) {
        if (!tok) continue;
        idx = low.indexOf(tok);
        if (idx >= 0) break;
      }
    }
    if (idx < 0) return raw.slice(0, 80);
    const start = Math.max(0, idx - 28);
    const end = Math.min(raw.length, idx + q.length + 48);
    return (start > 0 ? '…' : '') + raw.slice(start, end).replace(/\s+/g, ' ') + (end < raw.length ? '…' : '');
  }

  function search(recipes, query) {
    const list = Array.isArray(recipes) ? recipes : [];
    const q = normalize(query);
    if (!q) {
      return list.map(function (r) { return { recipe: r, score: 0, snippet: r.summary || '' }; });
    }
    const tokens = q.split(' ').filter(Boolean);
    const out = [];
    for (const r of list) {
      const name = normalize(r.name);
      const hay = buildHaystack(r);
      let score = 0;
      if (name.indexOf(q) >= 0) score += 100;
      if (name.indexOf(q) === 0) score += 20;
      if (hay.indexOf(q) >= 0) score += 80;
      let covered = 0;
      for (const tok of tokens) if (hay.indexOf(tok) >= 0) covered++;
      const coverage = tokens.length ? covered / tokens.length : 0;
      if (covered === tokens.length) score += 60 * coverage;
      else score += 20 * coverage;
      score += dice(name, q) * 60;
      score += dice(hay.slice(0, 600), q) * 40;
      if (isSubsequence(hay, q)) score += 20;
      if (score >= 25) out.push({ recipe: r, score: score, snippet: snippet(r, q) });
    }
    out.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return String(b.recipe.updatedAt || b.recipe.createdAt || '').localeCompare(String(a.recipe.updatedAt || a.recipe.createdAt || ''));
    });
    return out;
  }

  function highlight(text, query) {
    const raw = String(text == null ? '' : text);
    const q = normalize(query);
    if (!q) return escapeHtml(raw);
    const low = raw.toLowerCase();
    const tokens = q.split(' ').filter(Boolean);
    const marks = [];
    for (const tok of tokens) {
      let from = 0;
      while (tok && from < low.length) {
        const idx = low.indexOf(tok, from);
        if (idx < 0) break;
        marks.push([idx, idx + tok.length]);
        from = idx + tok.length;
      }
    }
    if (!marks.length) return escapeHtml(raw);
    marks.sort(function (a, b) { return a[0] - b[0]; });
    const merged = [];
    for (const m of marks) {
      const last = merged[merged.length - 1];
      if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
      else merged.push([m[0], m[1]]);
    }
    let out = '';
    let cursor = 0;
    for (const m of merged) {
      out += escapeHtml(raw.slice(cursor, m[0]));
      out += '<mark>' + escapeHtml(raw.slice(m[0], m[1])) + '</mark>';
      cursor = m[1];
    }
    out += escapeHtml(raw.slice(cursor));
    return out;
  }

  return { normalize: normalize, escapeHtml: escapeHtml, search: search, highlight: highlight, buildHaystack: buildHaystack };
});
