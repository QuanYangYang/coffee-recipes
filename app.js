/* 咖啡配方生成器 - 页面逻辑（原生 JS，无框架） */
(function () {
  'use strict';

  const E = window.CoffeeRecipe;
  const S = window.CoffeeSearch;
  const Store = window.CoffeeStorage;
  const AI = window.CoffeeAI;
  const Lib = window.CoffeeLibrary;
  const Share = window.CoffeeShare;

  const DRAFT_KEY = 'coffee.draft.v1';
  const $ = function (sel) { return document.querySelector(sel); };
  const $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };

  const state = {
    view: 'composer',
    prevView: 'composer',
    recipes: [],
    preview: null,
    editingId: null,
    current: null,
    search: '',
    settings: null,
    imageTarget: null,
    infoTarget: null,
    conditions: [],
    generating: false,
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

  /* ---------------- 条件 ---------------- */
  function defaultConditions() {
    return ['咖啡机', '磨豆机', '咖啡豆', '牛奶'].map(function (label) {
      return { id: uid(), label: label, value: '', images: [] };
    });
  }

  function ensureConditionRows() {
    const labels = ['咖啡机', '磨豆机', '咖啡豆', '牛奶'];
    const have = {};
    state.conditions.forEach(function (c) { have[c.label] = true; });
    labels.forEach(function (label) {
      if (!have[label]) state.conditions.push({ id: uid(), label: label, value: '', images: [] });
    });
    if (state.conditions.length < 4) {
      while (state.conditions.length < 4) state.conditions.push({ id: uid(), label: '', value: '', images: [] });
    }
  }

  function saveDraft() {
    clearTimeout(state.draftTimer);
    state.draftTimer = setTimeout(function () {
      const data = {
        freeText: $('#free-text') ? $('#free-text').value : '',
        conditions: state.conditions.map(function (c) {
          return {
            label: c.label, value: c.value,
            known: c.known || null,
            images: c.images.map(function (i) { return { name: i.name, caption: i.caption }; })
          };
        })
      };
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(data)); } catch (err) { /* 忽略配额/隐私模式 */ }
    }, 260);
  }

  function loadDraft() {
    let data = null;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) data = JSON.parse(raw);
    } catch (err) { data = null; }
    if (!data) {
      state.conditions = defaultConditions();
      return;
    }
    $('#free-text').value = data.freeText || '';
    if (Array.isArray(data.conditions) && data.conditions.length) {
      state.conditions = data.conditions.map(function (c) {
        return {
          id: uid(),
          label: c.label || '',
          value: c.value || '',
          known: c.known || null,
          images: (c.images || []).map(function (i) {
            return { dataUrl: '', name: i.name || '', caption: i.caption || '' };
          }).filter(function (i) { return i.caption; })
        };
      });
    } else {
      state.conditions = defaultConditions();
    }
    ensureConditionRows();
  }

  function renderConditionImages(c, wrap) {
    wrap.innerHTML = '';
    c.images.forEach(function (img, index) {
      const thumb = node('div', 'thumb');
      if (img.dataUrl) {
        const im = node('img');
        im.src = img.dataUrl;
        im.alt = img.caption || img.name || '商品图片';
        thumb.appendChild(im);
      } else {
        const ph = node('div', 'cap', '图片仅本次会话保留');
        thumb.appendChild(ph);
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
    return Lib && c.value ? Lib.match(c.value, c.label) : null;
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
      const dt = node('dt', '', s.label);
      const dd = node('dd', '', s.value);
      dl.appendChild(dt);
      dl.appendChild(dd);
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

  function renderConditions() {
    const wrap = $('#conditions');
    wrap.innerHTML = '';
    state.conditions.forEach(function (c) {
      const row = node('div', 'cond-row');
      row.dataset.id = c.id;

      const label = node('input', 'text-input cond-label');
      label.type = 'text';
      label.placeholder = '条件名';
      label.value = c.label || '';
      label.setAttribute('list', 'label-suggestions');
      label.setAttribute('aria-label', '条件名称');
      label.addEventListener('input', function () {
        c.label = label.value;
        renderInfoButton(c, info);
        saveDraft();
      });

      const value = node('input', 'text-input cond-value');
      value.type = 'text';
      value.placeholder = '型号 / 品种';
      value.value = c.value || '';
      value.setAttribute('aria-label', '条件内容');
      value.addEventListener('input', function () {
        c.value = value.value;
        renderInfoButton(c, info);
        saveDraft();
      });

      const info = node('div', 'cond-info-wrap');
      renderInfoButton(c, info);

      const attach = node('button', 'icon-btn', '📷');
      attach.type = 'button';
      attach.title = '导入商品图片';
      attach.setAttribute('aria-label', '为「' + (c.label || '条件') + '」导入商品图片');
      attach.addEventListener('click', function () {
        state.imageTarget = c.id;
        if (c.images.length >= 3) { showToast('每个条件最多 3 张图片', 'error'); return; }
        $('#file-image').click();
      });

      const rm = node('button', 'icon-btn', '✕');
      rm.type = 'button';
      rm.title = '删除这个条件';
      rm.setAttribute('aria-label', '删除条件');
      rm.addEventListener('click', function () {
        state.conditions = state.conditions.filter(function (x) { return x.id !== c.id; });
        renderConditions();
        saveDraft();
      });

      const images = node('div', 'cond-images');
      renderConditionImages(c, images);

      row.appendChild(label);
      row.appendChild(value);
      row.appendChild(attach);
      row.appendChild(rm);
      row.appendChild(info);
      row.appendChild(images);
      wrap.appendChild(row);
    });
  }

  function addCondition() {
    state.conditions.push({ id: uid(), label: '', value: '', images: [] });
    renderConditions();
    const rows = $$('.cond-row');
    const last = rows[rows.length - 1];
    if (last) {
      const input = last.querySelector('.cond-label');
      if (input) input.focus();
    }
  }

  function collectInput() {
    const conditions = state.conditions
      .filter(function (c) { return String(c.value || '').trim(); })
      .map(function (c) {
        return {
          key: String(c.label || '').trim() || '其他',
          label: String(c.label || '').trim() || '其他',
          value: String(c.value || '').trim(),
          known: c.known && c.known.enabled !== false ? {
            id: c.known.id, label: c.known.label, kind: c.known.kind,
            specs: (c.known.specs || []).slice(), notes: c.known.notes || ''
          } : null,
          images: c.images.filter(function (i) { return i.dataUrl || i.caption; })
        };
      });
    return { freeText: $('#free-text').value.trim(), conditions: conditions };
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
  function pill(label, value) {
    const p = node('span', 'param-pill');
    p.appendChild(node('b', null, label + '：'));
    p.appendChild(document.createTextNode(value));
    return p;
  }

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

  function renderPreview() {
    const r = state.preview;
    if (!r) return;
    $('#preview').classList.remove('hidden');
    $('#recipe-name').value = r.name || '';
    $('#preview-drink').textContent = r.drink ? r.drink.name : '';
    $('#preview-summary').textContent = r.summary || '';
    renderRecipeBody($('#preview-body'), r);
    const hint = [];
    if (r.ai) hint.push('由 ' + (r.ai.model || 'API') + ' 生成');
    hint.push(state.editingId ? '修改会自动保存' : '已自动保存到本机');
    $('#preview-hint').textContent = hint.join(' · ');
  }

  /* ---------------- 生成 / 自动保存 ---------------- */
  async function onGenerate(overwrite) {
    if (state.generating) return;
    const input = collectInput();
    const s = state.settings || Store.getSettings();
    if (!s.apiKey) {
      showToast('先到设置里填写 API Key', 'error');
      showView('settings');
      return;
    }
    const keepId = overwrite && state.preview ? state.preview.id : null;
    const btn = $('#btn-generate');
    const oldText = btn.textContent;
    state.generating = true;
    btn.disabled = true;
    btn.textContent = '生成中…';
    try {
      const r = await AI.generate(input, s);
      if (keepId) {
        const old = await Store.get(keepId);
        r.id = keepId;
        r.createdAt = old ? old.createdAt : r.createdAt;
      }
      state.preview = r;
      state.editingId = keepId || null;
      const nameInput = $('#recipe-name');
      if (nameInput) nameInput.value = r.name || '';
      await persistPreview(false);
      renderPreview();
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
    }
  }

  async function persistPreview(announce) {
    const r = state.preview;
    if (!r) return null;
    const name = ($('#recipe-name') && $('#recipe-name').value || '').trim() || r.name;
    if (!name) throw new Error('配方还没有名字');
    const now = new Date().toISOString();
    const rec = Object.assign({}, r, { name: name, updatedAt: now });
    rec.contentText = E.contentText(rec);
    await Store.put(rec);
    state.preview = rec;
    state.editingId = rec.id;
    await refreshHistory();
    if (announce) showToast('已保存');
    return rec;
  }

  function scheduleNameSave() {
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(function () {
      if (!state.preview || !state.editingId) return;
      persistPreview(false).catch(function (err) { console.error(err); });
    }, 500);
  }

  async function onDone() {
    if (!state.preview) return;
    if (!($('#recipe-name').value || '').trim()) {
      showToast('给这杯起个名字', 'error');
      $('#recipe-name').focus();
      return;
    }
    try {
      await persistPreview(false);
      showToast('已保存到本机');
      showView('history');
    } catch (err) {
      showToast(err.message || '保存失败', 'error');
    }
  }

  async function onRegen() {
    if (!state.preview || state.generating) return;
    if (!window.confirm('重新生成会用新结果覆盖当前配方，确定吗？')) return;
    await onGenerate(true);
  }

  async function onDeletePreview() {
    if (!state.preview) return;
    if (!window.confirm('删除「' + (state.preview.name || '这杯') + '」？此操作不可撤销。')) return;
    if (state.editingId) await Store.remove(state.editingId);
    state.preview = null;
    state.editingId = null;
    $('#preview').classList.add('hidden');
    await refreshHistory();
    showToast('已删除');
    showView('history');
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
      empty.appendChild(node('p', 'hint', '回到新建，写一句想喝的，点「生成配方」。'));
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
      (r.tags || []).slice(0, 4).forEach(function (t) { tags.appendChild(node('span', 'hc-tag', t)); });
      if (r.ai) tags.appendChild(node('span', 'hc-tag', 'AI'));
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
    if (r.drink && r.drink.name) meta.appendChild(node('span', null, r.drink.name));
    meta.appendChild(node('span', null, r.ai ? ('API 生成 · ' + (r.ai.model || '')) : 'API 生成'));
    body.appendChild(meta);

    if (r.summary) body.appendChild(node('p', 'preview-summary', r.summary));
    const content = node('div');
    renderRecipeBody(content, r);
    body.appendChild(content);

    const actions = node('div', 'detail-actions-row');
    const copy = node('button', 'secondary', '复制文本');
    copy.type = 'button';
    copy.addEventListener('click', function () { copyText(E.toText(r)); });
    const exp = node('button', 'ghost', '导出 .txt');
    exp.type = 'button';
    exp.addEventListener('click', function () {
      downloadBlob(new Blob([E.toText(r)], { type: 'text/plain;charset=utf-8' }), safeName(r.name) + '.txt');
    });
    const poster = node('button', 'secondary', '生成长图');
    poster.type = 'button';
    poster.addEventListener('click', function () { shareImage(r); });
    actions.appendChild(poster);
    actions.appendChild(copy);
    actions.appendChild(exp);
    body.appendChild(actions);

    showView('detail');
  }

  function editCurrent() {
    const r = state.current || state.preview;
    if (!r) return;
    state.preview = r;
    state.editingId = r.id;
    const conds = (r.inputs && r.inputs.conditions) || [];
    if (conds.length) {
      state.conditions = conds.map(function (c) {
        return {
          id: uid(),
          label: c.label || c.key || '',
          value: c.value || '',
          known: c.known || null,
          images: (c.images || []).slice()
        };
      });
    }
    ensureConditionRows();
    $('#free-text').value = (r.inputs && r.inputs.freeText) || '';
    renderConditions();
    renderPreview();
    showView('composer');
    setTimeout(function () {
      $('#preview').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  }

  async function deleteCurrent() {
    const r = state.current;
    if (!r) return;
    if (!window.confirm('删除「' + r.name + '」？此操作不可撤销。')) return;
    await Store.remove(r.id);
    state.current = null;
    state.preview = null;
    state.editingId = null;
    await refreshHistory();
    showToast('已删除');
    showView('history');
  }

  /* ---------------- 设置 ---------------- */
  function loadSettingsForm() {
    const s = state.settings || Store.getSettings();
    state.settings = s;
    $('#set-endpoint').value = s.endpoint || '';
    $('#set-model').value = s.model || '';
    $('#set-key').value = s.apiKey || '';
    $('#ai-test-result').textContent = '';
  }

  function formSettings() {
    return {
      provider: 'api',
      endpoint: $('#set-endpoint').value.trim() || 'https://api.deepseek.com',
      model: $('#set-model').value.trim() || 'deepseek-chat',
      apiKey: $('#set-key').value.trim()
    };
  }

  function saveSettingsForm() {
    const s = formSettings();
    if (!/^https?:\/\//i.test(s.endpoint)) { showToast('接口地址要以 http:// 或 https:// 开头', 'error'); return; }
    if (!s.apiKey) { showToast('必须填写 API Key', 'error'); return; }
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
    if (!s.apiKey) { out.textContent = '先填写 API Key。'; return; }
    out.textContent = '测试中…';
    const r = await AI.testConnection(s);
    out.textContent = r.ok ? '连接成功。' : r.error;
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
    const base64 = dataUrl.slice(idx + 1);
    const bin = atob(base64);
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
    const data = { app: 'coffee-recipes', version: 2, exportedAt: new Date().toISOString(), recipes: [] };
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
      state.editingId = null;
      state.preview = null;
      state.current = null;
      $('#preview').classList.add('hidden');
      showView('composer');
    });
    $('#btn-history').addEventListener('click', function () { showView('history'); });
    $('#btn-settings').addEventListener('click', function () { showView('settings'); });
    $('#btn-settings-back').addEventListener('click', function () { showView(state.prevView === 'settings' ? 'composer' : state.prevView); });
    $('#btn-new-from-history').addEventListener('click', function () { showView('composer'); });
    $('#btn-add-cond').addEventListener('click', addCondition);
    $('#btn-generate').addEventListener('click', function () { onGenerate(false); });
    $('#btn-setup').addEventListener('click', function () { showView('settings'); });
    $('#btn-done').addEventListener('click', onDone);
    $('#btn-share-image').addEventListener('click', function () { shareImage(state.preview); });
    $('#btn-regen').addEventListener('click', onRegen);
    $('#btn-delete').addEventListener('click', onDeletePreview);
    $('#recipe-name').addEventListener('input', scheduleNameSave);
    $('#btn-copy').addEventListener('click', function () {
      if (state.preview) copyText(E.toText(state.preview));
    });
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

    $('#free-text').addEventListener('input', saveDraft);
    $('#free-text').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); onGenerate(); }
    });

    const chips = ['冰拿铁', '热美式', '燕麦拿铁', '橙C美式', 'V60 手冲', '冷萃', '卡布奇诺'];
    const chipWrap = $('#quick-chips');
    chips.forEach(function (label) {
      const b = node('button', 'chip', label);
      b.type = 'button';
      b.addEventListener('click', function () { $('#free-text').value = label; saveDraft(); $('#free-text').focus(); });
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

    $('#btn-save-settings').addEventListener('click', saveSettingsForm);
    $('#btn-test-ai').addEventListener('click', testAI);
    $('#btn-toggle-key').addEventListener('click', function () {
      const input = $('#set-key');
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      this.textContent = showing ? '显示' : '隐藏';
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
      state.preview = null;
      state.editingId = null;
      state.current = null;
      await refreshHistory();
      updateStorageInfo();
      showToast('已清空');
    });
  }

  async function init() {
    if (!E || !S || !Store || !AI) {
      document.body.insertBefore(node('p', 'warn-note', '脚本加载失败，请刷新重试。'), document.body.firstChild);
      return;
    }
    state.settings = Store.getSettings();
    loadDraft();
    renderConditions();
    bind();
    await refreshHistory();
    $('#app-version').textContent = E.VERSION || '2.0.0';
    refreshSetupBanner();

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () { /* 离线壳注册失败不影响使用 */ });
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
