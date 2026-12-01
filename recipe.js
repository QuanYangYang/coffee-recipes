/* 咖啡配方生成器 v3 - 双配方契约、校验与文本导出
 * 浏览器：window.CoffeeRecipe；Node：module.exports
 * 只做数据规范化与文本化，不生成配方（生成全部交给 ai.js）
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoffeeRecipe = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = '3.0.0';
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
  function newId(prefix) { return (prefix || 'r_') + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7); }
  function normKey(s) { return str(s).replace(/\s+/g, '').toLowerCase(); }
  function clip(s, n) { return str(s).slice(0, n); }
  function hasNumber(s) {
    return /[0-9０-９]|档|秒|分钟|°C|℃|bar|g\b|ml\b|克|毫升|µm|微米|刻度|中细|中粗|细砂糖|粗砂糖/.test(str(s));
  }
  function hasConcreteValue(s) {
    return hasNumber(s) || /(^|[\s，。；:：])(无|没有|不需要|关闭|off|none)([\s，。；:：]|$)/i.test(str(s));
  }

  function condKeyword(c) { return str(c && (c.keyword != null ? c.keyword : c.label)); }
  function condDetail(c) { return str(c && (c.detail != null ? c.detail : c.value)); }

  function guessTemperature(input) {
    const text = ((input && input.conditions) || []).map(function (c) {
      return condKeyword(c) + ' ' + condDetail(c);
    }).join(' ') + ' ' + str(input && input.freeText);
    if (/冰|冷萃|冷饮|iced|cold/i.test(text)) return 'iced';
    return 'hot';
  }

  function suggestName(recipe) {
    const drink = recipe && recipe.drink ? recipe.drink : {};
    const conditions = (recipe && recipe.inputs && recipe.inputs.conditions) || [];
    const base = str(drink.name) || '咖啡';
    const parts = [base];
    const bean = conditions.find(function (c) { return /豆|咖啡豆|品种/.test(condKeyword(c)); });
    const milk = conditions.find(function (c) { return /奶|牛奶/.test(condKeyword(c)); });
    if (bean && condDetail(bean)) parts.push(clip(condDetail(bean), 10));
    if (milk && condDetail(milk) && !/不加|无奶|none/i.test(condDetail(milk))) parts.push(clip(condDetail(milk), 8));
    return clip(parts.join(' · '), 40);
  }

  function reviewFor(condition, reviews) {
    const key = normKey(condKeyword(condition));
    let hit = reviews.find(function (r) { return normKey(r.label) === key; });
    if (!hit) {
      hit = reviews.find(function (r) {
        const rl = normKey(r.label);
        return rl && key && (rl.indexOf(key) >= 0 || key.indexOf(rl) >= 0);
      });
    }
    return hit || null;
  }

  function buildConditions(input) {
    return ((input && input.conditions) || []).filter(function (c) {
      return condKeyword(c) || condDetail(c);
    }).map(function (c) {
      return {
        id: str(c.id),
        label: condKeyword(c) || '未命名条件',
        value: condDetail(c),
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
  }

  function matchUsed(raw, conditions, errors) {
    const used = [];
    const unknown = [];
    list(raw).forEach(function (x) {
      const label = typeof x === 'object' ? str(x.label || x.keyword || x) : str(x);
      if (!label) return;
      const found = conditions.find(function (c) {
        const k = normKey(c.label);
        const q = normKey(label);
        return k === q || k.indexOf(q) >= 0 || q.indexOf(k) >= 0;
      });
      if (!found) { unknown.push(label); return; }
      if (used.indexOf(found.label) < 0) used.push(found.label);
    });
    if (unknown.length) errors.push('secondary.usedConditions 含未提供的条件：' + unknown.slice(0, 3).join('、'));
    return used;
  }

  function buildOne(data, conditions, input, settings, opts, role, usedConditions) {
    const errors = [];
    const src = data && typeof data === 'object' ? data : {};
    const drink = src.drink && typeof src.drink === 'object' ? src.drink : {};
    const drinkName = str(drink.name);
    if (!drinkName) errors.push(role + '.drink.name 为空');

    const summary = str(src.summary) || str(drink.summary);
    if (summary.length < 6) errors.push(role + '.summary 太短');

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
        label: clip(label, 40),
        value: clip(value, 100),
        verdict: VERDICTS.indexOf(verdict) >= 0 ? verdict : 'use',
        reason: clip(reason, 260),
        suggestion: clip(r.suggestion, 140)
      });
    }
    const mustReview = role === 'secondary'
      ? conditions.filter(function (c) { return usedConditions.indexOf(c.label) >= 0; })
      : conditions;
    for (const c of mustReview) {
      if (!reviewFor(c, reviews)) errors.push(role + '.conditionReview 未覆盖条件「' + c.label + '」');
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
      if (!hasConcreteValue(value)) errors.push('机器设置「' + device + '·' + parameter + '」的设定值不够具体');
      if (BAD_VALUE.test(value)) errors.push('机器设置「' + device + '·' + parameter + '」用了空泛设定');
      if (why.length < 6) errors.push('机器设置「' + device + '·' + parameter + '」缺少为什么');
      machineSettings.push({
        device: clip(device, 24),
        parameter: clip(parameter, 34),
        value: clip(value, 140),
        why: clip(why, 260)
      });
    }
    const minMachine = role === 'main' ? 3 : 2;
    if (machineSettings.length < minMachine) errors.push(role + '.machineSettings 少于 ' + minMachine + ' 条');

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
      params.push({ label: clip(label, 24), value: clip(value, 120), why: clip(why, 240) });
    }
    const minParams = role === 'main' ? 3 : 2;
    if (params.length < minParams) errors.push(role + '.params 少于 ' + minParams + ' 条');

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
        title: clip(title, 34),
        detail: clip(detail, 600),
        cue: clip(cue, 180),
        why: clip(why, 260)
      });
    }
    const minSteps = role === 'main' ? 4 : 3;
    if (steps.length < minSteps) errors.push(role + '.steps 少于 ' + minSteps + ' 步');

    const rawTrouble = Array.isArray(src.troubleshooting) ? src.troubleshooting : [];
    const troubleshooting = [];
    for (const t of rawTrouble) {
      if (!t || typeof t !== 'object') continue;
      const problem = str(t.problem);
      const cause = str(t.cause);
      const fix = str(t.fix);
      if (!problem || !fix) continue;
      troubleshooting.push({
        problem: clip(problem, 90),
        cause: clip(cause, 160),
        fix: clip(fix, 240)
      });
    }
    const minTrouble = role === 'main' ? 2 : 1;
    if (troubleshooting.length < minTrouble) errors.push(role + '.troubleshooting 少于 ' + minTrouble + ' 条');

    const rec = src.recommendation && typeof src.recommendation === 'object' ? src.recommendation : {};
    const recReason = str(rec.reason);
    if (recReason && recReason.length < 6) errors.push(role + '.recommendation.reason 太短');

    const name = clip(src.name, 60) || suggestName({ drink: { name: drinkName }, inputs: { conditions: conditions } });
    if (name.length < 2) errors.push(role + '.name 太短');

    if (errors.length) {
      const err = new Error(errors.slice(0, 10).join('；'));
      err.validation = errors;
      throw err;
    }

    const existing = opts || {};
    const temperature = /^(hot|iced)$/.test(str(drink.temperature)) ? str(drink.temperature) : guessTemperature(input);
    const family = FAMILIES.indexOf(str(drink.family)) >= 0 ? str(drink.family) : 'special';

    const out = {
      version: 3,
      id: existing.id || newId(),
      pairId: existing.pairId || '',
      role: role,
      name: name,
      createdAt: existing.createdAt || nowIso(),
      updatedAt: existing.updatedAt || nowIso(),
      source: 'api',
      ai: {
        provider: 'openai-compatible',
        endpoint: str(settings && settings.endpoint),
        model: str(settings && settings.model),
        at: nowIso()
      },
      drink: {
        name: clip(drinkName, 40),
        family: family,
        temperature: temperature
      },
      summary: clip(summary, 200),
      recommendation: {
        suggested: rec.suggested == null ? true : !!rec.suggested,
        reason: clip(recReason, 320)
      },
      usedConditions: role === 'secondary' ? usedConditions.slice() : conditions.map(function (c) { return c.label; }),
      conditionReview: reviews,
      machineSettings: machineSettings,
      params: params,
      steps: steps,
      troubleshooting: troubleshooting,
      notes: list(src.notes).map(function (x) { return clip(x, 240); }).slice(0, 8),
      warnings: list(src.warnings).map(function (x) { return clip(x, 240); }).slice(0, 8),
      tags: list(src.tags).map(function (x) { return clip(x, 18); }).slice(0, 8),
      inputs: {
        freeText: str(input && input.freeText),
        conditions: conditions
      }
    };
    out.tags = out.tags.filter(function (t, i, a) { return a.indexOf(t) === i; });
    if (out.tags.indexOf('AI生成') < 0) out.tags.unshift('AI生成');
    if (role === 'main' && out.tags.indexOf('主配方') < 0) out.tags.unshift('主配方');
    if (role === 'secondary' && out.tags.indexOf('次要配方') < 0) out.tags.unshift('次要配方');
    out.contentText = contentText(out);
    return out;
  }

  function normalize(data, input, settings, opts) {
    const conditions = buildConditions(input);
    const options = opts || {};
    const role = options.role === 'secondary' ? 'secondary' : 'main';
    const used = role === 'secondary' ? matchUsed(data && data.usedConditions, conditions, []) : conditions.map(function (c) { return c.label; });
    return buildOne(data, conditions, input, settings, options, role, used);
  }

  function normalizePair(data, input, settings, opts) {
    const conditions = buildConditions(input);
    if (!data || !data.main) throw new Error('AI 返回缺少主配方 main。');
    const options = opts || {};
    const pairId = options.pairId || newId('p_');
    const main = buildOne(data.main, conditions, input, settings, Object.assign({}, options, { pairId: pairId }), 'main', conditions.map(function (c) { return c.label; }));
    let secondary = null;
    if (conditions.length < 2) {
      secondary = null;
    } else if (data.secondary) {
      const errors = [];
      const used = matchUsed(data.secondary.usedConditions, conditions, errors);
      if (used.length < 2) errors.push('次要配方至少要使用 2 个条件');
      if (errors.length) {
        const err = new Error(errors.join('；'));
        err.validation = errors;
        throw err;
      }
      secondary = buildOne(data.secondary, conditions, input, settings, Object.assign({}, options, { pairId: pairId }), 'secondary', used);
    } else if (conditions.length >= 2) {
      throw new Error('AI 返回缺少次要配方 secondary：已有至少 2 个条件，必须再给一个建议配方。');
    }
    return { pairId: pairId, main: main, secondary: secondary, inputs: { freeText: str(input && input.freeText), conditions: conditions } };
  }

  function sectionReview(r) {
    const label = r.verdict === 'drop' ? '建议取消' : (r.verdict === 'adjust' ? '建议调整' : '采用');
    let line = r.label + (r.value ? '：' + r.value : '') + ' → ' + label + '（' + r.reason + '）';
    if (r.suggestion) line += ' 建议：' + r.suggestion;
    return line;
  }

  function roleLabel(r) {
    if (r.role === 'secondary') return '次要配方';
    if (r.role === 'main') return '主配方';
    return '';
  }

  function toText(recipe) {
    const r = recipe || {};
    const lines = [];
    const role = roleLabel(r);
    lines.push('【' + (role ? role + ' · ' : '') + (r.name || '未命名配方') + '】');
    if (r.summary) lines.push(r.summary);
    if (r.role === 'secondary' && (r.usedConditions || []).length) {
      lines.push('使用条件：' + r.usedConditions.join('、'));
    }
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
    return lines.join('\n');
  }

  function contentText(recipe) {
    const r = recipe || {};
    const parts = [];
    parts.push(roleLabel(r));
    parts.push(r.name || '');
    parts.push(r.summary || '');
    parts.push(r.drink && r.drink.name || '');
    if (r.recommendation && r.recommendation.reason) parts.push(r.recommendation.reason);
    for (const x of r.usedConditions || []) parts.push(x);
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
      const known = c.known
        ? [c.known.label].concat((c.known.specs || []).map(function (s) { return s.label + ' ' + s.value; }), [c.known.notes || '']).filter(Boolean).join(' ')
        : '';
      parts.push(c.label + ' ' + c.value + ' ' + known + ' ' + ((c.images || []).map(function (i) { return i.caption || ''; }).join(' ')));
    }
    return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  }

  return {
    VERSION: VERSION,
    normalize: normalize,
    normalizePair: normalizePair,
    suggestName: suggestName,
    toText: toText,
    contentText: contentText,
    _hasNumber: hasNumber
  };
});
