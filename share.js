/*
 * 把一条配方画成可分享的长图（Canvas 2D，无外部依赖）。
 * 用法：CoffeeShare.toBlob(recipe).then(blob => ...)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoffeeShare = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const W = 750;
  const PAD = 48;
  const CONTENT = W - PAD * 2;
  const C = {
    bg: '#f4efe7',
    card: '#fffaf4',
    ink: '#2b1a12',
    soft: '#6f5a4b',
    accent: '#7a3f22',
    gold: '#b57a3c',
    line: '#e4d5c4',
    white: '#ffffff'
  };
  const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
  const MAX_H = 16000;

  function fmtDate(iso) {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    function p(n) { return String(n).padStart(2, '0'); }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function font(size, weight) { return (weight || 'normal') + ' ' + size + 'px ' + FONT; }

  function wrapLines(ctx, text, f, maxWidth) {
    ctx.font = f;
    const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!raw) return [''];
    const lines = [];
    let line = '';
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function paint(ctx, recipe, draw) {
    let y = 0;
    const heightRef = { y: 0 };

    function rect(x, yy, w, h, color, radius) {
      if (!draw) return;
      ctx.fillStyle = color;
      if (radius) {
        const r = Math.min(radius, w / 2, h / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, yy);
        ctx.arcTo(x + w, yy, x + w, yy + h, r);
        ctx.arcTo(x + w, yy + h, x, yy + h, r);
        ctx.arcTo(x, yy + h, x, yy, r);
        ctx.arcTo(x, yy, x + w, yy, r);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(x, yy, w, h);
      }
    }

    function text(str, x, yy, f, color, maxWidth) {
      const lines = wrapLines(ctx, str, f, maxWidth || CONTENT);
      if (draw) {
        ctx.font = f;
        ctx.fillStyle = color;
        ctx.textBaseline = 'top';
        lines.forEach(function (line, i) { ctx.fillText(line, x, yy + i * lineH(f)); });
      }
      return lines.length * lineH(f);
    }

    function lineH(f) {
      const m = /(\d+)px/.exec(f);
      return Math.round((m ? Number(m[1]) : 24) * 1.55);
    }

    function sectionTitle(title, gap) {
      y += gap == null ? 34 : gap;
      y += text(title, PAD, y, font(27, 'bold'), C.accent);
      y += 14;
      if (draw) {
        ctx.strokeStyle = C.line;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(PAD, y);
        ctx.lineTo(W - PAD, y);
        ctx.stroke();
      }
      y += 18;
    }

    function footerNote() {
      y += 20;
      if (draw) {
        ctx.strokeStyle = C.line;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(PAD, y);
        ctx.lineTo(W - PAD, y);
        ctx.stroke();
      }
      y += 18;
      y += text('API 生成 · 数据只存本机 · quanyangyang.github.io/coffee-recipes', PAD, y, font(18), C.soft);
      y += 30;
    }

    // 顶部深色头图
    const headH = 206;
    rect(0, 0, W, headH, C.accent);
    if (draw) {
      ctx.fillStyle = 'rgba(255,255,255,.10)';
      ctx.beginPath();
      ctx.arc(W - 86, 58, 110, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C.gold;
      ctx.font = font(20, 'bold');
      ctx.fillText('COFFEE RECIPE', PAD, 34);
    }
    y = 78;
    const nameLines = wrapLines(ctx, recipe.name || '未命名配方', font(38, 'bold'), CONTENT - 40);
    if (draw) {
      ctx.font = font(38, 'bold');
      ctx.fillStyle = C.white;
      nameLines.forEach(function (line, i) { ctx.fillText(line, PAD, y + i * 52); });
    }
    y += nameLines.length * 52 + 8;
    const drink = recipe.drink || {};
    const meta = [drink.temperature === 'iced' ? '冰饮' : (drink.temperature === 'hot' ? '热饮' : ''), drink.family || '', fmtDate(recipe.updatedAt || recipe.createdAt)].filter(Boolean).join(' · ');
    y += text(meta, PAD, y, font(19), '#e8d7c4', CONTENT - 20);

    // 白色内容卡
    const cardTop = headH - 34;
    if (draw) {
      // 卡背景在知道总高度后重画会覆盖文字，改为先画背景再画内容：
      // 这里用路径裁剪不可行，故在 draw 时先画卡背景（高度后续由第二遍确定）。
    }
    // 说明：高度两遍计算时，卡背景在 render 里用最终高度单独绘制。

    y = cardTop + 54;

    // 摘要
    if (recipe.summary) {
      y += text(recipe.summary, PAD, y, font(23), C.ink);
      y += 24;
    }

    // 推荐
    const rec = recipe.recommendation || {};
    if (rec.reason) {
      const boxH = 24 + wrapLines(ctx, rec.reason, font(22), CONTENT - 44).length * 34 + 24;
      if (draw) rect(PAD, y, CONTENT, boxH, '#f1e3d2', 14);
      y += 12;
      y += text((rec.suggested ? '推荐这杯：' : '建议：') + rec.reason, PAD + 22, y, font(22), C.accent, CONTENT - 44);
      y += boxH - 12;
    }

    // 条件
    const conds = (recipe.inputs && recipe.inputs.conditions) || [];
    if (conds.length) {
      sectionTitle('条件', 30);
      conds.forEach(function (c) {
        const known = c.known;
        const label = (c.label || '条件') + '：';
        const value = c.value || '';
        if (draw) {
          ctx.fillStyle = C.gold;
          ctx.beginPath();
          ctx.arc(PAD + 8, y + 13, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        const lines = wrapLines(ctx, label + value, font(23), CONTENT - 28);
        if (draw) {
          ctx.font = font(23);
          ctx.fillStyle = C.ink;
          lines.forEach(function (line, i) { ctx.fillText(line, PAD + 28, y + i * 34); });
        }
        y += lines.length * 34;
        if (known) {
          const specs = (known.specs || []).map(function (s) { return s.label + ' ' + s.value; }).join('；');
          y += text('已录入 · ' + known.label + '：' + specs, PAD + 28, y + 4, font(19), C.soft, CONTENT - 28);
          if (known.notes) y += text(known.notes, PAD + 28, y + 2, font(18), C.soft, CONTENT - 28);
        }
        y += 14;
      });
    }

    // 条件取舍
    const review = recipe.conditionReview || [];
    if (review.length) {
      sectionTitle('条件怎么用');
      review.forEach(function (c) {
        const verdict = c.verdict === 'drop' ? '建议取消' : (c.verdict === 'adjust' ? '建议调整' : '采用');
        const head = (c.label || '条件') + '：' + (c.value || '') + '（' + verdict + '）';
        y += text(head, PAD, y, font(22, 'bold'), c.verdict === 'drop' ? '#9b3b2a' : C.ink);
        if (c.reason) y += text(c.reason, PAD, y + 2, font(20), C.soft);
        if (c.suggestion) y += text('替代：' + c.suggestion, PAD, y + 2, font(20), C.gold);
        y += 16;
      });
    }

    // 机器设置
    const ms = recipe.machineSettings || [];
    if (ms.length) {
      sectionTitle('机器设置');
      ms.forEach(function (m, idx) {
        if (draw && idx) {
          ctx.strokeStyle = C.line;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(PAD, y);
          ctx.lineTo(W - PAD, y);
          ctx.stroke();
        }
        if (idx) y += 16;
        y += text(m.device || '设备', PAD, y, font(19), C.gold);
        y += text(m.parameter || '参数', PAD, y, font(22, 'bold'), C.ink);
        y += text(m.value || '', PAD, y, font(30, 'bold'), C.accent);
        if (m.why) y += text('为什么：' + m.why, PAD, y + 2, font(20), C.soft);
        y += 14;
      });
    }

    // 参数
    const params = recipe.params || [];
    if (params.length) {
      sectionTitle('参数');
      params.forEach(function (p) {
        y += text(p.label + '  ' + p.value, PAD, y, font(23, 'bold'), C.ink);
        if (p.why) y += text('为什么：' + p.why, PAD, y + 2, font(20), C.soft);
        y += 12;
      });
    }

    // 步骤
    const steps = recipe.steps || [];
    if (steps.length) {
      sectionTitle('操作手法');
      steps.forEach(function (s, i) {
        const circleY = y;
        if (draw) {
          ctx.fillStyle = C.accent;
          ctx.beginPath();
          ctx.arc(PAD + 21, circleY + 21, 21, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = C.white;
          ctx.font = font(20, 'bold');
          ctx.textAlign = 'center';
          ctx.fillText(String(i + 1), PAD + 21, circleY + 13);
          ctx.textAlign = 'left';
        }
        y += text(s.title || ('步骤 ' + (i + 1)), PAD + 60, y, font(25, 'bold'), C.ink, CONTENT - 60);
        y += text(s.detail || '', PAD + 60, y, font(22), C.ink, CONTENT - 60);
        if (s.cue) y += text('观察：' + s.cue, PAD + 60, y + 2, font(19), C.gold, CONTENT - 60);
        if (s.why) y += text('为什么：' + s.why, PAD + 60, y + 2, font(19), C.soft, CONTENT - 60);
        y += 26;
      });
    }

    // 排错
    const trouble = recipe.troubleshooting || [];
    if (trouble.length) {
      sectionTitle('遇到问题');
      trouble.forEach(function (t) {
        y += text('· ' + (t.problem || ''), PAD, y, font(22, 'bold'), C.ink);
        if (t.cause) y += text('原因：' + t.cause, PAD, y + 2, font(20), C.soft);
        if (t.fix) y += text('处理：' + t.fix, PAD, y + 2, font(20), C.accent);
        y += 14;
      });
    }

    // 提示/注意
    const notes = recipe.notes || [];
    const warnings = recipe.warnings || [];
    if (notes.length) {
      sectionTitle('提示');
      notes.forEach(function (n) { y += text('· ' + n, PAD, y, font(21), C.soft); y += 8; });
    }
    if (warnings.length) {
      sectionTitle('注意');
      warnings.forEach(function (n) { y += text('· ' + n, PAD, y, font(21), '#8b3528'); y += 8; });
    }

    footerNote();
    heightRef.y = y + 42;
    return heightRef.y;
  }

  function render(recipe) {
    const measure = document.createElement('canvas').getContext('2d');
    const height = Math.min(MAX_H, Math.max(900, Math.ceil(paint(measure, recipe, false))));
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, height);
    // 内容卡背景（圆角）
    const cardTop = 172;
    ctx.fillStyle = C.card;
    const r = 28;
    const x = 20;
    const w = W - 40;
    const h = height - cardTop - 24;
    ctx.beginPath();
    ctx.moveTo(x + r, cardTop);
    ctx.arcTo(x + w, cardTop, x + w, cardTop + h, r);
    ctx.arcTo(x + w, cardTop + h, x, cardTop + h, r);
    ctx.arcTo(x, cardTop + h, x, cardTop, r);
    ctx.arcTo(x, cardTop, x + w, cardTop, r);
    ctx.closePath();
    ctx.fill();
    paint(ctx, recipe, true);
    return canvas;
  }

  function safeName(name) {
    return String(name || '咖啡配方').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60);
  }

  function toBlob(recipe) {
    return new Promise(function (resolve, reject) {
      try {
        const canvas = render(recipe);
        if (canvas.toBlob) {
          canvas.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error('长图生成失败')); }, 'image/png');
        } else {
          const data = canvas.toDataURL('image/png').split(',')[1];
          const bin = atob(data);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve(new Blob([arr], { type: 'image/png' }));
        }
      } catch (err) { reject(err); }
    });
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function download(recipe) {
    return toBlob(recipe).then(function (blob) {
      triggerDownload(blob, safeName(recipe.name) + '-长图.png');
      return blob;
    });
  }

  function share(recipe) {
    return toBlob(recipe).then(function (blob) {
      const file = new File([blob], safeName(recipe.name) + '-长图.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        return navigator.share({ files: [file], title: recipe.name, text: '咖啡配方：' + recipe.name }).catch(function () {
          triggerDownload(blob, file.name);
        });
      }
      triggerDownload(blob, file.name);
      return blob;
    });
  }

  /* ===== 表格长图（v5.1 单表输出契约配套）：renderTable / downloadTable =====
   * 入参 data = { title, conditions: [{keyword, detail}], rows: [[环节,项目,设置,说明], ...] }
   * 逻辑宽 900，2x 像素密度输出（canvas.width=1800，ctx.scale(2,2)），
   * 高度按内容测量，上限 16000 逻辑像素，超出截断并提示。
   * 旧 render/toBlob/download/share/safeName 保持原样，供旧记录只读使用。
   */
  const TW = 900;                    // 表格长图逻辑宽
  const T_SCALE = 2;                 // 像素密度
  const T_MAX_H = 16000;             // 逻辑高度上限，超出截断
  const T_PAD = 36;                  // 页面左右内边距
  const T_CONTENT = TW - T_PAD * 2;
  const T_COL_RATIO = [0.20, 0.24, 0.28, 0.28];
  const T_COLW = T_COL_RATIO.map(function (r) { return r * T_CONTENT; });
  const T_HEAD = ['环节', '项目', '设置', '说明'];
  const T_CELL_PAD = 10;             // 单元格水平内边距
  const T_ROW_PAD = 10;              // 行垂直内边距
  const T_CELL_MAX_LINES = 4;        // 单元格最多行数，超出省略号
  const T_TITLE_F = 30;
  const T_TITLE_LH = 42;
  const T_COND_F = 15;
  const T_COND_LH = 22;
  const T_HEAD_F = 17;
  const T_HEAD_H = 44;
  const T_CELL_F = 16;
  const T_CELL_LH = 24;
  const T_FOOT_F = 14;
  const T_FONT = '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';

  function tFont(size, weight) { return (weight || 'normal') + ' ' + size + 'px ' + T_FONT; }

  function tToday() {
    const d = new Date();
    function p(n) { return String(n).padStart(2, '0'); }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function tIsWordChar(ch) { return /[A-Za-z0-9'’.%+\-]/.test(ch); }

  /* 分词：连续 ASCII（字母数字及 ' ’ . % + -）整体成词，其余字符（含中文）逐字成 token；
   * sp 记录 token 前是否有空格（仅两个 ASCII 词之间还原为空格，中文旁丢弃）。 */
  function tTokenize(raw) {
    const tokens = [];
    let i = 0;
    let sp = false;
    while (i < raw.length) {
      const ch = raw.charAt(i);
      if (ch === ' ') { sp = true; i++; continue; }
      if (tIsWordChar(ch)) {
        let j = i + 1;
        while (j < raw.length && tIsWordChar(raw.charAt(j))) j++;
        tokens.push({ s: raw.slice(i, j), sp: sp });
        i = j;
      } else {
        tokens.push({ s: ch, sp: sp });
        i++;
      }
      sp = false;
    }
    return tokens;
  }

  function tWrapAll(ctx, text, f, maxWidth) {
    ctx.font = f;
    const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!raw) return [''];
    const tokens = tTokenize(raw);
    const lines = [];
    let line = '';
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      // 整行都放不下的超长单词：退化为按字符硬断
      if (!line && ctx.measureText(t.s).width > maxWidth) {
        const chars = t.s.split('');
        let piece = '';
        for (let k = 0; k < chars.length; k++) {
          const hard = piece + chars[k];
          if (piece && ctx.measureText(hard).width > maxWidth) {
            lines.push(piece);
            piece = chars[k];
          } else {
            piece = hard;
          }
        }
        line = piece;
        continue;
      }
      let sep = '';
      if (line && t.sp && tIsWordChar(line.charAt(line.length - 1)) && tIsWordChar(t.s.charAt(0))) sep = ' ';
      const cand = line + sep + t.s;
      if (line && ctx.measureText(cand).width > maxWidth) {
        lines.push(line);
        line = t.s;
      } else {
        line = cand;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  /* 自动换行 + 行数上限：超过 maxLines 行截断，末行补省略号（maxLines 传 0 表示不限行）。 */
  function tWrap(ctx, text, f, maxWidth, maxLines) {
    const lines = tWrapAll(ctx, text, f, maxWidth);
    if (!maxLines || lines.length <= maxLines) return lines;
    const cut = lines.slice(0, maxLines);
    ctx.font = f;
    let last = cut[maxLines - 1];
    while (last.length && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    cut[maxLines - 1] = last + '…';
    return cut;
  }

  /* 入参规整：标题兜底、条件拼成一行小字、rows 统一为四列字符串数组。
   * rows 为空或全部为空字符串时返回 rows: []（由 renderTable reject）。 */
  function normalizeTable(data) {
    const d = data || {};
    const title = String(d.title == null ? '' : d.title).replace(/\s+/g, ' ').trim() || '饮品配方';
    const condList = Array.isArray(d.conditions) ? d.conditions : [];
    const parts = [];
    condList.forEach(function (c) {
      if (!c) return;
      const kw = String(c.keyword == null ? '' : c.keyword).trim();
      const dt = String(c.detail == null ? '' : c.detail).trim();
      if (kw && dt) parts.push(kw + '：' + dt);
      else if (kw) parts.push(kw);
      else if (dt) parts.push(dt);
    });
    const rawRows = Array.isArray(d.rows) ? d.rows : [];
    const rows = [];
    let hasContent = false;
    rawRows.forEach(function (r) {
      let cells;
      if (Array.isArray(r)) cells = [r[0], r[1], r[2], r[3]];
      else if (r && typeof r === 'object') cells = [r.stage, r.item, r.setting, r.note];
      else return;
      const norm = cells.map(function (c) { return String(c == null ? '' : c).replace(/\s+/g, ' ').trim(); });
      if (norm.some(function (c) { return c !== ''; })) hasContent = true;
      rows.push(norm);
    });
    return {
      title: title,
      condText: parts.length ? '条件：' + parts.join('；') : '',
      rows: hasContent ? rows : []
    };
  }

  /* 用测量 ctx 预排版：标题（最多 2 行）、条件小字、每一行四列换行、
   * 环节列向下填充空值后按连续相同值分组合并；返回总高度与各元素位置。 */
  function buildTableLayout(ctx, model) {
    const titleLines = tWrap(ctx, model.title, tFont(T_TITLE_F, 'bold'), T_CONTENT, 2);
    const condLines = model.condText ? tWrap(ctx, model.condText, tFont(T_COND_F), T_CONTENT, 0) : [];
    let y = 40 + titleLines.length * T_TITLE_LH;
    if (condLines.length) y += 14 + condLines.length * T_COND_LH;
    y += 22;
    const tableTop = y;

    const rows = [];
    model.rows.forEach(function (cells) {
      const wrapped = cells.map(function (c, ci) {
        return tWrap(ctx, c, tFont(T_CELL_F, ci === 0 ? 'bold' : 'normal'), T_COLW[ci] - T_CELL_PAD * 2, T_CELL_MAX_LINES);
      });
      let maxLines = 1;
      wrapped.forEach(function (ls) { if (ls.length > maxLines) maxLines = ls.length; });
      rows.push({ cells: cells, wrapped: wrapped, h: maxLines * T_CELL_LH + T_ROW_PAD * 2, groupLast: false });
    });

    // 环节列：空值沿用上一行（表格里常见的“同上”写法），连续相同值合并为一个高格
    const groups = [];
    let lastStage = '';
    rows.forEach(function (row, i) {
      if (row.cells[0]) lastStage = row.cells[0];
      if (groups.length && groups[groups.length - 1].stage === lastStage) groups[groups.length - 1].end = i;
      else groups.push({ stage: lastStage, start: i, end: i, top: 0, h: 0, lines: [''] });
    });
    groups.forEach(function (g) { rows[g.end].groupLast = true; });

    let acc = 0;
    const rowTops = rows.map(function (r) { const t = acc; acc += r.h; return t; });
    groups.forEach(function (g) {
      g.top = rowTops[g.start];
      g.h = rowTops[g.end] + rows[g.end].h - g.top;
      g.lines = tWrap(ctx, g.stage, tFont(T_CELL_F, 'bold'), T_COLW[0] - T_CELL_PAD * 2, T_CELL_MAX_LINES);
    });

    const tableBottom = tableTop + T_HEAD_H + acc;
    return {
      titleLines: titleLines,
      condLines: condLines,
      tableTop: tableTop,
      rows: rows,
      groups: groups,
      tableBottom: tableBottom,
      footer: '饮品配方 · 生成于 ' + tToday(),
      totalH: tableBottom + 18 + 20 + 36
    };
  }

  function drawTable(ctx, L, logicalH, truncated) {
    ctx.textBaseline = 'top';
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, TW, logicalH);

    // 标题（最多 2 行，超出已在排版阶段加省略号）
    let y = 40;
    ctx.font = tFont(T_TITLE_F, 'bold');
    ctx.fillStyle = C.ink;
    L.titleLines.forEach(function (ln, i) { ctx.fillText(ln, T_PAD, y + i * T_TITLE_LH); });
    y += L.titleLines.length * T_TITLE_LH;

    // 条件小字
    if (L.condLines.length) {
      y += 14;
      ctx.font = tFont(T_COND_F);
      ctx.fillStyle = C.soft;
      L.condLines.forEach(function (ln, i) { ctx.fillText(ln, T_PAD, y + i * T_COND_LH); });
      y += L.condLines.length * T_COND_LH;
    }
    y += 22; // 此处 y === L.tableTop

    // 表头（浅暖底）
    ctx.fillStyle = C.line;
    ctx.fillRect(T_PAD, y, T_CONTENT, T_HEAD_H);
    ctx.font = tFont(T_HEAD_F, 'bold');
    ctx.fillStyle = C.accent;
    ctx.textAlign = 'center';
    let hx = T_PAD;
    T_HEAD.forEach(function (h, i) {
      ctx.fillText(h, hx + T_COLW[i] / 2, y + Math.round((T_HEAD_H - T_HEAD_F) / 2));
      hx += T_COLW[i];
    });
    ctx.textAlign = 'left';

    const bodyTop = y + T_HEAD_H;

    // 行底（隔行浅色）与项目/设置/说明三列文字
    let ry = bodyTop;
    L.rows.forEach(function (row, ri) {
      ctx.fillStyle = ri % 2 ? C.bg : C.card;
      ctx.fillRect(T_PAD, ry, T_CONTENT, row.h);
      let cx = T_PAD + T_COLW[0];
      for (let ci = 1; ci < 4; ci++) {
        ctx.font = tFont(T_CELL_F);
        ctx.fillStyle = ci === 3 ? C.soft : C.ink;
        row.wrapped[ci].forEach(function (ln, li) {
          ctx.fillText(ln, cx + T_CELL_PAD, ry + T_ROW_PAD + li * T_CELL_LH);
        });
        cx += T_COLW[ci];
      }
      ry += row.h;
    });
    const bodyBottom = ry;

    // 环节合并格：统一底色 + 文字垂直居中
    L.groups.forEach(function (g) {
      const top = bodyTop + g.top;
      ctx.fillStyle = C.card;
      ctx.fillRect(T_PAD, top, T_COLW[0], g.h);
      ctx.font = tFont(T_CELL_F, 'bold');
      ctx.fillStyle = C.accent;
      ctx.textAlign = 'center';
      const th = g.lines.length * T_CELL_LH;
      const ty = top + Math.max(T_ROW_PAD, Math.round((g.h - th) / 2));
      g.lines.forEach(function (ln, i) { ctx.fillText(ln, T_PAD + T_COLW[0] / 2, ty + i * T_CELL_LH); });
      ctx.textAlign = 'left';
    });

    // 网格线：行分隔线在同一环节内部跳过首列，组末尾通栏
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    let ly = bodyTop;
    L.rows.forEach(function (row) {
      ly += row.h;
      const x0 = row.groupLast ? T_PAD : T_PAD + T_COLW[0];
      ctx.moveTo(x0, ly);
      ctx.lineTo(T_PAD + T_CONTENT, ly);
    });
    // 三条列分隔线（贯穿表头与表体）
    let vx = T_PAD;
    for (let i = 0; i < 3; i++) {
      vx += T_COLW[i];
      ctx.moveTo(vx, L.tableTop);
      ctx.lineTo(vx, bodyBottom);
    }
    // 外框
    ctx.rect(T_PAD, L.tableTop, T_CONTENT, bodyBottom - L.tableTop);
    ctx.stroke();

    // 表头下的棕金强调线
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(T_PAD, bodyTop);
    ctx.lineTo(T_PAD + T_CONTENT, bodyTop);
    ctx.stroke();

    // 底部一行
    ctx.font = tFont(T_FOOT_F);
    ctx.fillStyle = C.soft;
    ctx.textAlign = 'center';
    ctx.fillText(L.footer, TW / 2, bodyBottom + 18);
    ctx.textAlign = 'left';

    // 超高截断提示：盖住底部 64 逻辑像素
    if (truncated) {
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, logicalH - 64, TW, 64);
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, logicalH - 64);
      ctx.lineTo(TW, logicalH - 64);
      ctx.stroke();
      ctx.font = tFont(18, 'bold');
      ctx.fillStyle = C.accent;
      ctx.textAlign = 'center';
      ctx.fillText('内容过长，已截断', TW / 2, logicalH - 42);
      ctx.textAlign = 'left';
    }
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error('长图生成失败')); }, 'image/png');
      } else {
        const data = canvas.toDataURL('image/png').split(',')[1];
        const bin = atob(data);
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        resolve(new Blob([arr], { type: 'image/png' }));
      }
    });
  }

  function renderTable(data) {
    return new Promise(function (resolve, reject) {
      try {
        const model = normalizeTable(data);
        if (!model.rows.length) { reject(new Error('没有表格内容')); return; }
        const measure = document.createElement('canvas').getContext('2d');
        const layout = buildTableLayout(measure, model);
        const truncated = layout.totalH > T_MAX_H;
        const logicalH = Math.min(T_MAX_H, Math.ceil(layout.totalH));
        const canvas = document.createElement('canvas');
        canvas.width = TW * T_SCALE;
        canvas.height = logicalH * T_SCALE;
        const ctx = canvas.getContext('2d');
        ctx.scale(T_SCALE, T_SCALE);
        drawTable(ctx, layout, logicalH, truncated);
        resolve(canvas);
      } catch (err) { reject(err); }
    });
  }

  function downloadTable(data) {
    return renderTable(data).then(function (canvas) {
      return canvasToBlob(canvas).then(function (blob) {
        const filename = safeName(data && data.title) + '-配方表.png';
        triggerDownload(blob, filename);
        return { blob: blob, filename: filename };
      });
    });
  }

  return {
    WIDTH: W,
    render: render,
    toBlob: toBlob,
    download: download,
    share: share,
    safeName: safeName,
    renderTable: renderTable,
    downloadTable: downloadTable
  };
});
