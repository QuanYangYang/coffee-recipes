/* 咖啡配方生成器 v2 - 配方契约、校验与文本导出
 * 浏览器：window.CoffeeRecipe；Node：module.exports
 * 只做数据规范化与文本化，不生成配方（生成全部交给 ai.js）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoffeeRecipe = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = '2.0.0';
  const FAMILIES = ['espresso', 'milk', 'filter', 'cold', 'special'];
  const VERDICTS = ['use', 'adjust', 'drop'];
  const BAD_VALUE = /按(机器|设备|咖啡机)?预设|根据(机器|设备|咖啡机)|^(适量|少许|自行调整|自行掌握|看情况)$/;

  function str(v) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  }
  function list(v) {
    if (!Array.isArray(v)) return [];
    return v.filter(function (x) { return x != null && str(x); });
  }
  function nowIso() { return new Date().toISOString(); }
  function newId() { return 'r_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7); }
  function normKey(s) { return str(s).replace(/\s+/g, '').toLowerCase(); }
  function clip(s, n) { return str(s).slice(0, n); }
  function hasNumber(s) {
    return /[0-9０-９]|档|秒|分钟|°C|℃|bar|g\b|ml\b|克|毫升|µm|微米|刻度|中细|中粗|细砂糖|粗砂糖/.test(str(s));
  }

  function guessTemperature(input) {
    const text = str((input && input.freeText) || '') + ' ' + ((input && input.conditions) || []).map(function (c) {
      return str(c.label) + ' ' + str(c.value);
    }).join(' ');
    if (/冰|冷萃|冷饮|iced|cold/i.test(text)) return 'iced';
    return 'hot';
  }

  function suggestName(recipe) {
    const drink = recipe && recipe.drink ? recipe.drink : {};
    const conditions = (recipe && recipe.inputs && recipe.inputs.conditions) || [];
    const base = str(drink.name) || '咖啡';
    const parts = [base];
    const bean = conditions.find(function (c) { return /豆|咖啡豆/.test(str(c.label)); });
    const milk = conditions.find(function (c) { return /奶|牛奶/.test(str(c.label)); });
    if (bean && str(bean.value)) parts.push(clip(bean.value, 10));
    if (milk && str(milk.value) && !/不加|无奶|none/i.test(str(milk.value))) parts.push(clip(milk.value, 8));
    return clip(parts.join(' · '), 40);
  }

  function reviewFor(condition, reviews) {
    const key = normKey(condition.label);
    let hit = reviews.find(function (r) { return normKey(r.label) === key; });
    if (!hit) {
      hit = reviews.find(function (r) {
        const rl = normKey(r.label);
        return rl && key && (rl.indexOf(key) >= 0 || key.indexOf(rl) >= 0);
      });
    }
    return hit || null;
  }

  function validateAndBuild(data, input, settings, opts) {
    const errors = [];
    const src = data && typeof data === 'object' ? data : {};
    const drink = src.drink && typeof src.drink === 'object' ? src.drink : {};
    const drinkName = str(drink.name);
    if (!drinkName) errors.push('drink.name 为空');

    const summary = str(src.summary) || str(drink.summary);
    if (summary.length < 6) errors.push('summary 太短');

    const conditions = ((input && input.conditions) || []).filter(function (c) {
      return str(c.value);
    }).map(function (c) {
      return {
        id: c.id || '',
        label: str(c.label) || '其他',
        value: str(c.value),
        images: (c.images || []).map(function (i) {
          return { name: str(i.name), caption: str(i.caption), dataUrl: i.dataUrl || '' };
        }).filter(function (i) { return i.dataUrl || i.caption || i.name; }),
        known: c.known ? {
          id: str(c.known.id),
          label: str(c.known.label),
          kind: str(c.known.kind),
          specs: (c.known.specs || []).map(function (s) {
            return { label: str(s.label), value: str(s.value) };
          }).filter(function (s) { return s.label && s.value; }),
          notes: str(c.known.notes),
          enabled: c.known.enabled !== false
        } : null
      };
    });

    const rawReviews = Array.isArray(src.conditionReview) ? src.conditionReview : [];
    const reviews = [];
    for (const r of rawReviews) {
      if (!r || typeof r !== 'object') continue;
      const label = str(r.label);
      const value = str(r.value);
      const verdict = str(r.verdict).toLowerCase();
      const reason = str(r.reason);
      if (!label) continue;
      if (VERDICTS.indexOf(verdict) < 0) errors.push('条件「' + label + '」verdict 非法');
      if (reason.length < 4) errors.push('条件「' + label + '」缺少理由');
      reviews.push({
        label: clip(label, 30),
        value: clip(value, 80),
        verdict: VERDICTS.indexOf(verdict) >= 0 ? verdict : 'use',
        reason: clip(reason, 220),
        suggestion: clip(r.suggestion, 120)
      });
    }
    for (const c of conditions) {
      if (!reviewFor(c, reviews)) errors.push('conditionReview 未覆盖条件「' + c.label + '：' + c.value + '」');
    }

    const rawMachine = Array.isArray(src.machineSettings) ? src.machineSettings : [];
    const machineSettings = [];
    for (const m of rawMachine) {
      if (!m || typeof m !== 'object') continue;
      const device = str(m.device);
      const parameter = str(m.parameter);
      const value = str(m.value);
      const why = str(m.why);
      if (!device || !parameter || !value || !why) continue;
      if (!hasNumber(value)) errors.push('机器设置「' + device + '·' + parameter + '」的设定值不够具体');
      if (BAD_VALUE.test(value)) errors.push('机器设置「' + device + '·' + parameter + '」用了空泛设定');
      if (why.length < 6) errors.push('机器设置「' + device + '·' + parameter + '」缺少为什么');
      machineSettings.push({
        device: clip(device, 20),
        parameter: clip(parameter, 30),
        value: clip(value, 120),
        why: clip(why, 240)
      });
    }
    if (machineSettings.length < 3) errors.push('machineSettings 少于 3 条');

    const rawParams = Array.isArray(src.params) ? src.params : [];
    const params = [];
    for (const p of rawParams) {
      if (!p || typeof p !== 'object') continue;
      const label = str(p.label);
      const value = str(p.value);
      const why = str(p.why);
      if (!label || !value) continue;
      if (BAD_VALUE.test(value)) errors.push('参数「' + label + '」用了空泛值');
      if (why.length < 4) errors.push('参数「' + label + '」缺少为什么');
      params.push({ label: clip(label, 20), value: clip(value, 100), why: clip(why, 220) });
    }
    if (params.length < 3) errors.push('params 少于 3 条');

    const rawSteps = Array.isArray(src.steps) ? src.steps : [];
    const steps = [];
    for (const s of rawSteps) {
      if (!s || typeof s !== 'object') continue;
      const title = str(s.title);
      const detail = str(s.detail);
      const cue = str(s.cue);
      const why = str(s.why);
      if (!title || !detail) continue;
      if (detail.length < 10) errors.push('步骤「' + title + '」描述太短');
      if (!cue) errors.push('步骤「' + title + '」缺少观察信号');
      if (why.length < 4) errors.push('步骤「' + title + '」缺少为什么');
      steps.push({
        title: clip(title, 30),
        detail: clip(detail, 500),
        cue: clip(cue, 160),
        why: clip(why, 240)
      });
    }
    if (steps.length < 4) errors.push('steps 少于 4 步');

    const rawTrouble = Array.isArray(src.troubleshooting) ? src.troubleshooting : [];
    const troubleshooting = [];
    for (const t of rawTrouble) {
      if (!t || typeof t !== 'object') continue;
      const problem = str(t.problem);
      const cause = str(t.cause);
      const fix = str(t.fix);
      if (!problem || !fix) continue;
      troubleshooting.push({
        problem: clip(problem, 80),
        cause: clip(cause, 140),
        fix: clip(fix, 220)
      });
    }
    if (troubleshooting.length < 2) errors.push('troubleshooting 少于 2 条');

    const freeText = str(input && input.freeText);
    const rec = src.recommendation && typeof src.recommendation === 'object' ? src.recommendation : {};
    const suggested = rec.suggested == null ? !freeText : !!rec.suggested;
    const recReason = str(rec.reason);
    if (suggested && recReason.length < 6) errors.push('recommendation.reason 太短');

    const name = clip(src.name, 40) || suggestName({ drink: { name: drinkName }, inputs: { conditions: conditions } });
    if (name.length < 2) errors.push('配方名太短');

    if (errors.length) {
      const err = new Error(errors.slice(0, 8).join('；'));
      err.validation = errors;
      throw err;
    }

    const existing = opts || {};
    const createdAt = existing.createdAt || nowIso();
    const temperature = /^(hot|iced)$/.test(str(drink.temperature)) ? str(drink.temperature) : guessTemperature(input);
    const family = FAMILIES.indexOf(str(drink.family)) >= 0 ? str(drink.family) : 'special';
    const id = existing.id || newId();

    const out = {
      version: 2,
      id: id,
      name: name,
      createdAt: createdAt,
      updatedAt: existing.updatedAt || nowIso(),
      source: 'api',
      ai: {
        provider: 'openai-compatible',
        endpoint: str(settings && settings.endpoint),
        model: str(settings && settings.model),
        at: nowIso()
      },
      drink: {
        name: clip(drinkName, 30),
        family: family,
        temperature: temperature
      },
      summary: clip(summary, 160),
      recommendation: {
        suggested: suggested,
        reason: clip(recReason, 300)
      },
      conditionReview: reviews,
      machineSettings: machineSettings,
      params: params,
      steps: steps,
      troubleshooting: troubleshooting,
      notes: list(src.notes).map(function (x) { return clip(x, 220); }).slice(0, 8),
      warnings: list(src.warnings).map(function (x) { return clip(x, 220); }).slice(0, 8),
      tags: list(src.tags).map(function (x) { return clip(x, 16); }).slice(0, 8),
      inputs: {
        freeText: freeText,
        conditions: conditions
      }
    };
    out.tags = out.tags.filter(function (t, i, a) { return a.indexOf(t) === i; });
    if (out.tags.indexOf('AI生成') < 0) out.tags.unshift('AI生成');
    out.contentText = contentText(out);
    return out;
  }

  function sectionReview(r) {
    const label = r.verdict === 'drop' ? '建议取消' : (r.verdict === 'adjust' ? '建议调整' : '采用');
    let line = r.label + (r.value ? '：' + r.value : '') + ' → ' + label + '（' + r.reason + '）';
    if (r.suggestion) line += ' 建议：' + r.suggestion;
    return line;
  }

  function toText(recipe) {
    const r = recipe || {};
    const lines = [];
    lines.push('【' + (r.name || '未命名配方') + '】');
    if (r.summary) lines.push(r.summary);
    if (r.recommendation && r.recommendation.reason) {
      lines.push('推荐理由：' + r.recommendation.reason);
    }
    if ((r.conditionReview || []).length) {
      lines.push('条件取舍：');
      for (const x of r.conditionReview) lines.push('· ' + sectionReview(x));
    }
    if ((r.machineSettings || []).length) {
      lines.push('机器设置：');
      for (const m of r.machineSettings) {
        lines.push('· ' + m.device + ' · ' + m.parameter + '：' + m.value + '（为什么：' + m.why + '）');
      }
    }
    if ((r.params || []).length) {
      lines.push('参数：');
      for (const p of r.params) {
        lines.push('· ' + p.label + '：' + p.value + (p.why ? '（为什么：' + p.why + '）' : ''));
      }
    }
    if ((r.steps || []).length) {
      lines.push('步骤：');
      (r.steps || []).forEach(function (s, i) {
        lines.push((i + 1) + '. ' + s.title);
        lines.push('   ' + s.detail);
        if (s.cue) lines.push('   观察：' + s.cue);
        if (s.why) lines.push('   为什么：' + s.why);
      });
    }
    if ((r.troubleshooting || []).length) {
      lines.push('排错：');
      for (const t of r.troubleshooting) {
        lines.push('· ' + t.problem + '｜原因：' + t.cause + '｜调整：' + t.fix);
      }
    }
    if ((r.notes || []).length) lines.push('提示：' + r.notes.join('；'));
    if ((r.warnings || []).length) lines.push('注意：' + r.warnings.join('；'));
    if (r.version === 1 || !r.machineSettings) {
      if (!r.machineSettings && (r.params || []).length) {
        // v1 已在上面按 params/steps 输出，这里不再重复
      }
    }
    return lines.join('\n');
  }

  function contentText(recipe) {
    const r = recipe || {};
    const parts = [];
    parts.push(r.name || '');
    parts.push(r.summary || '');
    parts.push(r.drink && r.drink.name || '');
    if (r.recommendation && r.recommendation.reason) parts.push(r.recommendation.reason);
    for (const x of r.conditionReview || []) {
      parts.push(x.label + ' ' + x.value + ' ' + x.verdict + ' ' + x.reason + ' ' + (x.suggestion || ''));
    }
    for (const m of r.machineSettings || []) parts.push(m.device + ' ' + m.parameter + ' ' + m.value + ' ' + m.why);
    for (const p of r.params || []) parts.push(p.label + ' ' + p.value + ' ' + (p.why || ''));
    for (const s of r.steps || []) parts.push(s.title + ' ' + s.detail + ' ' + (s.cue || '') + ' ' + (s.why || ''));
    for (const t of r.troubleshooting || []) parts.push(t.problem + ' ' + t.cause + ' ' + t.fix);
    parts.push((r.notes || []).join(' '));
    parts.push((r.warnings || []).join(' '));
    parts.push((r.tags || []).join(' '));
    const conds = (r.inputs && r.inputs.conditions) || [];
    for (const c of conds) {
      parts.push(c.label + ' ' + c.value + ' ' + ((c.images || []).map(function (i) { return i.caption || ''; }).join(' ')));
    }
    return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  }

  return {
    VERSION: VERSION,
    normalize: validateAndBuild,
    suggestName: suggestName,
    toText: toText,
    contentText: contentText,
    _hasNumber: hasNumber
  };
});
