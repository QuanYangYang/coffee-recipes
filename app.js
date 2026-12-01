/* 咖啡配方生成器 v3 - 页面逻辑（原生 JS，无框架）
 * 条件 = 关键词 + 补充；AI 一次生成主配方与次要配方；两份分开保存。
 */
(function () {
  'use strict';

  const E = window.CoffeeRecipe;
  const S = window.CoffeeSearch;
  const Store = window.CoffeeStorage;
  const AI = window.CoffeeAI;
  const Lib = window.CoffeeLibrary;
  const Share = window.CoffeeShare;
  const Common = window.CoffeeCommon;

  const DRAFT_KEY = 'coffee.draft.v3';
  const OLD_DRAFT_KEY = 'coffee.draft.v1';
  const $ = function (sel) { return document.querySelector(sel); };
  const $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };

  const PRESETS = {
    'deepseek-reasoner': { endpoint: 'https://api.deepseek.com', model: 'deepseek-reasoner' },
    'deepseek-chat': { endpoint: 'https://api.deepseek.com', model: 'deepseek-chat' }
  };

  const state = {
    view: 'composer',
    prevView: 'composer',
    recipes: [],
    pair: null,
    current: null,
    search: '',
    settings: null,
    imageTarget: null,
    infoTarget: null,
    conditions: [],
    common: [],
    generating: false,
    savedIds: {},
    draftTimer: null,
    saveTimer: null,
    toastTimer: null
  };

  function uid() { return 'c_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7); }

  function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function showToast(message, type) {
    const t = $('#toast');
    t.textContent = message;
    t.className = 'toast show' + (type === 'error' ? ' error' : '');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { t.className = 'toast'; }, type === 'error' ? 4200 : 2400);
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function normKey(value) {
    return String(value || '').trim().toLowerCase()
      .replace(/[\u3000\s]+/g, '')
      .replace(/[，。,.、；;：:！!？?（）()\[\]【】"'“”‘’]/g, '');
  }

  function showView(name) {
    if (name !== state.view) state.prevView = state.view;
    state.view = name;
    ['composer', 'history', 'detail', 'settings'].forEach(function (v) {
      const el = $('#view-' + v);
      if (el) el.classList.toggle('hidden', v !== name);
    });
    if (name === 'history') refreshHistory();
    if (name === 'settings') { loadSettingsForm(); updateStorageInfo(); }
    if (name === 'composer') refreshSetupBanner();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function roleName(role) { return role === 'secondary' ? '次要配方' : '主配方'; }

  /* ---------------- 条件 ---------------- */
  function blankCondition(keyword) {
    return { id: uid(), label: keyword || '', value: '', images: [] };
  }

  function defaultConditions() {
    return [blankCondition(), blankCondition()];
  }

  function ensureConditionRows() {
    if (!state.conditions.length) state.conditions = defaultConditions();
    while (state.conditions.length < 2) state.conditions.push(blankCondition());
  }

  function saveDraft() {
    clearTimeout(state.draftTimer);
    state.draftTimer = setTimeout(function () {
      const data = {
        conditions: state.conditions.map(function (c) {
          return {
            label: c.label, value: c.value,
            known: c.known || null,
            images: (c.images || []).map(function (i) { return { name: i.name, caption: i.caption }; })
          };
        })
      };
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(data)); } catch (err) { /* 忽略配额/隐私模式 */ }
    }, 260);
  }

  function loadDraft() {
    let data = null;
    try {
      const raw = localStorage.getItem(DRAFT_KEY) || localStorage.getItem(OLD_DRAFT_KEY);
      if (raw) data = JSON.parse(raw);
    } catch (err) { data = null; }
    if (!data) { state.conditions = defaultConditions(); return; }
    if (Array.isArray(data.conditions) && data.conditions.length) {
      state.conditions = data.conditions.map(function (c) {
        return {
          id: uid(),
          label: c.label || c.keyword || '',
          value: c.value || c.detail || '',
          known: c.known || null,
          images: (c.images || []).map(function (i) {
            return { dataUrl: '', name: i.name || '', caption: i.caption || '' };
          }).filter(function (i) { return i.caption; })
        };
      });
    } else {
      state.conditions = defaultConditions();
    }
    // v1 草稿只有一个 freeText：迁移成一条“饮品”条件，避免旧草稿丢失
    if (data.freeText && String(data.freeText).trim()) {
      state.conditions.unshift(blankCondition('饮品'));
      state.conditions[0].value = String(data.freeText).trim();
    }
    ensureConditionRows();
  }

  function renderConditionImages(c, wrap) {
    wrap.innerHTML = '';
    (c.images || []).forEach(function (img, index) {
      const thumb = node('div', 'thumb');
      if (img.dataUrl) {
        const im = node('img');
        im.src = img.dataUrl;
        im.alt = img.caption || img.name || '商品图片';
        thumb.appendChild(im);
      } else {
        thumb.appendChild(node('div', 'cap', '图片仅本次会话保留'));
      }
      const cap = node('input', 'cap');
      cap.type = 'text';
      cap.placeholder = '图片备注（可选）';
      cap.value = img.caption || '';
      cap.maxLength = 60;
      cap.addEventListener('input', function () { img.caption = cap.value; saveDraft(); });
      thumb.appendChild(cap);
      const rm = node('button', 'rm', '×');
      rm.type = 'button';
      rm.title = '移除图片';
      rm.setAttribute('aria-label', '移除图片');
      rm.addEventListener('click', function () {
        c.images.splice(index, 1);
        renderConditions();
        saveDraft();
      });
      thumb.appendChild(rm);
      wrap.appendChild(thumb);
    });
  }

  function matchedLibrary(c) {
    if (!Lib) return null;
    const text = String(c.value || '').trim() || String(c.label || '').trim();
    return text ? Lib.match(text, c.label) : null;
  }

  function renderInfoButton(c, wrap) {
    if (!wrap) return;
    wrap.innerHTML = '';
    const entry = matchedLibrary(c);
    if (!entry) {
      if (c.known) c.known = null;
      return;
    }
    if (c.known && c.known.id !== entry.id) c.known = null;
    const btn = node('button', 'cond-info', c.known ? '已录入信息 · ' + entry.label : '已录入信息');
    btn.type = 'button';
    btn.title = '查看已录入的 ' + entry.label + ' 参数';
    btn.setAttribute('aria-label', '查看已录入信息：' + entry.label);
    btn.addEventListener('click', function () { openInfo(c, entry); });
    wrap.appendChild(btn);
  }

  function openInfo(c, entry) {
    state.infoTarget = { c: c, entry: entry };
    $('#info-title').textContent = entry.label;
    $('#info-sub').textContent = (c.label || '条件') + ' · 已录入参数（本地）';
    const dl = $('#info-specs');
    dl.innerHTML = '';
    (entry.specs || []).forEach(function (s) {
      dl.appendChild(node('dt', '', s.label));
      dl.appendChild(node('dd', '', s.value));
    });
    $('#info-notes').textContent = entry.notes || '';
    $('#info-send').checked = !c.known || c.known.enabled !== false;
    $('#info-modal').classList.remove('hidden');
  }

  function closeInfo() {
    $('#info-modal').classList.add('hidden');
    state.infoTarget = null;
  }

  function applyInfo() {
    const target = state.infoTarget;
    if (!target) { closeInfo(); return; }
    const entry = target.entry;
    if ($('#info-send').checked) {
      target.c.known = {
        id: entry.id, label: entry.label, kind: entry.kind,
        specs: entry.specs.slice(), notes: entry.notes || '', enabled: true
      };
    } else {
      target.c.known = null;
    }
    closeInfo();
    renderConditions();
    saveDraft();
  }

  /* 历史里同关键词出现过的补充说明，按次数和最近使用排序 */
  function detailSuggestions(keyword) {
    const key = normKey(keyword);
    if (!key) return [];
    const map = {};
    (state.recipes || []).forEach(function (r) {
      const conds = (r.inputs && r.inputs.conditions) || [];
      conds.forEach(function (c) {
        const k = normKey(c.label || c.keyword);
        if (k !== key) return;
        const v = String(c.value || c.detail || '').trim();
        if (!v) return;
        if (!map[v]) map[v] = { value: v, count: 0, last: 0 };
        map[v].count += 1;
        map[v].last = Math.max(map[v].last, Date.parse(r.updatedAt || r.createdAt) || 0);
      });
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.count - a.count || b.last - a.last; })
      .slice(0, 8);
  }

  function refreshDetailMenu(c, dom) {
    const items = detailSuggestions(c.label);
    dom.menu.innerHTML = '';
    if (!items.length) {
      dom.btn.classList.add('hidden');
      dom.menu.classList.add('hidden');
      return;
    }
    dom.btn.classList.remove('hidden');
    items.forEach(function (it) {
      const b = node('button', 'cond-detail-item', it.value);
      b.type = 'button';
      b.title = '填入这条历史补充';
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () {
        c.value = it.value;
        dom.input.value = it.value;
        dom.menu.classList.add('hidden');
        renderInfoButton(c, dom.info);
        saveDraft();
        dom.input.focus();
      });
      dom.menu.appendChild(b);
    });
  }

  function commonOf(c) {
    return Common ? Common.has({ label: c.label, value: c.value }) : false;
  }

  function updateCommonBtn(btn, c) {
    const active = commonOf(c);
    btn.textContent = active ? '★ 已常用' : '☆ 常用';
    btn.classList.toggle('active', active);
    btn.title = active ? '从常用条件移除（缓存前缀）' : '存为常用条件（放进缓存前缀）';
  }

  function renderCommon() {
    const wrap = $('#common-bar');
    if (!wrap) return;
    const list = state.common || [];
    wrap.innerHTML = '';
    const head = node('div', 'common-head');
    head.appendChild(node('span', 'common-title', '常用条件（缓存前缀）'));
    head.appendChild(node('span', 'common-count', list.length ? list.length + ' 条' : '0 条'));
    wrap.appendChild(head);
    if (!list.length) {
      wrap.appendChild(node('p', 'hint', '还没有常用条件。填好一行后点「☆ 常用」，之后每次生成都会把它放进固定前缀。'));
      return;
    }
    const chips = node('div', 'common-chips');
    list.forEach(function (item) {
      const chip = node('span', 'common-chip');
      const label = node('button', 'common-chip-main', (item.label || '补充') + (item.value ? ' · ' + item.value : ''));
      label.type = 'button';
      label.title = '填入一个条件';
      label.addEventListener('click', function () {
        const exists = state.conditions.find(function (c) {
          return normKey(c.label) === normKey(item.label) && normKey(c.value) === normKey(item.value);
        });
        if (exists) {
          const row = document.querySelector('.cond-row[data-id="' + exists.id + '"]');
          const input = row && row.querySelector('.cond-label');
          if (input) input.focus();
          return;
        }
        const c = blankCondition(item.label);
        c.value = item.value || '';
        c.known = item.known || null;
        state.conditions.push(c);
        renderConditions();
        saveDraft();
      });
      const rm = node('button', 'common-chip-remove', '×');
      rm.type = 'button';
      rm.title = '从常用条件移除';
      rm.setAttribute('aria-label', '移除常用条件 ' + (item.label || ''));
      rm.addEventListener('click', function () {
        state.common = Common.remove(item.id);
        renderCommon();
        renderConditions();
      });
      chip.appendChild(label);
      chip.appendChild(rm);
      chips.appendChild(chip);
    });
    wrap.appendChild(chips);
  }

  function renderConditions() {
    const wrap = $('#conditions');
    wrap.innerHTML = '';
    state.conditions.forEach(function (c) {
      const row = node('div', 'cond-row');
      row.dataset.id = c.id;

      const label = node('input', 'text-input cond-label');
      label.type = 'text';
      label.placeholder = '关键词';
      label.value = c.label || '';
      label.setAttribute('list', 'label-suggestions');
      label.setAttribute('aria-label', '条件关键词');

      const detailWrap = node('div', 'cond-detail-wrap');
      const value = node('input', 'text-input cond-value');
      value.type = 'text';
      value.placeholder = '补充';
      value.value = c.value || '';
      value.setAttribute('aria-label', '条件补充');
      const toggle = node('button', 'cond-detail-toggle', '▾');
      toggle.type = 'button';
      toggle.title = '从历史记录选择同关键词的补充';
      toggle.setAttribute('aria-label', '选择历史补充');
      const menu = node('div', 'cond-detail-menu hidden');
      detailWrap.appendChild(value);
      detailWrap.appendChild(toggle);
      detailWrap.appendChild(menu);

      const info = node('div', 'cond-info-wrap');
      const dom = { menu: menu, btn: toggle, input: value, info: info };
      const commonBtn = node('button', 'cond-common');
      commonBtn.type = 'button';
      updateCommonBtn(commonBtn, c);
      commonBtn.addEventListener('click', function () {
        if (!String(c.label || '').trim() && !String(c.value || '').trim()) {
          showToast('先填关键词或补充，再存为常用', 'error');
          return;
        }
        const res = Common.toggle({ label: c.label, value: c.value, known: c.known });
        state.common = res.items;
        renderCommon();
        updateCommonBtn(commonBtn, c);
        showToast(res.active ? '已存为常用条件，会进入缓存前缀' : '已从常用条件移除');
      });

      label.addEventListener('input', function () {
        c.label = label.value;
        refreshDetailMenu(c, dom);
        renderInfoButton(c, info);
        updateCommonBtn(commonBtn, c);
        saveDraft();
      });
      value.addEventListener('input', function () {
        c.value = value.value;
        renderInfoButton(c, info);
        updateCommonBtn(commonBtn, c);
        saveDraft();
      });
      toggle.addEventListener('click', function (e) {
        e.stopPropagation();
        refreshDetailMenu(c, dom);
        if (!detailSuggestions(c.label).length) return;
        const open = !menu.classList.contains('hidden');
        $$('.cond-detail-menu').forEach(function (m) { m.classList.add('hidden'); });
        if (!open) menu.classList.remove('hidden');
      });
      value.addEventListener('focus', function () {
        refreshDetailMenu(c, dom);
        if (detailSuggestions(c.label).length && menu.classList.contains('hidden')) {
          // 不自动弹出，避免挡住键盘；点右侧 ▾ 才展开
        }
      });

      refreshDetailMenu(c, dom);
      renderInfoButton(c, info);

      const attach = node('button', 'icon-btn', '📷');
      attach.type = 'button';
      attach.title = '导入商品图片';
      attach.setAttribute('aria-label', '为「' + (c.label || '条件') + '」导入商品图片');
      attach.addEventListener('click', function () {
        state.imageTarget = c.id;
        if ((c.images || []).length >= 3) { showToast('每个条件最多 3 张图片', 'error'); return; }
        $('#file-image').click();
      });

      const rm = node('button', 'icon-btn', '✕');
      rm.type = 'button';
      rm.title = '删除这个条件';
      rm.setAttribute('aria-label', '删除条件');
      rm.addEventListener('click', function () {
        state.conditions = state.conditions.filter(function (x) { return x.id !== c.id; });
        ensureConditionRows();
        renderConditions();
        saveDraft();
      });

      const images = node('div', 'cond-images');
      renderConditionImages(c, images);

      const actions = node('div', 'cond-actions');
      actions.appendChild(commonBtn);
      actions.appendChild(info);

      row.appendChild(label);
      row.appendChild(detailWrap);
      row.appendChild(attach);
      row.appendChild(rm);
      row.appendChild(actions);
      row.appendChild(images);
      wrap.appendChild(row);
    });
  }

  function addCondition(keyword) {
    const c = blankCondition(keyword || '');
    state.conditions.push(c);
    renderConditions();
    saveDraft();
    const rows = $$('.cond-row');
    const last = rows[rows.length - 1];
    if (last) {
      const input = last.querySelector(keyword ? '.cond-value' : '.cond-label');
      if (input) input.focus();
    }
  }

  function quickAdd(keyword) {
    const found = state.conditions.find(function (c) { return normKey(c.label) === normKey(keyword); });
    if (found) {
      const row = document.querySelector('.cond-row[data-id="' + found.id + '"]');
      const input = row && row.querySelector('.cond-value');
      if (input) input.focus();
      return;
    }
    addCondition(keyword);
  }

  function collectInput() {
    const conditions = state.conditions
      .filter(function (c) { return String(c.label || '').trim() || String(c.value || '').trim(); })
      .map(function (c) {
        return {
          key: String(c.label || '').trim() || '补充',
          label: String(c.label || '').trim() || '补充',
          value: String(c.value || '').trim(),
          known: c.known && c.known.enabled !== false ? {
            id: c.known.id, label: c.known.label, kind: c.known.kind,
            specs: (c.known.specs || []).slice(), notes: c.known.notes || ''
          } : null,
          images: (c.images || []).filter(function (i) { return i.dataUrl || i.caption; })
        };
      });
    return { conditions: conditions, common: (state.common || []).slice() };
  }

  /* ---------------- 图片 ---------------- */
  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        try {
          const max = 1280;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (!w || !h) throw new Error('图片尺寸无效');
          if (w > max || h > max) {
            const scale = max / Math.max(w, h);
            w = Math.round(w * scale);
            h = Math.round(h * scale);
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          URL.revokeObjectURL(url);
          resolve({ dataUrl: dataUrl, name: file.name || '图片', caption: '' });
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
      img.src = url;
    });
  }

  async function onPickImages(files) {
    const target = state.conditions.find(function (c) { return c.id === state.imageTarget; });
    if (!target) return;
    target.images = target.images || [];
    const room = 3 - target.images.length;
    if (room <= 0) { showToast('每个条件最多 3 张图片', 'error'); return; }
    const list = Array.prototype.slice.call(files, 0, room);
    for (const file of list) {
      if (!/^image\//.test(file.type)) { showToast('请选择图片文件', 'error'); continue; }
      if (file.size > 8 * 1024 * 1024) { showToast('单张图片请小于 8MB', 'error'); continue; }
      try {
        target.images.push(await compressImage(file));
      } catch (err) {
        showToast(err.message || '图片处理失败', 'error');
      }
    }
    renderConditions();
    saveDraft();
  }

  /* ---------------- 配方渲染 ---------------- */
  function collectImages(recipe) {
    const out = [];
    const conds = (recipe.inputs && recipe.inputs.conditions) || [];
    conds.forEach(function (c) {
      (c.images || []).forEach(function (img) {
        if (img && (img.dataUrl || img.caption)) out.push(img);
      });
    });
    return out;
  }

  function renderRecipeBody(container, recipe) {
    container.innerHTML = '';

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

    const knownConds = ((recipe.inputs && recipe.inputs.conditions) || []).filter(function (c) { return c.known; });
    if (knownConds.length) {
      const sec = node('section', 'recipe-section');
      sec.appendChild(node('h3', null, '已录入参数'));
      knownConds.forEach(function (c) {
        const box = node('div', 'known-box');
        box.appendChild(node('b', null, c.known.label));
        (c.known.specs || []).forEach(function (s) {
          box.appendChild(node('span', 'known-spec', s.label + ' ' + s.value));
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

    const images = collectImages(recipe);
    if (images.length) {
      const sec = node('section', 'recipe-section');
      sec.appendChild(node('h3', null, '参考图片'));
      const wrap = node('div', 'recipe-images');
      images.forEach(function (img) {
        if (!img.dataUrl) return;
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

  function isSaved(recipe) {
    if (!recipe) return false;
    return !!state.savedIds[recipe.id] || state.recipes.some(function (r) { return r.id === recipe.id; });
  }

  function updatePairStatus() {
    ['main', 'secondary'].forEach(function (role) {
      const card = document.querySelector('.pair-card[data-role="' + role + '"]');
      if (!card || !state.pair || !state.pair[role]) return;
      const r = state.pair[role];
      const saved = isSaved(r);
      const status = card.querySelector('.pair-status');
      if (status) status.textContent = saved ? '已保存到本机 · 修改名称会自动更新' : '尚未保存 · 可单独保存或换一版';
      const saveBtn = card.querySelector('.pair-save');
      if (saveBtn) saveBtn.textContent = saved ? '更新' : '保存';
      const del = card.querySelector('.pair-delete');
      if (del) del.classList.toggle('hidden', !saved);
    });
  }

  function makePairCard(role) {
    const r = state.pair && state.pair[role];
    if (!r) return null;
    const card = node('article', 'pair-card pair-' + role);
    card.dataset.role = role;

    const head = node('div', 'pair-card-head');
    head.appendChild(node('span', 'role-badge ' + role, roleName(role)));
    if (r.drink && r.drink.name) head.appendChild(node('span', 'badge', r.drink.name));
    card.appendChild(head);

    if (role === 'secondary' && (r.usedConditions || []).length) {
      card.appendChild(node('p', 'pair-used', '使用条件：' + r.usedConditions.join('、')));
    }

    const nameLabel = node('label', 'field-label', '配方名称（AI 起的，可改）');
    card.appendChild(nameLabel);
    const nameInput = node('input', 'text-input pair-name');
    nameInput.type = 'text';
    nameInput.maxLength = 80;
    nameInput.value = r.name || '';
    nameInput.setAttribute('aria-label', roleName(role) + '名称');
    nameInput.addEventListener('input', function () {
      if (state.pair && state.pair[role]) state.pair[role].name = nameInput.value;
      r.name = nameInput.value;
      if (isSaved(r)) scheduleNameSave(role);
    });
    card.appendChild(nameInput);

    if (r.summary) card.appendChild(node('p', 'pair-summary', r.summary));

    const body = node('div', 'pair-body');
    renderRecipeBody(body, r);
    card.appendChild(body);

    const actions = node('div', 'preview-actions');
    const save = node('button', 'primary pair-save', isSaved(r) ? '更新' : '保存');
    save.type = 'button';
    save.addEventListener('click', function () { saveRecipe(role); });
    actions.appendChild(save);

    const poster = node('button', 'secondary', '生成长图');
    poster.type = 'button';
    poster.addEventListener('click', function () { shareImage(r); });
    actions.appendChild(poster);

    const copy = node('button', 'ghost', '复制文本');
    copy.type = 'button';
    copy.addEventListener('click', function () { copyText(E.toText(r)); });
    actions.appendChild(copy);

    const del = node('button', 'ghost danger-text pair-delete', '删除');
    del.type = 'button';
    del.classList.toggle('hidden', !isSaved(r));
    del.addEventListener('click', function () { deleteRecipe(role); });
    actions.appendChild(del);
    card.appendChild(actions);

    card.appendChild(node('p', 'hint pair-status', isSaved(r) ? '已保存到本机 · 修改名称会自动更新' : '尚未保存 · 可单独保存或换一版'));
    return card;
  }

  function renderPair() {
    const list = $('#pair-list');
    if (!list) return;
    list.innerHTML = '';
    if (!state.pair) { $('#preview').classList.add('hidden'); return; }
    $('#preview').classList.remove('hidden');
    const main = makePairCard('main');
    if (main) list.appendChild(main);
    const secondary = makePairCard('secondary');
    if (secondary) list.appendChild(secondary);
    if (!secondary) {
      const box = node('div', 'pair-empty');
      box.appendChild(node('b', null, '这次没有次要配方'));
      const n = (state.pair.inputs && state.pair.inputs.conditions || []).length;
      box.appendChild(node('p', 'hint', n < 2
        ? '再加一个条件后重新生成，AI 会用至少两条条件给一杯新建议。'
        : 'AI 这次没有给出次要配方，可以换一版试试。'));
      list.appendChild(box);
    }
    const model = (state.pair.main && state.pair.main.ai && state.pair.main.ai.model) || 'API';
    const savedCount = ['main', 'secondary'].filter(function (role) { return state.pair[role] && isSaved(state.pair[role]); }).length;
    $('#preview-hint').textContent = '由 ' + model + ' 生成 · 共 ' + (state.pair.secondary ? 2 : 1) + ' 份 · 已保存 ' + savedCount + ' 份';
  }

  async function saveRecipe(role) {
    const r = state.pair && state.pair[role];
    if (!r) return;
    const card = document.querySelector('.pair-card[data-role="' + role + '"]');
    const nameInput = card && card.querySelector('.pair-name');
    const name = String((nameInput && nameInput.value) || r.name || '').trim();
    if (!name) { showToast('给' + roleName(role) + '起个名字', 'error'); if (nameInput) nameInput.focus(); return; }
    try {
      const rec = Object.assign({}, r, { name: name, updatedAt: new Date().toISOString() });
      rec.contentText = E.contentText(rec);
      await Store.put(rec);
      state.pair[role] = rec;
      state.savedIds[rec.id] = true;
      await refreshHistory();
      updatePairStatus();
      showToast('已保存「' + name + '」');
    } catch (err) {
      showToast('保存失败：' + (err.message || err), 'error');
    }
  }

  function scheduleNameSave(role) {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(async function () {
      const r = state.pair && state.pair[role];
      if (!r || !isSaved(r)) return;
      try {
        const rec = Object.assign({}, r, { updatedAt: new Date().toISOString() });
        rec.contentText = E.contentText(rec);
        await Store.put(rec);
        state.pair[role] = rec;
        await refreshHistory();
      } catch (err) { console.error(err); }
    }, 500);
  }

  async function deleteRecipe(role) {
    const r = state.pair && state.pair[role];
    if (!r) return;
    if (!window.confirm('删除「' + (r.name || roleName(role)) + '」？此操作不可撤销。')) return;
    if (isSaved(r)) await Store.remove(r.id);
    delete state.savedIds[r.id];
    await refreshHistory();
    updatePairStatus();
    showToast('已删除');
  }

  /* ---------------- 生成 ---------------- */
  async function onGenerate() {
    if (state.generating) return;
    const input = collectInput();
    const s = state.settings || Store.getSettings();
    if (!s.apiKey) {
      showToast('先到设置里填写 API Key', 'error');
      showView('settings');
      return;
    }
    const btn = $('#btn-generate');
    const oldText = btn.textContent;
    state.generating = true;
    btn.disabled = true;
    btn.textContent = '生成中…';
    $('#btn-regen-pair').disabled = true;
    try {
      const pair = await AI.generate(input, s);
      state.pair = pair;
      state.savedIds = {};
      renderPair();
      setTimeout(function () {
        const el = $('#preview');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 30);
    } catch (err) {
      if (err && err.httpStatus) console.warn('[generate]', err.message);
      else console.error(err);
      showToast('生成失败：' + (err.message || err), 'error');
    } finally {
      state.generating = false;
      btn.disabled = false;
      btn.textContent = oldText;
      $('#btn-regen-pair').disabled = false;
    }
  }

  function onRegenPair() {
    if (!state.pair) { onGenerate(); return; }
    if (!window.confirm('换一版会替换当前预览，已保存的配方不受影响。继续吗？')) return;
    onGenerate();
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { showToast('已复制'); })
        .catch(function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }
  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast('已复制'); }
    catch (err) { showToast('复制失败，请手动选择文本', 'error'); }
    document.body.removeChild(ta);
  }

  function safeName(name) {
    return String(name || '咖啡配方').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
  }
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  async function shareImage(recipe) {
    if (!recipe) return;
    if (!Share) { showToast('长图组件未加载', 'error'); return; }
    try {
      await Share.download(recipe);
      showToast('长图已生成');
    } catch (err) {
      console.error(err);
      showToast('长图生成失败：' + (err.message || err), 'error');
    }
  }

  /* ---------------- 历史 ---------------- */
  async function refreshHistory() {
    try {
      state.recipes = await Store.all();
    } catch (err) {
      console.error(err);
      state.recipes = [];
    }
    $('#history-count').textContent = String(state.recipes.length);
    renderHistory();
  }

  function renderHistory() {
    const list = $('#history-list');
    const empty = $('#history-empty');
    const q = state.search.trim();
    list.innerHTML = '';
    if (!state.recipes.length) {
      empty.classList.remove('hidden');
      empty.innerHTML = '';
      empty.appendChild(node('p', null, '还没有配方。'));
      empty.appendChild(node('p', 'hint', '回到新建，填几个条件，点「生成配方」。'));
      $('#search-meta').textContent = '';
      return;
    }
    const results = S.search(state.recipes, q);
    if (!results.length) {
      empty.classList.remove('hidden');
      empty.innerHTML = '';
      empty.appendChild(node('p', null, '没有匹配的配方'));
      empty.appendChild(node('p', 'hint', '换个关键词，或点「清空」看全部。'));
      $('#search-meta').textContent = '共 ' + state.recipes.length + ' 条，当前无匹配';
      return;
    }
    empty.classList.add('hidden');
    $('#search-meta').textContent = q
      ? '匹配 ' + results.length + ' / ' + state.recipes.length + ' 条'
      : '共 ' + state.recipes.length + ' 条';

    results.forEach(function (item) {
      const r = item.recipe;
      const card = node('button', 'history-card');
      card.type = 'button';
      const top = node('div', 'hc-top');
      const name = node('span', 'hc-name');
      name.innerHTML = S.highlight(r.name, q);
      top.appendChild(name);
      top.appendChild(node('span', 'hc-date', formatDate(r.updatedAt || r.createdAt)));
      card.appendChild(top);
      const snippet = node('div', 'hc-snippet');
      snippet.innerHTML = S.highlight(item.snippet || r.summary || '', q);
      card.appendChild(snippet);
      const tags = node('div', 'hc-tags');
      if (r.role === 'secondary') tags.appendChild(node('span', 'hc-tag role-tag', '次要配方'));
      else tags.appendChild(node('span', 'hc-tag role-tag', '主配方'));
      (r.tags || []).filter(function (t) { return t !== '主配方' && t !== '次要配方'; }).slice(0, 3).forEach(function (t) {
        tags.appendChild(node('span', 'hc-tag', t));
      });
      card.appendChild(tags);
      card.addEventListener('click', function () { openDetail(r.id); });
      list.appendChild(card);
    });
  }

  /* ---------------- 详情 ---------------- */
  async function openDetail(id) {
    const r = await Store.get(id);
    if (!r) { showToast('配方不存在或已删除', 'error'); refreshHistory(); return; }
    state.current = r;
    const body = $('#detail-body');
    body.innerHTML = '';
    body.appendChild(node('h2', 'detail-title', r.name));

    const meta = node('div', 'detail-meta');
    meta.appendChild(node('span', null, formatDate(r.updatedAt || r.createdAt)));
    meta.appendChild(node('span', null, roleName(r.role)));
    if (r.drink && r.drink.name) meta.appendChild(node('span', null, r.drink.name));
    meta.appendChild(node('span', null, r.ai ? ('API 生成 · ' + (r.ai.model || '')) : 'API 生成'));
    body.appendChild(meta);

    if (r.role === 'secondary' && (r.usedConditions || []).length) {
      body.appendChild(node('p', 'pair-used', '使用条件：' + r.usedConditions.join('、')));
    }
    if (r.summary) body.appendChild(node('p', 'preview-summary', r.summary));
    const content = node('div');
    renderRecipeBody(content, r);
    body.appendChild(content);

    const actions = node('div', 'detail-actions-row');
    const poster = node('button', 'secondary', '生成长图');
    poster.type = 'button';
    poster.addEventListener('click', function () { shareImage(r); });
    const copy = node('button', 'secondary', '复制文本');
    copy.type = 'button';
    copy.addEventListener('click', function () { copyText(E.toText(r)); });
    const exp = node('button', 'ghost', '导出 .txt');
    exp.type = 'button';
    exp.addEventListener('click', function () {
      downloadBlob(new Blob([E.toText(r)], { type: 'text/plain;charset=utf-8' }), safeName(r.name) + '.txt');
    });
    actions.appendChild(poster);
    actions.appendChild(copy);
    actions.appendChild(exp);
    body.appendChild(actions);

    showView('detail');
  }

  function editCurrent() {
    const r = state.current;
    if (!r) return;
    const conds = (r.inputs && r.inputs.conditions) || [];
    if (conds.length) {
      state.conditions = conds.map(function (c) {
        return {
          id: uid(),
          label: c.label || c.keyword || '',
          value: c.value || c.detail || '',
          known: c.known || null,
          images: (c.images || []).slice()
        };
      });
    }
    ensureConditionRows();
    state.pair = null;
    state.savedIds = {};
    renderConditions();
    renderPair();
    showView('composer');
    setTimeout(function () {
      $('#conditions').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  }

  async function deleteCurrent() {
    const r = state.current;
    if (!r) return;
    if (!window.confirm('删除「' + r.name + '」？此操作不可撤销。')) return;
    await Store.remove(r.id);
    state.current = null;
    state.pair = null;
    state.savedIds = {};
    await refreshHistory();
    showToast('已删除');
    showView('history');
  }

  /* ---------------- 设置 ---------------- */
  const PRESET_LABELS = {
    'deepseek-reasoner': 'DeepSeek · deepseek-reasoner（推理）',
    'deepseek-chat': 'DeepSeek · deepseek-chat（快速）'
  };

  function syncPreset() {
    const model = ($('#set-model').value || '').trim();
    const endpoint = ($('#set-endpoint').value || '').trim().replace(/\/+$/, '');
    let hit = 'custom';
    Object.keys(PRESETS).forEach(function (key) {
      if (PRESETS[key].model === model && PRESETS[key].endpoint.replace(/\/+$/, '') === endpoint) hit = key;
    });
    $('#model-preset').value = hit;
  }

  function loadSettingsForm() {
    const s = state.settings || Store.getSettings();
    state.settings = s;
    $('#set-endpoint').value = s.endpoint || '';
    $('#set-model').value = s.model || 'deepseek-reasoner';
    $('#set-key').value = s.apiKey || '';
    syncPreset();
    $('#ai-test-result').textContent = '';
  }

  function applyPreset() {
    const key = $('#model-preset').value;
    if (key === 'custom' || !PRESETS[key]) return;
    $('#set-endpoint').value = PRESETS[key].endpoint;
    $('#set-model').value = PRESETS[key].model;
  }

  function formSettings() {
    return {
      provider: 'api',
      endpoint: $('#set-endpoint').value.trim() || 'https://api.deepseek.com',
      model: $('#set-model').value.trim() || 'deepseek-reasoner',
      apiKey: $('#set-key').value.trim()
    };
  }

  function saveSettingsForm() {
    const s = formSettings();
    if (!/^https?:\/\//i.test(s.endpoint)) { showToast('接口地址要以 http:// 或 https:// 开头', 'error'); return; }
    if (!s.apiKey) { showToast('必须填写 DeepSeek API Key', 'error'); return; }
    state.settings = Store.saveSettings(s);
    refreshSetupBanner();
    showToast('设置已保存');
  }

  function refreshSetupBanner() {
    const s = state.settings || Store.getSettings();
    const el = $('#setup-banner');
    if (el) el.classList.toggle('hidden', !!s.apiKey);
  }

  async function testAI() {
    const s = formSettings();
    const out = $('#ai-test-result');
    if (!s.apiKey) { out.textContent = '先填写 DeepSeek API Key。'; return; }
    out.textContent = '测试中…';
    const r = await AI.testConnection(s);
    out.textContent = r.ok ? ('连接成功 · ' + (r.model || 'deepseek-reasoner')) : r.error;
  }

  async function updateStorageInfo() {
    const info = await Store.storageInfo();
    const kb = Math.round((info.approxBytes || 0) / 1024);
    $('#storage-info').textContent = '共 ' + info.count + ' 条配方，约 ' + kb + ' KB；存储模式：' + (info.mode === 'idb' ? 'IndexedDB' : '内存（关闭页面会丢失）');
  }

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
    const bin = atob(dataUrl.slice(idx + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function dateStamp() {
    const d = new Date();
    const p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  async function exportZip() {
    const fflate = window.fflate;
    if (!fflate) { showToast('压缩组件未加载，无法导出 ZIP', 'error'); return; }
    const recipes = await Store.all();
    if (!recipes.length) { showToast('还没有配方可导出', 'error'); return; }
    const files = {};
    const data = { app: 'coffee-recipes', version: 3, exportedAt: new Date().toISOString(), recipes: [] };
    for (const r of recipes) {
      const copy = JSON.parse(JSON.stringify(r));
      const conds = (copy.inputs && copy.inputs.conditions) || [];
      for (const c of conds) {
        for (let i = 0; i < (c.images || []).length; i++) {
          const img = c.images[i];
          if (!img.dataUrl) continue;
          const bytes = dataUrlBytes(img.dataUrl);
          if (!bytes) continue;
          const path = 'images/' + copy.id + '/' + i + '.jpg';
          files[path] = bytes;
          delete img.dataUrl;
          img.path = path;
        }
      }
      data.recipes.push(copy);
    }
    files['data.json'] = fflate.strToU8(JSON.stringify(data, null, 2));
    try {
      const zipped = fflate.zipSync(files, { level: 6 });
      downloadBlob(new Blob([zipped], { type: 'application/zip' }), '咖啡配方-' + dateStamp() + '.zip');
      showToast('已导出 ' + recipes.length + ' 条');
    } catch (err) {
      console.error(err);
      showToast('导出失败：' + (err.message || err), 'error');
    }
  }

  async function importFile(file) {
    const fflate = window.fflate;
    if (!fflate) { showToast('压缩组件未加载，无法导入', 'error'); return; }
    let recipes = null;
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
      if (isZip) {
        const un = fflate.unzipSync(buf);
        if (!un['data.json']) throw new Error('ZIP 里没有 data.json');
        const data = JSON.parse(fflate.strFromU8(un['data.json']));
        recipes = data.recipes || data;
        for (const r of recipes) {
          const conds = (r.inputs && r.inputs.conditions) || [];
          for (const c of conds) {
            for (const img of c.images || []) {
              if (img.path && un[img.path]) {
                img.dataUrl = 'data:image/jpeg;base64,' + bytesToBase64(un[img.path]);
                delete img.path;
              }
            }
          }
        }
      } else {
        const data = JSON.parse(fflate.strFromU8(buf));
        recipes = data.recipes || data;
      }
      if (!Array.isArray(recipes) || !recipes.length) throw new Error('文件里没有配方');
      const replace = window.confirm('导入 ' + recipes.length + ' 条配方。\n\n确定 = 覆盖全部（先清空现有）\n取消 = 合并（同 id 保留较新）');
      const res = await Store.importRecipes(recipes, { mode: replace ? 'replace' : 'merge' });
      await refreshHistory();
      updateStorageInfo();
      showToast('导入完成：新增/更新 ' + res.added + ' 条，跳过 ' + res.skipped + ' 条');
    } catch (err) {
      console.error(err);
      showToast('导入失败：' + (err.message || '文件格式不对'), 'error');
    }
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    $('#btn-home').addEventListener('click', function () {
      state.pair = null;
      state.current = null;
      state.savedIds = {};
      renderPair();
      showView('composer');
    });
    $('#btn-history').addEventListener('click', function () { showView('history'); });
    $('#btn-settings').addEventListener('click', function () { showView('settings'); });
    $('#btn-settings-back').addEventListener('click', function () { showView(state.prevView === 'settings' ? 'composer' : state.prevView); });
    $('#btn-new-from-history').addEventListener('click', function () {
      state.pair = null;
      renderPair();
      showView('composer');
    });
    $('#btn-add-cond').addEventListener('click', function () { addCondition(''); });
    $('#btn-generate').addEventListener('click', onGenerate);
    $('#btn-regen-pair').addEventListener('click', onRegenPair);
    $('#btn-setup').addEventListener('click', function () { showView('settings'); });
    $('#btn-back').addEventListener('click', function () { showView('history'); });
    $('#btn-detail-edit').addEventListener('click', editCurrent);
    $('#btn-detail-delete').addEventListener('click', deleteCurrent);
    $('#btn-info-close').addEventListener('click', closeInfo);
    $('#btn-info-ok').addEventListener('click', applyInfo);
    $('#info-modal').addEventListener('click', function (e) {
      if (e.target === $('#info-modal')) closeInfo();
    });

    $('#file-image').addEventListener('change', function (e) {
      const files = Array.prototype.slice.call(e.target.files || []);
      e.target.value = '';
      if (files.length) onPickImages(files);
    });

    const chips = ['咖啡机', '磨豆机', '咖啡豆', '牛奶', '风味', '颜色', '冰热', '杯量'];
    const chipWrap = $('#quick-chips');
    chips.forEach(function (label) {
      const b = node('button', 'chip', label);
      b.type = 'button';
      b.addEventListener('click', function () { quickAdd(label); });
      chipWrap.appendChild(b);
    });

    let searchTimer = null;
    $('#search-input').addEventListener('input', function (e) {
      const v = e.target.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { state.search = v; renderHistory(); }, 140);
    });
    $('#btn-clear-search').addEventListener('click', function () {
      $('#search-input').value = '';
      state.search = '';
      renderHistory();
      $('#search-input').focus();
    });

    $('#model-preset').addEventListener('change', applyPreset);
    $('#btn-save-settings').addEventListener('click', saveSettingsForm);
    $('#btn-test-ai').addEventListener('click', testAI);
    $('#btn-toggle-key').addEventListener('click', function () {
      const input = $('#set-key');
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      this.textContent = showing ? '显示' : '隐藏';
    });
    $('#btn-clear-key').addEventListener('click', async function () {
      $('#set-key').value = '';
      const next = Object.assign({}, state.settings, { apiKey: '' });
      state.settings = await Store.saveSettings(next);
      $('#ai-test-result').textContent = '已清除本机保存的 API Key';
      refreshSetupBanner();
    });
    $('#btn-export-zip').addEventListener('click', exportZip);
    $('#btn-import').addEventListener('click', function () { $('#file-import').click(); });
    $('#file-import').addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) importFile(file);
    });
    $('#btn-clear-all').addEventListener('click', async function () {
      if (!window.confirm('清空全部配方？建议先导出备份。此操作不可撤销。')) return;
      await Store.clear();
      state.pair = null;
      state.current = null;
      state.savedIds = {};
      await refreshHistory();
      updateStorageInfo();
      renderPair();
      showToast('已清空');
    });

    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('.cond-detail-wrap')) {
        $$('.cond-detail-menu').forEach(function (m) { m.classList.add('hidden'); });
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeInfo();
    });
  }

  async function init() {
    if (!E || !S || !Store || !AI) {
      document.body.insertBefore(node('p', 'warn-note', '脚本加载失败，请刷新重试。'), document.body.firstChild);
      return;
    }
    state.settings = Store.getSettings();
    state.common = Common ? Common.list() : [];
    loadDraft();
    renderCommon();
    renderConditions();
    bind();
    await refreshHistory();
    $('#app-version').textContent = '4.0.0';
    refreshSetupBanner();

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* 离线壳注册失败不影响使用 */ });
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
