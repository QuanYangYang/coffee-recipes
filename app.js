/* 饮品配方生成 v5.1 - 页面逻辑（原生 JS，无框架）
 * 卡片 = 关键词 + 补充（state.cards）；
 * 提示词与表格解析走 CoffeeTable（table.js）；
 * 生成走 CoffeeAI.generate({settings, userMessage}) → {text}（markdown 原文）。
 */
(function () {
  'use strict';

  const E = window.CoffeeRecipe;
  const Store = window.CoffeeStorage;
  const AI = window.CoffeeAI;
  const Share = window.CoffeeShare;
  const Common = window.CoffeeCommon;
  const Table = window.CoffeeTable;

  const DRAFT_KEY = 'coffee.draft.v1';
  const APP_VERSION = '5.3.0';
  const DEFAULT_ENDPOINT = 'https://api.deepseek.com';
  const DEFAULT_MODEL = 'deepseek-flash';

  const $ = function (sel) { return document.querySelector(sel); };

  const state = {
    view: 'new',
    prevView: 'new',
    cards: [],
    records: [],
    suggestIndex: new Map(),
    result: null,
    current: null,
    settings: null,
    generating: false,
    saving: false,
    genLabel: '生成配方',
    draftTimer: null,
    toastTimer: null
  };

  function uid() { return 'c_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7); }

  function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function on(sel, ev, fn) {
    const el = $(sel);
    if (el) el.addEventListener(ev, fn);
    return el;
  }

  function toast(message, type) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = message;
    t.className = type === 'error' ? 'error' : '';
    t.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { t.hidden = true; }, type === 'error' ? 4200 : 2400);
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* 关键词归一：NFKC、去空白、小写 */
  function normKey(value) {
    let s = String(value == null ? '' : value);
    if (s.normalize) s = s.normalize('NFKC');
    return s.replace(/\s+/g, '').toLowerCase();
  }

  /* ---------------- 视图 ---------------- */
  function showView(name) {
    if (name !== state.view) state.prevView = state.view;
    state.view = name;
    ['new', 'history', 'detail', 'settings'].forEach(function (v) {
      const el = $('#view-' + v);
      if (el) el.hidden = (v !== name);
    });
    if (document.body) document.body.dataset.view = name;
    if (name === 'history') { renderHistory(); refreshRecords(); }
    if (name === 'settings') loadSettingsForm();
    if (name === 'new') refreshSetupLine();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------- 卡片与草稿 ---------------- */
  function blankCard() { return { id: uid(), keyword: '', detail: '', star: false }; }

  function commonCards() {
    const items = (Common && typeof Common.load === 'function') ? Common.load() : [];
    return items.map(function (i) {
      return { id: uid(), keyword: String(i.label || ''), detail: String(i.value || ''), star: true };
    });
  }

  function scheduleDraft() {
    clearTimeout(state.draftTimer);
    state.draftTimer = setTimeout(saveDraftNow, 150);
  }

  function saveDraftNow() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        cards: state.cards.map(function (c) {
          return { keyword: c.keyword, detail: c.detail, star: !!c.star };
        })
      }));
    } catch (err) { /* 配额/隐私模式忽略 */ }
  }

  function clearDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch (err) { /* ignore */ }
  }

  function loadDraft() {
    let data = null;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) data = JSON.parse(raw);
    } catch (err) { data = null; }
    if (!data) return null;
    if (Array.isArray(data.cards) && data.cards.length) {
      return data.cards.map(function (c) {
        return {
          id: uid(),
          keyword: String((c && c.keyword) || ''),
          detail: String((c && c.detail) || ''),
          star: !!(c && c.star)
        };
      });
    }
    // 兼容旧草稿 {conditions:[{label,value}]}：star 按是否已在常用里
    if (Array.isArray(data.conditions) && data.conditions.length) {
      const commonSet = {};
      ((Common && typeof Common.load === 'function') ? Common.load() : []).forEach(function (i) {
        commonSet[normKey(i.label) + '\u0001' + normKey(i.value)] = 1;
      });
      return data.conditions.map(function (c) {
        const kw = String((c && (c.label != null ? c.label : c.keyword)) || '');
        const dt = String((c && (c.value != null ? c.value : c.detail)) || '');
        return { id: uid(), keyword: kw, detail: dt, star: !!commonSet[normKey(kw) + '\u0001' + normKey(dt)] };
      });
    }
    return null;
  }

  function renderCards() {
    const wrap = $('#cards');
    if (!wrap) return;
    wrap.innerHTML = '';
    state.cards.forEach(function (c) { wrap.appendChild(cardRow(c)); });
  }

  function cardRow(c) {
    const row = node('div', 'cond-row');
    row.dataset.id = c.id;

    const kw = node('input', 'cond-keyword');
    kw.type = 'text';
    kw.value = c.keyword;
    kw.placeholder = '关键词';
    kw.setAttribute('aria-label', '条件关键词');

    const dt = node('input', 'cond-detail');
    dt.type = 'text';
    dt.value = c.detail;
    dt.placeholder = '补充';
    dt.setAttribute('aria-label', '条件补充');

    const star = node('button', 'cond-star' + (c.star ? ' on' : ''), c.star ? '★' : '☆');
    star.type = 'button';
    star.setAttribute('aria-label', '设为常用条件');

    const del = node('button', 'cond-del', '×');
    del.type = 'button';
    del.setAttribute('aria-label', '删除这条条件');

    kw.addEventListener('input', function () {
      c.keyword = kw.value;
      scheduleDraft();
      onKeywordInput(c, row);
    });
    dt.addEventListener('input', function () {
      c.detail = dt.value;
      scheduleDraft();
      hideSuggestNow(row);
    });
    dt.addEventListener('focus', function () { maybeShowSuggest(c, row); });
    dt.addEventListener('blur', function () { hideSuggestLater(row); });
    star.addEventListener('click', function () {
      c.star = !c.star;
      star.textContent = c.star ? '★' : '☆';
      star.classList.toggle('on', c.star);
      syncCommon();
      rebuildSuggestIndex();
      scheduleDraft();
    });
    del.addEventListener('click', function () {
      state.cards = state.cards.filter(function (x) { return x.id !== c.id; });
      if (!state.cards.length) state.cards.push(blankCard());
      renderCards();
      rebuildSuggestIndex();
      scheduleDraft();
    });

    row.appendChild(kw);
    row.appendChild(dt);
    row.appendChild(star);
    row.appendChild(del);
    return row;
  }

  function focusCard(id) {
    const row = document.querySelector('.cond-row[data-id="' + id + '"]');
    if (!row) return;
    const kw = row.querySelector('.cond-keyword');
    if (kw) kw.focus();
  }

  function syncCommon() {
    if (!Common || typeof Common.save !== 'function') return;
    const mapped = state.cards
      .filter(function (c) { return c.star && (c.keyword.trim() || c.detail.trim()); })
      .map(function (c) { return { label: c.keyword.trim(), value: c.detail.trim() }; });
    const uniq = {};
    mapped.forEach(function (m) { uniq[normKey(m.label) + '\u0001' + normKey(m.value)] = 1; });
    if (Object.keys(uniq).length > Common.MAX) toast('常用最多 20 条');
    try { Common.save(mapped); } catch (err) { /* 存储容错 */ }
  }

  function onNew() {
    clearDraft();
    state.cards = commonCards();
    state.cards.push(blankCard());
    state.result = null;
    const sec = $('#result');
    if (sec) sec.hidden = true;
    renderCards();
    rebuildSuggestIndex();
    showView('new');
  }

  /* ---------------- 同关键词补充建议 ---------------- */
  function recordPairs(r) {
    const out = [];
    const push = function (kw, dt) { out.push({ keyword: String(kw || ''), detail: String(dt || '') }); };
    if (Array.isArray(r.conditions)) {
      r.conditions.forEach(function (c) {
        if (c) push(c.keyword != null ? c.keyword : c.label, c.detail != null ? c.detail : c.value);
      });
    }
    const rec = r.recipe || (r.inputs ? r : null);
    const conds = (rec && rec.inputs && Array.isArray(rec.inputs.conditions)) ? rec.inputs.conditions : [];
    conds.forEach(function (c) {
      if (c) push(c.label != null ? c.label : c.keyword, c.value != null ? c.value : c.detail);
    });
    return out;
  }

  function rebuildSuggestIndex() {
    const idx = new Map();
    const add = function (keyword, detail, at) {
      const nk = normKey(keyword);
      const dv = String(detail == null ? '' : detail).trim();
      if (!nk || !dv) return;
      const dn = normKey(dv);
      let bucket = idx.get(nk);
      if (!bucket) { bucket = []; idx.set(nk, bucket); }
      let entry = null;
      for (const x of bucket) { if (x.dn === dn) { entry = x; break; } }
      if (!entry) { entry = { dn: dn, detail: dv, count: 0, last: '' }; bucket.push(entry); }
      entry.count++;
      const t = String(at || '');
      if (t > entry.last) entry.last = t;
    };
    state.records.forEach(function (r) {
      const at = r.updatedAt || r.createdAt || '';
      recordPairs(r).forEach(function (p) { add(p.keyword, p.detail, at); });
    });
    state.cards.forEach(function (c) {
      if (c.star) add(c.keyword, c.detail, '');
    });
    state.suggestIndex = idx;
  }

  function suggestFor(keyword, currentDetail) {
    const nk = normKey(keyword);
    if (!nk) return [];
    const bucket = state.suggestIndex.get(nk);
    if (!bucket || !bucket.length) return [];
    const cur = normKey(currentDetail);
    return bucket
      .filter(function (x) { return x.dn !== cur; })
      .sort(function (a, b) {
        if (b.count !== a.count) return b.count - a.count;
        if (a.last !== b.last) return a.last < b.last ? 1 : -1;
        return 0;
      })
      .slice(0, 3);
  }

  function onKeywordInput(c, row) {
    hideSuggestNow(row);
    const cands = suggestFor(c.keyword, c.detail);
    if (!cands.length) return;
    if (cands.length === 1) {
      if (!String(c.detail || '').trim()) {
        c.detail = cands[0].detail;
        const dt = row.querySelector('.cond-detail');
        if (dt) dt.value = c.detail;
        scheduleDraft();
      }
      return;
    }
    const dt = row.querySelector('.cond-detail');
    if (dt && document.activeElement === dt) showSuggest(c, row, cands);
  }

  function maybeShowSuggest(c, row) {
    const cands = suggestFor(c.keyword, c.detail);
    if (cands.length < 2) { hideSuggestNow(row); return; }
    showSuggest(c, row, cands);
  }

  function showSuggest(c, row, cands) {
    hideSuggestNow(row);
    const box = node('div', 'suggest');
    cands.forEach(function (cand) {
      const item = node('button', 'suggest-item', cand.detail);
      item.type = 'button';
      item.addEventListener('mousedown', function (e) { e.preventDefault(); });
      item.addEventListener('click', function () {
        c.detail = cand.detail;
        const dt = row.querySelector('.cond-detail');
        if (dt) dt.value = c.detail;
        scheduleDraft();
        hideSuggestNow(row);
      });
      box.appendChild(item);
    });
    row.appendChild(box);
  }

  function hideSuggestNow(row) {
    if (!row) return;
    clearTimeout(row._hideTimer);
    const s = row.querySelector('.suggest');
    if (s && s.parentNode) s.parentNode.removeChild(s);
  }

  function hideSuggestLater(row) {
    if (!row) return;
    clearTimeout(row._hideTimer);
    row._hideTimer = setTimeout(function () { hideSuggestNow(row); }, 200);
  }

  /* ---------------- 表格渲染 ---------------- */
  function cellText(v) { return String(v == null ? '' : v); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  /* parse 结果 → 四列行数组；失败返回 null */
  function parsedRows(parsed) {
    if (!parsed) return null;
    let rows = null;
    if (Array.isArray(parsed)) rows = parsed;
    else if (Array.isArray(parsed.rows)) rows = parsed.rows;
    if (!rows || !rows.length) return null;
    const out = [];
    rows.forEach(function (r) {
      if (Array.isArray(r)) {
        out.push([cellText(r[0]), cellText(r[1]), cellText(r[2]), cellText(r[3])]);
      } else if (r && typeof r === 'object') {
        out.push([
          cellText(r.stage != null ? r.stage : (r.segment != null ? r.segment : (r.section != null ? r.section : (r.step != null ? r.step : '')))),
          cellText(r.item != null ? r.item : (r.name != null ? r.name : (r.label != null ? r.label : ''))),
          cellText(r.setting != null ? r.setting : (r.value != null ? r.value : (r.param != null ? r.param : ''))),
          cellText(r.note != null ? r.note : (r.why != null ? r.why : (r.detail != null ? r.detail : '')))
        ]);
      }
    });
    return out.length ? out : null;
  }

  function parsedTitle(parsed) {
    if (!parsed || Array.isArray(parsed)) return '';
    return String(parsed.title || parsed.name || '');
  }

  /* 四列表格；同环节连续行合并首列 rowspan；文本转义；外层 .table-wrap */
  function tableHtml(rows) {
    const html = ['<div class="table-wrap"><table class="recipe-table"><tbody>'];
    let i = 0;
    while (i < rows.length) {
      const seg = cellText(rows[i][0]);
      let span = 1;
      while (i + span < rows.length && cellText(rows[i + span][0]) === seg) span++;
      for (let k = 0; k < span; k++) {
        const r = rows[i + k];
        html.push('<tr>');
        if (k === 0) html.push('<td rowspan="' + span + '">' + esc(seg) + '</td>');
        html.push('<td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td><td>' + esc(r[3]) + '</td>');
        html.push('</tr>');
      }
      i += span;
    }
    html.push('</tbody></table></div>');
    return html.join('');
  }

  function condSummary(conditions) {
    return (conditions || [])
      .map(function (c) {
        const kw = String((c && (c.keyword != null ? c.keyword : c.label)) || '').trim();
        const dt = String((c && (c.detail != null ? c.detail : c.value)) || '').trim();
        if (!kw && !dt) return '';
        return kw + (dt ? '：' + dt : '');
      })
      .filter(Boolean)
      .join('；');
  }

  function recordSummary(r) { return condSummary(recordPairs(r)); }

  function nonEmptyCards() {
    return state.cards.filter(function (c) {
      return String(c.keyword || '').trim() || String(c.detail || '').trim();
    });
  }

  /* ---------------- 生成 ---------------- */

  /* 本地设备库命中 → 生成时附带的精确参数（去重、保序） */
  function collectFacts() {
    const Lib = window.CoffeeLibrary;
    const facts = [];
    if (!Lib || typeof Lib.match !== 'function' || typeof Lib.apiText !== 'function') return facts;
    const seen = Object.create(null);
    state.cards.forEach(function (c) {
      const keyword = String((c && c.keyword) || '').trim();
      const detail = String((c && c.detail) || '').trim();
      const entry = Lib.match(detail || keyword, keyword);
      if (!entry) return;
      const text = Lib.apiText(entry);
      if (!text || seen[text]) return;
      seen[text] = true;
      facts.push(text);
    });
    return facts;
  }
  function mapGenerateError(err) {
    const status = err && err.httpStatus;
    if (status === 401 || status === 403) return 'API Key 不对';
    const msg = String((err && err.message) || err || '');
    if (/HTTP\s*(401|403)/i.test(msg)) return 'API Key 不对';
    if ((err && err.name === 'AbortError') || /abort|timeout|超时/i.test(msg)) return '超时，重试';
    return msg || '生成失败';
  }

  function renderResult(text, parsed) {
    const rows = parsedRows(parsed);
    const cards = nonEmptyCards();
    state.result = {
      text: text,
      rows: rows,
      title: parsedTitle(parsed),
      conditions: cards.map(function (c) {
        return { keyword: String(c.keyword || '').trim(), detail: String(c.detail || '').trim() };
      }),
      id: null
    };
    const tEl = $('#result-title');
    if (tEl) {
      if (tEl.tagName === 'INPUT' || tEl.tagName === 'TEXTAREA') tEl.value = state.result.title;
      else tEl.textContent = state.result.title;
    }
    const cEl = $('#result-cond');
    if (cEl) cEl.textContent = condSummary(state.result.conditions);
    const body = $('#result-body');
    const raw = $('#result-raw');
    if (rows) {
      if (body) { body.innerHTML = tableHtml(rows); body.hidden = false; }
      if (raw) raw.hidden = true;
    } else {
      if (body) { body.innerHTML = ''; body.hidden = true; }
      if (raw) { raw.textContent = text; raw.hidden = false; }
      toast('格式没对齐，已显示原文', 'error');
    }
    const sec = $('#result');
    if (sec) {
      sec.hidden = false;
      if (sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function onGenerate() {
    if (state.generating) return;
    if (!nonEmptyCards().length) { toast('先填一个条件'); return; }
    if (!state.settings || !state.settings.apiKey) {
      refreshSetupLine();
      showView('settings');
      return;
    }
    const btn = $('#generate');
    state.generating = true;
    if (btn) { btn.disabled = true; btn.textContent = '生成中…'; }
    try {
      const userMessage = Table.buildUserMessage(state.cards, collectFacts());
      const res = await AI.generate({ settings: state.settings, userMessage: userMessage });
      const text = String((res && res.text) || '');
      let parsed = null;
      try { parsed = Table.parse(text); } catch (err) { parsed = null; }
      renderResult(text, parsed);
    } catch (err) {
      toast(mapGenerateError(err), 'error');
    } finally {
      state.generating = false;
      if (btn) { btn.disabled = false; btn.textContent = state.genLabel; }
    }
  }

  /* ---------------- 保存与记录缓存 ---------------- */
  async function onSave() {
    if (!state.result || state.saving) return;
    state.saving = true;
    try {
      const tEl = $('#result-title');
      let title = '';
      if (tEl) title = String(tEl.tagName === 'INPUT' || tEl.tagName === 'TEXTAREA' ? tEl.value : tEl.textContent).trim();
      const data = {
        title: title || state.result.title || '未命名配方',
        conditions: state.result.conditions,
        text: state.result.text,
        model: (state.settings && state.settings.model) || DEFAULT_MODEL
      };
      if (state.result.id) data.id = state.result.id;
      const saved = await Store.saveRecipe(data);
      state.result.id = saved.id;
      toast('已保存');
      await refreshRecords();
    } catch (err) {
      toast('保存失败：' + (err.message || err), 'error');
    } finally {
      state.saving = false;
    }
  }

  async function refreshRecords() {
    try { state.records = await Store.all(); } catch (err) { state.records = []; }
    rebuildSuggestIndex();
    const hv = $('#view-history');
    if (hv && !hv.hidden) renderHistory();
  }

  /* ---------------- 历史 ---------------- */
  function renderHistory() {
    const wrap = $('#history-list');
    if (!wrap) return;
    wrap.innerHTML = '';
    if (!state.records.length) {
      wrap.appendChild(node('p', 'history-empty-line', '还没有保存的配方'));
      return;
    }
    state.records.forEach(function (r) {
      const item = node('button', 'history-item');
      item.type = 'button';
      item.appendChild(node('b', 'history-title', r.title || '未命名配方'));
      const meta = [formatDate(r.updatedAt || r.createdAt), recordSummary(r)].filter(Boolean).join(' · ');
      if (meta) {
        const small = node('small', 'history-meta', meta);
        small.style.display = 'block';
        small.style.color = 'var(--muted, #8a7a6a)';
        item.appendChild(small);
      }
      item.addEventListener('click', function () { openDetail(r.id); });
      wrap.appendChild(item);
    });
  }

  /* ---------------- 详情 ---------------- */
  async function openDetail(id) {
    let r = null;
    for (const x of state.records) { if (x.id === id) { r = x; break; } }
    if (!r) { try { r = await Store.get(id); } catch (err) { r = null; } }
    if (!r) { toast('记录不存在', 'error'); return; }
    state.current = r;
    const title = r.title || '未命名配方';
    const tEl = $('#detail-title');
    if (tEl) {
      if (tEl.tagName === 'INPUT') tEl.value = title;
      else tEl.textContent = title;
    }
    const cEl = $('#detail-cond');
    if (cEl) cEl.textContent = recordSummary(r);
    const body = $('#detail-body');
    if (body) {
      body.innerHTML = '';
      if (r.text) {
        let parsed = null;
        try { parsed = Table.parse(r.text); } catch (err) { parsed = null; }
        const rows = parsedRows(parsed);
        if (rows) body.innerHTML = tableHtml(rows);
        else body.appendChild(node('pre', 'raw-text', r.text));
      } else {
        renderLegacyBody(body, r.recipe || r);
      }
    }
    showView('detail');
  }

  function legacyImages(recipe) {
    const out = [];
    ((recipe && recipe.inputs && recipe.inputs.conditions) || []).forEach(function (c) {
      ((c && c.images) || []).forEach(function (img) {
        if (img && img.dataUrl) out.push(img);
      });
    });
    return out;
  }

  /* 旧记录只读展示（v3/v4 结构化配方，参考旧 renderRecipeBody） */
  function renderLegacyBody(container, recipe) {
    if (!recipe || typeof recipe !== 'object') {
      container.appendChild(node('p', 'hint', '旧记录数据缺失，无法展示。'));
      return;
    }
    const rec = recipe.recommendation || {};
    if (rec.reason) {
      const box = node('div', 'rec-box');
      box.appendChild(node('b', null, rec.suggested ? '推荐这杯：' : '建议：'));
      box.appendChild(document.createTextNode(rec.reason));
      container.appendChild(box);
    }
    const review = recipe.conditionReview || [];
    if (review.length) {
      const sec = node('section', 'recipe-section');
      sec.appendChild(node('h3', null, '条件怎么用'));
      review.forEach(function (c) {
        const row = node('div', 'cr-row cr-' + (c.verdict || 'use'));
        const head = node('div', 'cr-head');
        head.appendChild(node('b', null, (c.label || '条件') + '：' + (c.value || '')));
        head.appendChild(node('span', 'cr-verdict', c.verdict === 'drop' ? '建议取消' : (c.verdict === 'adjust' ? '建议调整' : '采用')));
        row.appendChild(head);
        if (c.reason) row.appendChild(node('p', 'cr-reason', c.reason));
        if (c.suggestion) row.appendChild(node('p', 'cr-suggestion', '替代：' + c.suggestion));
        sec.appendChild(row);
      });
      container.appendChild(sec);
    }
    const knownConds = ((recipe.inputs && recipe.inputs.conditions) || []).filter(function (c) { return c && c.known; });
    if (knownConds.length) {
      const sec = node('section', 'recipe-section');
      sec.appendChild(node('h3', null, '已录入参数'));
      knownConds.forEach(function (c) {
        const box = node('div', 'known-box');
        box.appendChild(node('b', null, c.known.label || ''));
        (c.known.specs || []).forEach(function (s) {
          box.appendChild(node('span', 'known-spec', (s.label || '') + ' ' + (s.value || '')));
        });
        if (c.known.notes) box.appendChild(node('p', 'known-note', c.known.notes));
        sec.appendChild(box);
      });
      container.appendChild(sec);
    }
    const ms = recipe.machineSettings || [];
    if (ms.length) {
      const sec = node('section', 'recipe-section');
      sec.appendChild(node('h3', null, '机器设置'));
      const table = node('div', 'ms-table');
      ms.forEach(function (m) {
        const row = node('div', 'ms-row');
        const main = node('div', 'ms-main');
        main.appendChild(node('span', 'ms-device', m.device || '设备'));
        main.appendChild(node('span', 'ms-param', m.parameter || '参数'));
        main.appendChild(node('span', 'ms-value', m.value || ''));
        row.appendChild(main);
        if (m.why) row.appendChild(node('p', 'ms-why', '为什么：' + m.why));
        table.appendChild(row);
      });
      sec.appendChild(table);
      container.appendChild(sec);
    }
    const params = recipe.params || [];
    if (params.length) {
      const sec = node('section', 'recipe-section');
      sec.appendChild(node('h3', null, '参数'));
      const wrap = node('div', 'param-list');
      params.forEach(function (p) {
        const item = node('div', 'param-item');
        const head = node('div', 'param-head');
        head.appendChild(node('b', null, p.label || '参数'));
        head.appendChild(node('span', null, p.value || ''));
        item.appendChild(head);
        if (p.why) item.appendChild(node('p', 'param-why', '为什么：' + p.why));
        wrap.appendChild(item);
      });
      sec.appendChild(wrap);
      container.appendChild(sec);
    }
    const steps = recipe.steps || [];
    if (steps.length) {
      const sec = node('section', 'recipe-section');
      sec.appendChild(node('h3', null, '步骤'));
      const ol = node('ol', 'steps');
      steps.forEach(function (s) {
        const li = node('li');
        li.appendChild(node('span', 'step-title', s.title || ''));
        li.appendChild(node('span', 'step-detail', s.detail || ''));
        if (s.cue) li.appendChild(node('span', 'step-cue', '看到：' + s.cue));
        if (s.why) li.appendChild(node('span', 'step-why', '为什么：' + s.why));
        ol.appendChild(li);
      });
      sec.appendChild(ol);
      container.appendChild(sec);
    }
    const trouble = recipe.troubleshooting || [];
    if (trouble.length) {
      const sec = node('section', 'recipe-section');
      sec.appendChild(node('h3', null, '如果不对'));
      trouble.forEach(function (t) {
        const row = node('div', 'fix-row');
        row.appendChild(node('b', null, t.problem || '现象'));
        if (t.cause) row.appendChild(node('p', 'fix-cause', '原因：' + t.cause));
        if (t.fix) row.appendChild(node('p', 'fix-how', '调整：' + t.fix));
        sec.appendChild(row);
      });
      container.appendChild(sec);
    }
    const notes = recipe.notes || [];
    if (notes.length) {
      const sec = node('section', 'recipe-section');
      sec.appendChild(node('h3', null, '提示'));
      const ul = node('ul', 'notes-list');
      notes.forEach(function (n) { ul.appendChild(node('li', null, n)); });
      sec.appendChild(ul);
      container.appendChild(sec);
    }
    const warnings = recipe.warnings || [];
    if (warnings.length) {
      const sec = node('section', 'recipe-section');
      sec.appendChild(node('h3', null, '注意'));
      const ul = node('ul', 'warn-list');
      warnings.forEach(function (n) { ul.appendChild(node('li', null, n)); });
      sec.appendChild(ul);
      container.appendChild(sec);
    }
    const images = legacyImages(recipe);
    if (images.length) {
      const sec = node('section', 'recipe-section');
      sec.appendChild(node('h3', null, '参考图片'));
      const wrap = node('div', 'recipe-images');
      images.forEach(function (img) {
        const fig = node('figure');
        const im = node('img');
        im.src = img.dataUrl;
        im.alt = img.caption || img.name || '商品图片';
        fig.appendChild(im);
        if (img.caption || img.name) fig.appendChild(node('figcaption', null, img.caption || img.name));
        wrap.appendChild(fig);
      });
      sec.appendChild(wrap);
      container.appendChild(sec);
    }
  }

  function onDetailCopy() {
    const r = state.current;
    if (!r) return;
    if (r.text) { copyText(r.text); return; }
    const recipe = r.recipe || r;
    const text = (E && typeof E.toText === 'function') ? E.toText(recipe) : JSON.stringify(recipe, null, 2);
    copyText(text);
  }

  async function onDetailImage() {
    const r = state.current;
    if (!r) return;
    if (r.text) {
      let parsed = null;
      try { parsed = Table.parse(r.text); } catch (err) { parsed = null; }
      const rows = parsedRows(parsed);
      if (!rows) { toast('格式没对齐，无法生成长图', 'error'); return; }
      await downloadTableImage(r.title || '未命名配方', (r.conditions || []).map(function (c) {
        return { keyword: c.keyword, detail: c.detail };
      }), rows);
      return;
    }
    await legacyImage(r.recipe || r);
  }

  async function downloadTableImage(title, conditions, rows) {
    if (!Share || typeof Share.downloadTable !== 'function') {
      toast('长图功能还没就绪', 'error');
      return;
    }
    try {
      await Share.downloadTable({ title: title, conditions: conditions, rows: rows });
    } catch (err) {
      toast('长图生成失败：' + (err.message || err), 'error');
    }
  }

  /* 旧记录长图：优先走 CoffeeShare.render(recipe)；旧版 render 返回 canvas 时帮它落盘 */
  async function legacyImage(recipe) {
    if (!Share) { toast('长图组件未加载', 'error'); return; }
    try {
      if (typeof Share.render === 'function') {
        const out = await Share.render(recipe);
        if (out && typeof out.toBlob === 'function') {
          const blob = await new Promise(function (resolve) { out.toBlob(resolve, 'image/png'); });
          if (blob) downloadBlob(blob, safeName(recipe.name || recipe.title || '配方') + '.png');
        }
        return;
      }
      if (typeof Share.download === 'function') { await Share.download(recipe); return; }
      toast('长图功能不可用', 'error');
    } catch (err) {
      toast('长图生成失败：' + (err.message || err), 'error');
    }
  }

  async function onDetailDelete() {
    const r = state.current;
    if (!r) return;
    if (!window.confirm('删除「' + (r.title || '未命名配方') + '」？此操作不可恢复。')) return;
    try { await Store.remove(r.id); } catch (err) { toast('删除失败', 'error'); return; }
    state.current = null;
    toast('已删除');
    await refreshRecords();
    showView('history');
  }

  /* ---------------- 结果区操作 ---------------- */
  async function onResultImage() {
    if (!state.result) return;
    if (!state.result.rows) { toast('格式没对齐，无法生成长图', 'error'); return; }
    await downloadTableImage(state.result.title || '未命名配方', state.result.conditions, state.result.rows);
  }

  function onResultCopy() {
    if (!state.result) return;
    copyText(state.result.text);
  }

  function copyText(text) {
    const done = function () { toast('已复制'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
      return;
    }
    fallbackCopy(text, done);
  }

  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    document.body.removeChild(ta);
    if (ok) done();
    else toast('复制失败，请长按选择文本', 'error');
  }

  function downloadBlob(blob, filename) {
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 400);
  }

  function safeName(name) {
    return String(name || '').replace(/[\\/:*?"<>|\r\n]+/g, '_').trim().slice(0, 60) || '配方';
  }

  /* ---------------- 设置 ---------------- */
  function loadSettingsForm() {
    const s = state.settings || Store.getSettings();
    const k = $('#api-key');
    if (k) k.value = s.apiKey || '';
    const e = $('#endpoint');
    if (e) e.value = s.endpoint || DEFAULT_ENDPOINT;
    const m = $('#model');
    if (m) {
      if (m.tagName === 'INPUT' || m.tagName === 'SELECT') m.value = s.model || DEFAULT_MODEL;
      else m.textContent = s.model || DEFAULT_MODEL;
    }
    const se = $('#search-enabled');
    if (se) se.checked = !!(s && s.searchEnabled);
  }

  function collectSettingsForm() {
    const k = $('#api-key');
    const e = $('#endpoint');
    const m = $('#model');
    const se = $('#search-enabled');
    const model = String((m && m.value) || '').trim() || DEFAULT_MODEL;
    return {
      endpoint: String((e && e.value) || '').trim().replace(/\/+$/, ''),
      model: model,
      searchEnabled: !!(se && se.checked),
      apiKey: String((k && k.value) || '').trim()
    };
  }

  function persistSettings(quiet) {
    state.settings = Store.saveSettings(collectSettingsForm());
    loadSettingsForm();
    refreshSetupLine();
    if (!quiet) toast('设置已保存');
  }

  function refreshSetupLine() {
    const el = $('#setup-line');
    if (el) el.hidden = !!(state.settings && state.settings.apiKey);
  }

  function chatUrl(endpoint) {
    if (AI && typeof AI.chatUrl === 'function') return AI.chatUrl(endpoint);
    const e = String(endpoint || '').trim().replace(/\/+$/, '');
    if (!e) return '';
    if (/\/chat\/completions$/i.test(e)) return e;
    if (/\/v1$/i.test(e)) return e + '/chat/completions';
    return e + '/v1/chat/completions';
  }

  async function testAI() {
    persistSettings(true);
    if (!state.settings.apiKey) { toast('先填 API Key', 'error'); return; }
    const url = chatUrl(state.settings.endpoint);
    if (!url) { toast('先填 API 地址', 'error'); return; }
    const btn = $('#test-ai');
    const oldLabel = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '测试中…'; }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(function () { if (controller) controller.abort(); }, 15000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + state.settings.apiKey
        },
        body: JSON.stringify({
          model: state.settings.model || DEFAULT_MODEL,
          max_tokens: 8,
          messages: [{ role: 'user', content: '回复OK' }]
        }),
        signal: controller ? controller.signal : undefined
      });
      clearTimeout(timer);
      if (res.ok) toast('连接正常');
      else if (res.status === 401 || res.status === 403) toast('API Key 不对', 'error');
      else toast('连接失败（HTTP ' + res.status + '）', 'error');
    } catch (err) {
      clearTimeout(timer);
      if (err && err.name === 'AbortError') toast('超时，重试', 'error');
      else toast('连接失败：检查 API 地址与网络', 'error');
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = oldLabel; }
    }
  }

  /* ---------------- ZIP 导出/导入（自旧版迁移，fflate 全局） ---------------- */
  function bytesToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function dataUrlBytes(dataUrl) {
    const idx = String(dataUrl).indexOf(',');
    if (idx < 0) return null;
    let bin;
    try { bin = atob(dataUrl.slice(idx + 1)); } catch (err) { return null; }
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function dateStamp() {
    const d = new Date();
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  /* 旧记录可能把图片内嵌在 inputs.conditions[].images[].dataUrl（含 recipe 包装形态） */
  function legacyCondHolders(record) {
    const holders = [];
    if (record.inputs && Array.isArray(record.inputs.conditions)) holders.push(record.inputs.conditions);
    if (record.recipe && record.recipe.inputs && Array.isArray(record.recipe.inputs.conditions)) {
      holders.push(record.recipe.inputs.conditions);
    }
    return holders;
  }

  async function exportZip() {
    const fflate = window.fflate;
    if (!fflate) { toast('压缩组件未加载，无法导出 ZIP', 'error'); return; }
    try {
      const data = await Store.exportData();
      if (!data.recipes.length) { toast('还没有配方可导出', 'error'); return; }
      const files = {};
      data.recipes.forEach(function (r) {
        let n = 0;
        legacyCondHolders(r).forEach(function (conds) {
          conds.forEach(function (c) {
            (c.images || []).forEach(function (img) {
              if (!img || !img.dataUrl) return;
              const bytes = dataUrlBytes(img.dataUrl);
              if (!bytes) return;
              const path = 'images/' + r.id + '/' + (n++) + '.jpg';
              files[path] = bytes;
              delete img.dataUrl;
              img.path = path;
            });
          });
        });
      });
      files['data.json'] = fflate.strToU8(JSON.stringify(data, null, 2));
      const zipped = fflate.zipSync(files, { level: 6 });
      downloadBlob(new Blob([zipped], { type: 'application/zip' }), '饮品配方-' + dateStamp() + '.zip');
      toast('已导出 ' + data.recipes.length + ' 条');
    } catch (err) {
      toast('导出失败：' + (err.message || err), 'error');
    }
  }

  async function importFile(file) {
    const fflate = window.fflate;
    if (!fflate) { toast('压缩组件未加载，无法导入', 'error'); return; }
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
      let recipes = null;
      if (isZip) {
        const un = fflate.unzipSync(buf);
        if (!un['data.json']) throw new Error('ZIP 里没有 data.json');
        const data = JSON.parse(fflate.strFromU8(un['data.json']));
        recipes = data.recipes || data;
        if (Array.isArray(recipes)) {
          recipes.forEach(function (r) {
            legacyCondHolders(r).forEach(function (conds) {
              conds.forEach(function (c) {
                (c.images || []).forEach(function (img) {
                  if (img && img.path && un[img.path]) {
                    img.dataUrl = 'data:image/jpeg;base64,' + bytesToBase64(un[img.path]);
                    delete img.path;
                  }
                });
              });
            });
          });
        }
      } else {
        const data = JSON.parse(fflate.strFromU8(buf));
        recipes = data.recipes || data;
      }
      if (!Array.isArray(recipes) || !recipes.length) throw new Error('文件里没有配方');
      const replace = window.confirm('导入 ' + recipes.length + ' 条配方。\n\n确定 = 覆盖全部（先清空现有）\n取消 = 合并（同 id 保留较新）');
      const res = await Store.importRecipes(recipes, { mode: replace ? 'replace' : 'merge' });
      await refreshRecords();
      toast('导入完成：新增/更新 ' + res.added + ' 条，跳过 ' + res.skipped + ' 条');
    } catch (err) {
      toast('导入失败：' + (err.message || '文件格式不对'), 'error');
    }
  }

  async function onWipe() {
    if (!window.confirm('清空全部配方？建议先导出备份。此操作不可撤销。')) return;
    try { await Store.clear(); } catch (err) { toast('清空失败', 'error'); return; }
    state.current = null;
    state.result = null;
    const sec = $('#result');
    if (sec) sec.hidden = true;
    await refreshRecords();
    toast('已清空');
  }

  function bindImport() {
    const imp = $('#import-file');
    if (!imp) return;
    if (imp.tagName === 'INPUT') {
      imp.addEventListener('change', function (e) {
        const f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (f) importFile(f);
      });
      return;
    }
    imp.addEventListener('click', function () {
      let inp = $('#import-file-picker');
      if (!inp) {
        inp = document.createElement('input');
        inp.type = 'file';
        inp.id = 'import-file-picker';
        inp.accept = '.zip,.json,application/zip,application/json';
        inp.hidden = true;
        document.body.appendChild(inp);
        inp.addEventListener('change', function (e) {
          const f = e.target.files && e.target.files[0];
          e.target.value = '';
          if (f) importFile(f);
        });
      }
      inp.click();
    });
  }

  /* ---------------- 绑定与初始化 ---------------- */
  function bind() {
    on('#new-btn', 'click', onNew);
    on('#history-btn', 'click', function () { showView('history'); });
    on('#settings-btn', 'click', function () { showView('settings'); });
    on('#setup-open', 'click', function () { showView('settings'); });
    on('#add-card', 'click', function () {
      const c = blankCard();
      state.cards.push(c);
      renderCards();
      focusCard(c.id);
      scheduleDraft();
    });
    on('#generate', 'click', onGenerate);
    on('#result-title', 'input', function (e) {
      if (state.result) state.result.title = e.target.value;
    });
    on('#save', 'click', onSave);
    on('#image', 'click', onResultImage);
    on('#copy', 'click', onResultCopy);

    on('#detail-back', 'click', function () { showView('history'); });
    on('#detail-image', 'click', onDetailImage);
    on('#detail-copy', 'click', onDetailCopy);
    on('#detail-delete', 'click', onDetailDelete);

    on('#settings-form', 'submit', function (e) {
      e.preventDefault();
      persistSettings(false);
    });
    on('#test-ai', 'click', testAI);
    on('#export-zip', 'click', exportZip);
    bindImport();
    on('#wipe', 'click', onWipe);
    on('#settings-back', 'click', function () {
      persistSettings(true);
      showView(state.prevView === 'settings' ? 'new' : state.prevView);
    });
  }

  async function init() {
    if (!Store || !AI || !Table) {
      if (document.body) {
        document.body.insertBefore(node('p', 'warn-note', '脚本加载失败，请刷新重试。'), document.body.firstChild);
      }
      return;
    }
    state.settings = Store.getSettings();
    const draft = loadDraft();
    state.cards = (draft && draft.length) ? draft : commonCards().concat([blankCard()]);

    const gen = $('#generate');
    state.genLabel = (gen && (gen.textContent || '').trim()) || '生成配方';

    bind();
    renderCards();
    refreshSetupLine();
    showView('new');
    await refreshRecords();

    const v = $('#app-version');
    if (v) v.textContent = APP_VERSION;

    /* 调试：window.__dumpPrompt() → {system, user} */
    window.__dumpPrompt = function () {
      const T = window.CoffeeTable;
      return {
        system: T ? T.PROMPT : '',
        user: T ? T.buildUserMessage(state.cards, collectFacts()) : ''
      };
    };

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* 离线壳注册失败不影响使用 */ });
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
