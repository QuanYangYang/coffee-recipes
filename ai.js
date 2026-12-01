/* 饮品配方生成 v5.1 - 单表生成（直连 DeepSeek OpenAI 兼容接口）
 * 浏览器：window.CoffeeAI；Node：module.exports
 * 只负责把条件发给模型并取回 Markdown 表格文本；解析交给 CoffeeTable.parse。
 * 不包含本地模板兜底：生成失败就报错，由用户重试或改配置。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./table.js'));
  else root.CoffeeAI = factory(root.CoffeeTable);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Table) {
  'use strict';

  const DEFAULT_ENDPOINT = 'https://api.deepseek.com';
  const DEFAULT_MODEL = 'deepseek-flash';
  const TIMEOUT_MS = 180000;
  const MAX_TOKENS = 8192;
  /* 联网搜索用顶层参数 enable_search + search_options（仅 Qwen 系模型认；DeepSeek 官方接口不认，不能发）。
   * 400 错误文本命中此正则时，删掉这两个字段重发一次。 */
  const SEARCH_ERROR_RE = /enable_search|search_options|search_strategy|unknown.*(parameter|field)/i;

  /* 浏览器里 table.js 可能晚于 ai.js 加载，调用时再兜底取一次全局。
   * 注意：工厂函数闭包里没有 IIFE 的 root 参数，须用 globalThis 取全局。 */
  function getTable() {
    const g = typeof globalThis !== 'undefined' ? globalThis : {};
    const t = Table || g.CoffeeTable;
    if (!t || typeof t.PROMPT !== 'string') throw new Error('CoffeeTable 未加载：请先引入 table.js。');
    return t;
  }

  function trimEnd(s) { return String(s || '').replace(/\/+$/, ''); }

  function chatUrl(endpoint) {
    const e = trimEnd(endpoint);
    return e ? e + '/chat/completions' : '';
  }

  function modelsUrl(endpoint) {
    const e = trimEnd(endpoint);
    return e ? e + '/models' : '';
  }

  function isReasoning(settings) {
    const model = String((settings && settings.model) || '').toLowerCase();
    return model.indexOf('deepseek-flash') >= 0;
  }

  /* 联网搜索开关：settings.searchEnabled === true 且 model 以 qwen 开头（不区分大小写）才启用。
   * 注意与 isReasoning 的“包含”不同，这里是“前缀”匹配。 */
  function wantsSearch(settings, model) {
    return !!(settings && settings.searchEnabled === true) && /^qwen/i.test(String(model || ''));
  }

  function httpError(status, bodyText) {
    let detail = '';
    try {
      const j = JSON.parse(bodyText);
      detail = (j && j.error && j.error.message) || '';
    } catch (err) { detail = ''; }
    if (!detail) detail = String(bodyText || '').slice(0, 200);
    const e = new Error('HTTP ' + status + '：' + detail);
    e.httpStatus = status;
    return e;
  }

  async function post(settings, body) {
    const url = chatUrl(settings.endpoint);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(function () { if (controller) controller.abort(); }, TIMEOUT_MS);
    const headers = { 'Content-Type': 'application/json' };
    if (settings.apiKey) headers.Authorization = 'Bearer ' + settings.apiKey;
    let res;
    let text;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body),
        signal: controller ? controller.signal : undefined
      });
      text = await res.text();
    } catch (err) {
      clearTimeout(timer);
      if (err && err.name === 'AbortError') throw new Error('请求超时（180 秒）。');
      throw new Error('API 不可达：请检查地址、网络或代理设置。');
    }
    clearTimeout(timer);
    return { status: res.status, text: text };
  }

  function readEnvelope(text) {
    let envelope;
    try { envelope = JSON.parse(text); } catch (err) { throw new Error('API 返回的不是 JSON。'); }
    const choice = envelope && envelope.choices && envelope.choices[0];
    let content = choice && choice.message ? choice.message.content : '';
    if (typeof content !== 'string') content = '';
    return { choice: choice, content: content };
  }

  function emptyError(choice) {
    const reason = choice && choice.finish_reason;
    if (reason === 'length') return new Error('模型返回为空：输出被截断（推理占满额度），请重试。');
    if (reason === 'content_filter') return new Error('模型返回为空：内容被过滤，请调整条件。');
    return new Error('模型返回为空' + (reason ? '（finish_reason=' + reason + '）' : ''));
  }

  /* 主入口：generate({settings, userMessage}) → Promise<{text, model[, searchFallback]}>
   * 联网搜索：settings.searchEnabled === true 且 model 以 qwen 开头（不区分大小写）时，
   *   body 额外带 enable_search:true + search_options:{search_strategy:'turbo'}；
   *   其余情况（含 DeepSeek 官方接口）一律不带这两个字段。
   * 回退阶梯（每级最多重试一次，body 就地修改，不会重复发同一请求体；
   * 各级重试都在同一 body 上进行，不会丢掉 enable_search/search_options）：
   * 0. 400 且带搜索字段且错误文本命中 SEARCH_ERROR_RE：删掉 enable_search/search_options
   *    重发一次，最终成功时返回值加 searchFallback:true；仍失败继续走后续阶梯，照常抛 httpError
   * 1. 400 且带 reasoning_effort：删掉重发（兼容不认该参数的端点）
   * 2. 仍 400 且 max_tokens 偏高：降到 4096 重发（兼容自设上限的中转）
   * 3. 200 但 content 为空且带 reasoning_effort：删掉重发（推理吃掉额度）
   */
  async function generate(input) {
    const opts = input || {};
    const settings = opts.settings || {};
    const endpoint = String(settings.endpoint || DEFAULT_ENDPOINT);
    const model = String(settings.model || DEFAULT_MODEL);
    const T = getTable();
    const messages = [
      { role: 'system', content: T.PROMPT },
      { role: 'user', content: opts.userMessage }
    ];
    const body = { model: model, messages: messages, temperature: 0.5, max_tokens: MAX_TOKENS };
    if (isReasoning({ model: model })) body.reasoning_effort = 'high';
    let searchFallback = false;
    if (wantsSearch(settings, model)) {
      body.enable_search = true;
      body.search_options = { search_strategy: 'turbo' };
    }
    const conn = { endpoint: endpoint, apiKey: settings.apiKey };
    let r = await post(conn, body);
    if (r.status === 400 && body.enable_search && SEARCH_ERROR_RE.test(String(r.text || ''))) {
      delete body.enable_search;
      delete body.search_options;
      searchFallback = true;
      r = await post(conn, body);
    }
    if (r.status === 400) {
      const detail = String(r.text || '').toLowerCase();
      if (/max_tokens|maximum.*token|token.*(limit|exceed)/.test(detail) && body.max_tokens > 4096) {
        body.max_tokens = 4096;
        r = await post(conn, body);
      }
      if (r.status === 400 && body.reasoning_effort) {
        delete body.reasoning_effort;
        r = await post(conn, body);
      }
      if (r.status === 400 && body.max_tokens > 4096) {
        body.max_tokens = 4096;
        r = await post(conn, body);
      }
    }
    if (!(r.status >= 200 && r.status < 300)) throw httpError(r.status, r.text);
    let env = readEnvelope(r.text);
    if (!env.content.trim() && body.reasoning_effort) {
      delete body.reasoning_effort;
      const r2 = await post(conn, body);
      if (!(r2.status >= 200 && r2.status < 300)) throw httpError(r2.status, r2.text);
      env = readEnvelope(r2.text);
    }
    if (env.content.trim()) {
      const out = { text: env.content.trim(), model: model };
      if (searchFallback) out.searchFallback = true;
      return out;
    }
    throw emptyError(env.choice);
  }

  async function testConnection(settings) {
    const s = settings || {};
    const url = modelsUrl(s.endpoint || DEFAULT_ENDPOINT);
    if (!s.apiKey) return { ok: false, error: '未配置 API Key。' };
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(function () { if (controller) controller.abort(); }, 15000);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { Authorization: 'Bearer ' + s.apiKey },
        signal: controller ? controller.signal : undefined
      });
      const text = await res.text();
      clearTimeout(timer);
      if (!(res.status >= 200 && res.status < 300)) return { ok: false, error: httpError(res.status, text).message };
      let data = {};
      try { data = JSON.parse(text); } catch (err) { /* ignore */ }
      const first = data && data.data && data.data[0] && data.data[0].id;
      return { ok: true, model: first || s.model || DEFAULT_MODEL };
    } catch (err) {
      clearTimeout(timer);
      if (err && err.name === 'AbortError') return { ok: false, error: '连接超时（15 秒）。' };
      return { ok: false, error: 'API 不可达：请检查地址与网络。' };
    }
  }

  return {
    generate: generate,
    testConnection: testConnection,
    isReasoning: isReasoning,
    chatUrl: chatUrl,
    modelsUrl: modelsUrl
  };
});