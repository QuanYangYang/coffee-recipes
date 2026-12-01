/* 饮品配方生成 v5.1 - 单表输出契约（提示词 / 条件消息 / Markdown 表格解析）
 * 浏览器：window.CoffeeTable；Node：module.exports
 * 纯函数、无网络、无依赖；parse 对任何输入都不抛异常。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoffeeTable = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PROMPT = '你是饮品研发工程师。根据用户给的条件做一杯饮品，条件都要用上。只用简体中文，只输出：\n## 饮品名\n| 环节 | 项目 | 设置 | 说明 |\n|---|---|---|---|\n「环节」只填：设备参数、加工标准、加工流程，按此顺序。每行写具体数值、档位或时间，并说明原因或观察标准；禁止“适量”“按机器预设”“自行调整”。不要寒暄、总结或代码块。';

  const STAGE_ALIAS = {
    '机器设置': '设备参数',
    '设备': '设备参数',
    '设备参数': '设备参数',
    '参数': '加工标准',
    '加工标准': '加工标准',
    '标准': '加工标准',
    '流程': '加工流程',
    '加工流程': '加工流程',
    '步骤': '加工流程'
  };

  function buildUserMessage(cards, facts) {
    const list = Array.isArray(cards) ? cards : [];
    const lines = [];
    const seen = Object.create(null);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c || typeof c !== 'object') continue;
      const keyword = String(c.keyword == null ? '' : c.keyword).trim();
      const detail = String(c.detail == null ? '' : c.detail).trim();
      let line = '';
      if (keyword && detail) line = '- ' + keyword + '：' + detail;
      else if (keyword) line = '- ' + keyword;
      else if (detail) line = '- 补充：' + detail;
      if (!line || seen[line]) continue;
      seen[line] = true;
      lines.push(line);
    }
    if (!lines.length) return '推荐一杯容易做的饮品。';
    let msg = '条件：\n' + lines.join('\n');
    // 本地设备库给出的已知参数：非空时附在条件之后，数值以库为准
    const extra = Array.isArray(facts) ? facts.filter(function (f) { return typeof f === 'string' && f.trim(); }) : [];
    if (extra.length) msg += '\n\n已知参数（以此为准，不要改写数值）：\n- ' + extra.join('\n- ');
    return msg;
  }

  /* 按未转义的 | 拆单元格；\| 还原为 |；去掉行首行尾的边界管道；每格 trim。 */
  function splitRow(line) {
    const s = String(line).trim();
    const parts = [];
    let cur = '';
    let endedWithPipe = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s.charAt(i);
      if (ch === '\\' && s.charAt(i + 1) === '|') {
        cur += '|';
        i++;
        endedWithPipe = false;
      } else if (ch === '|') {
        parts.push(cur);
        cur = '';
        endedWithPipe = true;
      } else {
        cur += ch;
        endedWithPipe = false;
      }
    }
    if (!endedWithPipe) parts.push(cur);
    if (parts.length && parts[0] === '') parts.shift();
    return parts.map(function (c) { return c.trim(); });
  }

  function isSeparator(cells) {
    if (!cells.length) return false;
    return cells.every(function (c) { return /^:?-+:?$/.test(c); });
  }

  function parse(text) {
    const raw = String(text || '');
    try {
      /* 剥掉代码围栏行（``` 开头，含 ```markdown 等变体） */
      const lines = raw.split(/\r?\n/).filter(function (ln) { return !/^\s*```/.test(ln); });

      let title = '饮品配方';
      for (let i = 0; i < lines.length; i++) {
        if (/^\s*##/.test(lines[i])) {
          title = lines[i].replace(/^\s*##+/, '').trim() || '饮品配方';
          break;
        }
      }

      /* 第一段连续以 | 开头的行（允许前导空格）视为表格 */
      let start = -1;
      for (let i = 0; i < lines.length; i++) {
        if (/^\s*\|/.test(lines[i])) { start = i; break; }
      }
      const rows = [];
      if (start >= 0) {
        let end = start;
        while (end < lines.length && /^\s*\|/.test(lines[end])) end++;
        const block = lines.slice(start, end);
        let first = 1; /* 第一行是表头 */
        if (block.length > 1 && isSeparator(splitRow(block[1]))) first = 2;
        for (let i = first; i < block.length; i++) {
          const cells = splitRow(block[i]);
          while (cells.length < 4) cells.push('');
          const stage = cells[0];
          const item = cells[1];
          const setting = cells[2];
          const note = cells.slice(3).join(' / ');
          if (!stage && !item && !setting && !note) continue; /* 全空行丢弃 */
          rows.push({ stage: STAGE_ALIAS[stage] || stage, item: item, setting: setting, note: note });
        }
      }
      if (rows.length) return { ok: true, title: title, rows: rows, raw: raw };
      return { ok: false, rows: [], raw: raw };
    } catch (err) {
      return { ok: false, rows: [], raw: raw };
    }
  }

  return {
    PROMPT: PROMPT,
    buildUserMessage: buildUserMessage,
    parse: parse
  };
});