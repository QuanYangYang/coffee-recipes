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

  return {
    WIDTH: W,
    render: render,
    toBlob: toBlob,
    download: download,
    share: share,
    safeName: safeName
  };
});
