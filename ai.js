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

  /* 主入口：generate({settings, userMessage}) → Promise<{text, model}> */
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
    const body = { model: model, messages: messages, temperature: 0.7, max_tokens: MAX_TOKENS };
    if (isReasoning({ model: model })) body.reasoning_effort = 'high';
    const conn = { endpoint: endpoint, apiKey: settings.apiKey };
    let r = await post(conn, body);
    if (r.status === 400) {
      /* 400 时去掉 reasoning_effort 重试一次；仍失败抛出。 */
      const retryBody = Object.assign({}, body);
      delete retryBody.reasoning_effort;
      r = await post(conn, retryBody);
    }
    if (!(r.status >= 200 && r.status < 300)) throw httpError(r.status, r.text);
    let envelope;
    try { envelope = JSON.parse(r.text); } catch (err) { throw new Error('API 返回的不是 JSON。'); }
    let choice = envelope && envelope.choices && envelope.choices[0];
    let content = choice && choice.message ? choice.message.content : '';
    if (typeof content !== 'string') content = '';
    if (!content.trim() && body.reasoning_effort) {
      /* 推理模型可能把 max_tokens 全花在 reasoning 上，content 为空（finish_reason=length）；
         去掉 reasoning_effort 再要一次，通常能拿到正文。 */
      const plainBody = Object.assign({}, body);
      delete plainBody.reasoning_effort;
      const r2 = await post(conn, plainBody);
      if (r2.status >= 200 && r2.status < 300) {
        try {
          const env2 = JSON.parse(r2.text);
          const c2 = env2 && env2.choices && env2.choices[0];
          const text2 = c2 && c2.message ? c2.message.content : '';
          if (typeof text2 === 'string' && text2.trim()) {
            return { text: text2.trim(), model: model };
          }
          choice = c2 || choice;
        } catch (err) { /* 保留第一次的 finish_reason 用于报错 */ }
      }
    }
    if (!content.trim()) {
      const reason = choice && choice.finish_reason;
      if (reason === 'length') throw new Error('模型返回为空：输出被截断（推理占满额度），请重试。');
      if (reason === 'content_filter') throw new Error('模型返回为空：内容被过滤，请调整条件。');
      throw new Error('模型返回为空' + (reason ? '（finish_reason=' + reason + '）' : ''));
    }
    return { text: content.trim(), model: model };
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