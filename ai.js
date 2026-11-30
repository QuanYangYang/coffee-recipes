/* 咖啡配方生成器 - 可选 AI 润色（OpenAI 兼容接口，浏览器直连） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.CoffeeAI = factory(root.CoffeeEngine);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Engine) {
  'use strict';

  const SYSTEM_PROMPT = [
    '你是专业咖啡师。请基于用户已有的本地配方做“润色”，不要改变饮品身份、设备与关键参数。',
    '硬规则：',
    '1. 只输出一个 JSON 对象，不要 Markdown、不要解释。',
    '2. JSON 结构：{"summary":"一句风味描述","steps":[{"title":"步骤名","detail":"做法"}],"notes":["提示"],"warnings":["注意"],"tags":["标签"]}。',
    '3. 步骤 3–7 步，每步 1–2 句，动词开头，可执行。',
    '4. 不得声称胶囊机/摩卡壶能产生 9 bar；不得编造设备不具备的功能。',
    '5. 水温、粉水比、奶温沿用用户给出的参数；不确定就写“按设备说明”。',
    '6. 全部使用简体中文；不要输出配方名称。'
  ].join('\n');

  function trimEnd(s) { return String(s || '').replace(/\/+$/, ''); }

  function chatUrl(endpoint) {
    const e = trimEnd(endpoint);
    if (!e) return '';
    if (/\/chat\/completions$/i.test(e)) return e;
    if (/\/v1$/i.test(e)) return e + '/chat/completions';
    return e + '/v1/chat/completions';
  }

  function modelsUrl(endpoint) {
    const e = trimEnd(endpoint);
    if (!e) return '';
    if (/\/v1$/i.test(e)) return e + '/models';
    return e + '/v1/models';
  }

  function friendlyError(status, bodyText) {
    let detail = '';
    try {
      const j = JSON.parse(bodyText);
      detail = (j.error && (j.error.message || j.error.code)) || j.message || '';
    } catch (err) { detail = String(bodyText || '').slice(0, 120); }
    if (status === 401 || status === 403) return 'API Key 无效或无权限（HTTP ' + status + '）。';
    if (status === 429) return '请求过于频繁或额度不足（HTTP 429）。';
    if (status === 404) return '接口地址或模型名不存在（HTTP 404）。';
    if (status >= 500) return '服务端错误（HTTP ' + status + '）。';
    return '请求失败（HTTP ' + status + '）' + (detail ? '：' + detail : '。');
  }

  function sanitizeList(list, max) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (x) { return typeof x === 'string' && x.trim(); })
      .map(function (x) { return x.trim(); })
      .slice(0, max || 8);
  }

  function sanitizeSteps(steps) {
    if (!Array.isArray(steps)) return [];
    return steps.filter(function (s) {
      return s && typeof s === 'object' && typeof s.title === 'string' && typeof s.detail === 'string' &&
        s.title.trim() && s.detail.trim();
    }).slice(0, 9).map(function (s) {
      return { title: s.title.trim().slice(0, 40), detail: s.detail.trim().slice(0, 400) };
    });
  }

  function parseJsonContent(text) {
    const raw = String(text || '').trim();
    if (!raw) throw new Error('AI 返回为空');
    try { return JSON.parse(raw); } catch (err) { /* 继续尝试提取代码块 */ }
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      try { return JSON.parse(fenced[1].trim()); } catch (err) { /* ignore */ }
    }
    const first = raw.indexOf('{');
    const last = raw.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try { return JSON.parse(raw.slice(first, last + 1)); } catch (err) { /* ignore */ }
    }
    throw new Error('AI 返回的不是有效 JSON');
  }

  function buildUserContent(recipe, settings) {
    const lines = [];
    lines.push('当前本地配方：');
    lines.push(Engine.toText(recipe));
    const conds = ((recipe.inputs && recipe.inputs.conditions) || []);
    if (conds.length) {
      lines.push('');
      lines.push('用户条件（含图片备注）：');
      for (const c of conds) {
        const imgs = (c.images || []).map(function (i) { return i.caption || ''; }).filter(Boolean);
        lines.push('- ' + (c.label || c.key || '条件') + '：' + (c.value || '') + (imgs.length ? '（图片备注：' + imgs.join('；') + '）' : ''));
      }
    }
    if (settings && settings.includeImages === false) {
      lines.push('');
      lines.push('注意：用户选择不发送图片，仅依据上述文字与备注。');
    }
    return lines.join('\n');
  }

  async function callChat(settings, messages, opts) {
    const options = opts || {};
    if (!settings || !settings.apiKey) throw new Error('未配置 API Key：请到「设置」填写。');
    const url = chatUrl(settings.endpoint);
    if (!url) throw new Error('未配置接口地址。');
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeout = setTimeout(function () { if (controller) controller.abort(); }, options.timeoutMs || 20000);
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + settings.apiKey
        },
        body: JSON.stringify({
          model: settings.model || 'deepseek-chat',
          temperature: 0.4,
          max_tokens: options.maxTokens || 900,
          response_format: { type: 'json_object' },
          messages: messages
        }),
        signal: controller ? controller.signal : undefined
      });
    } catch (err) {
      clearTimeout(timeout);
      if (err && err.name === 'AbortError') throw new Error('请求超时（20 秒）。');
      throw new Error('网络不可达，或该服务不允许浏览器跨域（CORS）。可改用本地生成。');
    }
    clearTimeout(timeout);
    const text = await res.text();
    if (!res.ok) throw new Error(friendlyError(res.status, text));
    return text;
  }

  async function testConnection(settings) {
    const url = modelsUrl(settings.endpoint);
    if (!settings || !settings.apiKey) return { ok: false, error: '未配置 API Key。' };
    if (!url) return { ok: false, error: '未配置接口地址。' };
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeout = setTimeout(function () { if (controller) controller.abort(); }, 12000);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { 'Authorization': 'Bearer ' + settings.apiKey },
        signal: controller ? controller.signal : undefined
      });
      clearTimeout(timeout);
      if (!res.ok) {
        const t = await res.text();
        return { ok: false, error: friendlyError(res.status, t) };
      }
      return { ok: true };
    } catch (err) {
      clearTimeout(timeout);
      if (err && err.name === 'AbortError') return { ok: false, error: '连接超时（12 秒）。' };
      return { ok: false, error: '网络不可达，或该服务不允许浏览器跨域（CORS）。' };
    }
  }

  async function refine(recipe, settings, opts) {
    if (!recipe) throw new Error('没有可润色的配方。');
    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildUserContent(recipe, settings) }
    ];
    const text = await callChat(settings, messages, opts);
    const envelope = JSON.parse(text);
    const content = envelope && envelope.choices && envelope.choices[0] && envelope.choices[0].message
      ? envelope.choices[0].message.content
      : '';
    const data = parseJsonContent(content);
    const steps = sanitizeSteps(data.steps);
    const out = Object.assign({}, recipe);
    if (typeof data.summary === 'string' && data.summary.trim()) out.summary = data.summary.trim().slice(0, 120);
    if (steps.length >= 2) out.steps = steps;
    const notes = sanitizeList(data.notes, 8);
    if (notes.length) out.notes = notes;
    const warnings = sanitizeList(data.warnings, 8);
    if (warnings.length) out.warnings = warnings;
    const tags = sanitizeList(data.tags, 8);
    if (tags.length) out.tags = tags;
    out.ai = {
      provider: 'openai-compatible',
      endpoint: settings.endpoint,
      model: settings.model || 'deepseek-chat',
      at: new Date().toISOString()
    };
    out.updatedAt = new Date().toISOString();
    if (Engine && typeof Engine.contentText === 'function') out.contentText = Engine.contentText(out);
    return out;
  }

  return {
    refine: refine,
    testConnection: testConnection,
    chatUrl: chatUrl,
    modelsUrl: modelsUrl,
    parseJsonContent: parseJsonContent,
    SYSTEM_PROMPT: SYSTEM_PROMPT
  };
});
