/* 咖啡配方生成器 - 本地规则引擎（无依赖，浏览器/Node 通用） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoffeeEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;

  /* ---------------- 基础工具 ---------------- */
  function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }
  function round(n, step) { step = step || 1; return Math.round(n / step) * step; }
  function uniq(list) {
    const out = [];
    for (const x of list || []) if (x && out.indexOf(x) < 0) out.push(x);
    return out;
  }
  function toHalf(s) {
    return String(s == null ? '' : s)
      .replace(/[\uFF01-\uFF5E]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); })
      .replace(/\u3000/g, ' ');
  }
  function norm(s) {
    return toHalf(s).toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function includesAny(text, words) {
    for (const w of words || []) if (text.indexOf(w) >= 0) return w;
    return null;
  }
  function clean(v) { return String(v == null ? '' : v).trim(); }

  /* ---------------- 词表 ---------------- */
  const ROAST_LABEL = {
    light: '浅烘', 'medium-light': '中浅烘', medium: '中烘',
    'medium-dark': '中深烘', dark: '深烘', unknown: '未指定烘焙'
  };
  const ROAST_TEMP = { light: 94, 'medium-light': 93, medium: 92, 'medium-dark': 91, dark: 90 };
  const ROAST_TIME = {
    light: '28–32 秒', 'medium-light': '27–31 秒', medium: '25–30 秒',
    'medium-dark': '24–28 秒', dark: '23–27 秒'
  };

  const MILK_LABEL = {
    whole: '全脂牛奶', skim: '脱脂牛奶', lowfat: '低脂牛奶', oat: '燕麦奶',
    soy: '豆奶', almond: '杏仁奶', coconut: '椰奶', lactosefree: '无乳糖牛奶',
    none: '不加奶', unknown: '牛奶（未指定）'
  };
  const PLANT_MILK = { oat: 1, soy: 1, almond: 1, coconut: 1 };

  const GRINDER_LABEL = {
    blade: '砍刀/刀片磨', hand: '手摇磨', espresso: '意式电动磨',
    preground: '代磨咖啡粉', unknown: '磨豆机（未指定）'
  };

  const MACHINES = [
    { id: 'capsule', label: '胶囊咖啡机', kw: ['胶囊', 'nespresso', '雀巢', '多趣酷思', 'dolce', 'illy'], cap: { espresso: true } },
    { id: 'auto', label: '全自动咖啡机', kw: ['全自动', '一体机', 'automatic'], cap: { espresso: true, steam: true } },
    { id: 'moka', label: '摩卡壶', kw: ['摩卡壶', 'moka', '比乐蒂', 'bialetti'], cap: { strong: true } },
    { id: 'pourover', label: '手冲器具', kw: ['手冲', 'v60', '滤杯', '聪明杯', 'chemex', 'kalita', '蛋糕杯'], cap: { filter: true } },
    { id: 'french', label: '法压壶', kw: ['法压', 'french press', 'french'], cap: { filter: true } },
    { id: 'aeropress', label: '爱乐压', kw: ['爱乐压', 'aeropress'], cap: { filter: true } },
    { id: 'coldbrew', label: '冷萃壶', kw: ['冷萃壶', '冷泡瓶', 'cold brew'], cap: { cold: true } },
    { id: 'drip', label: '滴滤咖啡机', kw: ['滴滤', '美式机', 'drip'], cap: { filter: true } },
    { id: 'semi', label: '半自动意式机', kw: ['半自动', '意式机', 'e61', '辣妈', '格米莱', '惠家', '铂富', 'breville', '德龙', '咖啡机', 'espresso'], cap: { espresso: true, steam: true } }
  ];
  const FREE_MACHINE_KW = ['半自动', '全自动', '胶囊', '摩卡壶', '手冲', 'v60', '滤杯', '法压', '爱乐压', '滴滤', '咖啡机', '意式机'];

  const GRINDER_DEFS = [
    { id: 'blade', kw: ['砍刀', '刀片', 'blade', '搅拌磨'] },
    { id: 'hand', kw: ['手摇', '手磨', 'hand grinder'] },
    { id: 'espresso', kw: ['意式磨', '电动磨', '平刀', '锥刀', '鬼齿', '磨盘', 'burr', 'mignon', 'df64', 'niche', 'eureka'] },
    { id: 'preground', kw: ['代磨', '让商家磨', '成品粉', '预磨', 'preground'] }
  ];

  const ORIGINS = [
    '埃塞俄比亚', '哥伦比亚', '巴西', '危地马拉', '哥斯达黎加', '肯尼亚', '卢旺达',
    '布隆迪', '巴拿马', '洪都拉斯', '萨尔瓦多', '秘鲁', '墨西哥', '印度', '越南',
    '云南', '曼特宁', '印尼', '苏门答腊', '意式拼配', '拼配'
  ];
  const PROCESSES = ['水洗', '日晒', '蜜处理', '厌氧', '酒桶', '湿刨'];

  const MODIFIERS = [
    { id: 'orange', label: '橙汁', kw: ['橙c', '橙汁', '橙子', '香橙', 'orange'], amount: '60 ml 鲜榨橙汁 + 橙皮装饰' },
    { id: 'coconutwater', label: '椰青', kw: ['椰青', '椰子水', 'coconut water'], amount: '150 ml 椰青水' },
    { id: 'vanilla', label: '香草糖浆', kw: ['香草', 'vanilla'], amount: '10 ml' },
    { id: 'caramel', label: '焦糖糖浆', kw: ['焦糖', 'caramel'], amount: '10 ml + 少量淋面' },
    { id: 'hazelnut', label: '榛果糖浆', kw: ['榛果', 'hazelnut'], amount: '10 ml' },
    { id: 'cinnamon', label: '肉桂', kw: ['肉桂', 'cinnamon'], amount: '0.5 g 肉桂粉' },
    { id: 'seasalt', label: '海盐', kw: ['海盐', 'sea salt'], amount: '0.5 g' },
    { id: 'honey', label: '蜂蜜', kw: ['蜂蜜', 'honey'], amount: '10 g' },
    { id: 'condensed', label: '炼乳', kw: ['炼乳', 'condensed'], amount: '20 g' },
    { id: 'cream', label: '奶油', kw: ['奶油', 'cream', '雪顶'], amount: '30 g 打发奶油' },
    { id: 'icecream', label: '冰淇淋', kw: ['冰淇淋', '雪糕', 'ice cream'], amount: '1 球香草冰淇淋' },
    { id: 'cocoa', label: '可可', kw: ['可可', '巧克力', 'chocolate', 'cocoa'], amount: '10 g 可可粉' },
    { id: 'osmanthus', label: '桂花', kw: ['桂花', 'osmanthus'], amount: '5 g 干桂花（或 10 ml 桂花糖浆）' }
  ];

  /* ---------------- 饮品模板 ---------------- */
  const TEMPLATES = [
    { id: 'moka', name: '摩卡壶咖啡', family: 'moka', method: 'moka', vol: 100, keywords: [['摩卡壶', 15], ['moka pot', 15], ['比乐蒂', 15]] },
    { id: 'coldbrew', name: '冷萃咖啡', family: 'cold', method: 'cold', vol: 300, keywords: [['冷萃', 12], ['cold brew', 12], ['冷泡', 10]] },
    { id: 'v60', name: 'V60 手冲', family: 'filter', method: 'filter', vol: 250, keywords: [['v60', 12], ['手冲', 10], ['滤杯', 9], ['聪明杯', 9]] },
    { id: 'chemex', name: 'Chemex 手冲', family: 'filter', method: 'filter', vol: 340, keywords: [['chemex', 14], ['蛋糕杯', 8]] },
    { id: 'kalita', name: 'Kalita 手冲', family: 'filter', method: 'filter', vol: 250, keywords: [['kalita', 14], ['波浪', 8]] },
    { id: 'frenchpress', name: '法压壶咖啡', family: 'filter', method: 'filter', vol: 300, keywords: [['法压', 14], ['french press', 14]] },
    { id: 'aeropress', name: '爱乐压咖啡', family: 'filter', method: 'filter', vol: 200, keywords: [['爱乐压', 14], ['aeropress', 14]] },
    { id: 'siphon', name: '虹吸咖啡', family: 'filter', method: 'filter', vol: 300, keywords: [['虹吸', 14], ['siphon', 12]] },
    { id: 'drip', name: '滴滤咖啡', family: 'filter', method: 'filter', vol: 300, keywords: [['滴滤', 12], ['美式机', 12]] },
    { id: 'ristretto', name: '芮斯崔朵', family: 'espresso', method: 'espresso', vol: 40, keywords: [['芮斯崔朵', 14], ['ristretto', 14], ['短萃', 8]] },
    { id: 'lungo', name: '长萃', family: 'espresso', method: 'espresso', vol: 60, keywords: [['长萃', 12], ['lungo', 12]] },
    { id: 'espresso', name: '浓缩咖啡', family: 'espresso', method: 'espresso', vol: 40, keywords: [['浓缩', 10], ['espresso', 12], ['意式浓缩', 14]] },
    { id: 'americano', name: '美式', family: 'black', method: 'espresso', vol: 250, keywords: [['美式', 12], ['americano', 12], ['冰美式', 14]] },
    { id: 'longblack', name: '长黑', family: 'black', method: 'espresso', vol: 220, keywords: [['长黑', 14], ['long black', 14]] },
    { id: 'latte', name: '拿铁', family: 'milk', method: 'espresso', vol: 300, keywords: [['拿铁', 10], ['那提', 8], ['latte', 10], ['奶咖', 4]] },
    { id: 'cappuccino', name: '卡布奇诺', family: 'milk', method: 'espresso', vol: 180, keywords: [['卡布奇诺', 14], ['卡布', 8], ['cappuccino', 12]] },
    { id: 'flatwhite', name: '馥芮白', family: 'milk', method: 'espresso', vol: 180, keywords: [['馥芮白', 14], ['澳白', 14], ['flat white', 14]] },
    { id: 'macchiato', name: '玛奇朵', family: 'milk', method: 'espresso', vol: 60, keywords: [['玛奇朵', 12], ['macchiato', 12]] },
    { id: 'cortado', name: '可塔朵', family: 'milk', method: 'espresso', vol: 100, keywords: [['可塔朵', 14], ['cortado', 14], ['直布罗陀', 10]] },
    { id: 'mocha', name: '摩卡', family: 'milk', method: 'espresso', vol: 240, keywords: [['摩卡', 8], ['mocha', 10], ['摩卡咖啡', 12]] },
    { id: 'dirty', name: '脏咖啡', family: 'milk', method: 'espresso', vol: 240, keywords: [['脏咖啡', 14], ['脏脏咖啡', 14], ['dirty', 12]] },
    { id: 'affogato', name: '阿芙佳朵', family: 'special', method: 'espresso', vol: 120, keywords: [['阿芙佳朵', 14], ['affogato', 14]] },
    { id: 'conpanna', name: '康宝蓝', family: 'special', method: 'espresso', vol: 60, keywords: [['康宝蓝', 14], ['con panna', 14]] },
    { id: 'vienna', name: '维也纳咖啡', family: 'special', method: 'espresso', vol: 200, keywords: [['维也纳', 12], ['vienna', 12]] }
  ];

  const MILK_SPEC = {
    latte: { vol: 300, milk: 0.62, foam: 0.06 },
    cappuccino: { vol: 180, milk: 0.45, foam: 0.28 },
    flatwhite: { vol: 180, milk: 0.62, foam: 0.04 },
    macchiato: { vol: 60, milk: 0.10, foam: 0.25 },
    cortado: { vol: 100, milk: 0.40, foam: 0.04 },
    mocha: { vol: 240, milk: 0.55, foam: 0.05 }
  };

  /* ---------------- 解析 ---------------- */
  function detectRoast(t) {
    if (/中浅|medium[ -]?light/.test(t)) return 'medium-light';
    if (/中深|medium[ -]?dark/.test(t)) return 'medium-dark';
    if (/浅烘|浅焙|\blight\b/.test(t)) return 'light';
    if (/深烘|深焙|\bdark\b/.test(t)) return 'dark';
    if (/中烘|中焙|\bmedium\b/.test(t)) return 'medium';
    return null;
  }
  function detectMilk(t) {
    if (includesAny(t, ['无奶', '不加奶', '不要奶', 'no milk'])) return 'none';
    if (includesAny(t, ['燕麦奶', '燕麦', 'oatly', 'oat milk'])) return 'oat';
    if (includesAny(t, ['豆奶', '豆浆', 'soy'])) return 'soy';
    if (includesAny(t, ['杏仁奶', '杏仁', 'almond'])) return 'almond';
    if (includesAny(t, ['生椰', '厚椰乳', '椰奶', '椰浆', 'coconut milk', 'coconut'])) return 'coconut';
    if (includesAny(t, ['无乳糖', '舒化', 'lactose free', 'lactose'])) return 'lactosefree';
    if (includesAny(t, ['脱脂', 'skim'])) return 'skim';
    if (includesAny(t, ['低脂', 'low fat'])) return 'lowfat';
    if (includesAny(t, ['全脂', '鲜奶', '牛奶', 'whole milk', '伊利', '蒙牛', '光明'])) return 'whole';
    return null;
  }
  function detectGrinder(t) {
    for (const g of GRINDER_DEFS) {
      if (includesAny(t, g.kw)) return g.id;
    }
    return null;
  }
  function detectMachine(t, freeText) {
    for (const m of MACHINES) {
      let hit = false;
      if (freeText) {
        hit = m.kw.some(function (k) {
          if (k === '冷萃' || k === '冷泡') return false;
          return t.indexOf(k) >= 0;
        });
      } else {
        hit = m.kw.some(function (k) { return t.indexOf(k) >= 0; });
      }
      if (hit) return m;
    }
    return null;
  }
  function detectVolume(t) {
    const m = t.match(/(\d{2,4})\s*(ml|毫升|cc|oz|盎司)/);
    if (m) {
      let n = parseInt(m[1], 10);
      if (m[2] === 'oz' || m[2] === '盎司') n = n * 30;
      return clamp(n, 60, 900);
    }
    if (/大杯|large/.test(t)) return 360;
    if (/中杯|medium/.test(t)) return 280;
    if (/小杯|small/.test(t)) return 200;
    return null;
  }
  function detectIced(t) {
    const iced = /冰|冷饮|iced|ice /.test(t) && !/热饮/.test(t);
    const hot = /热|温|hot/.test(t) && !/冰/.test(t);
    if (iced) return true;
    if (hot) return false;
    return null;
  }
  function detectStrength(t) {
    if (/双份|加浓缩|extra shot|浓|strong/.test(t)) return 'strong';
    if (/淡|单份|mild|weak/.test(t)) return 'mild';
    return null;
  }
  function detectBean(t, warnings) {
    const roast = detectRoast(t) || 'unknown';
    const origin = includesAny(t, ORIGINS) || '';
    const process = includesAny(t, PROCESSES) || '';
    const decaf = /低因|decaf/.test(t);
    const short = [origin, roast === 'unknown' ? '' : ROAST_LABEL[roast]].filter(Boolean).join('');
    return { roast, origin, process, decaf, short, label: [origin, roast === 'unknown' ? '' : ROAST_LABEL[roast], process].filter(Boolean).join(' ') };
  }
  function detectModifiers(t) {
    const out = [];
    for (const m of MODIFIERS) if (includesAny(t, m.kw)) out.push({ id: m.id, label: m.label, amount: m.amount });
    return out;
  }

  function parseConditions(conditions) {
    const out = [];
    for (const c of conditions || []) {
      if (!c) continue;
      const key = clean(c.key || c.label || '');
      const label = clean(c.label || c.key || '');
      const value = clean(c.value);
      if (!key && !value) continue;
      out.push({ id: c.id || '', key, label, value, images: Array.isArray(c.images) ? c.images : [] });
    }
    return out;
  }

  function matchTemplate(text) {
    let best = null;
    for (const t of TEMPLATES) {
      let score = 0;
      let longest = 0;
      for (const pair of t.keywords) {
        if (text.indexOf(pair[0]) >= 0) {
          score += pair[1];
          if (pair[0].length > longest) longest = pair[0].length;
        }
      }
      if (score > 0 && (!best || score > best.score || (score === best.score && longest > best.longest))) {
        best = { t: t, score: score, longest: longest };
      }
    }
    return best ? best.t : null;
  }

  function pickTemplate(text, parsed) {
    const matched = matchTemplate(text);
    if (matched) return matched;

    const mid = parsed.machine.id;
    if (mid === 'coldbrew') return findTemplate('coldbrew');
    if (mid === 'pourover' || mid === 'drip') return findTemplate('v60');
    if (mid === 'french') return findTemplate('frenchpress');
    if (mid === 'aeropress') return findTemplate('aeropress');
    if (mid === 'moka') return findTemplate('moka');
    if (parsed.milk.type && parsed.milk.type !== 'none') return findTemplate('latte');
    if (/黑咖|清咖|不加奶/.test(text)) return findTemplate('americano');
    if (parsed.iced) return findTemplate('americano');
    return findTemplate('latte');
  }
  function findTemplate(id) {
    for (const t of TEMPLATES) if (t.id === id) return t;
    return TEMPLATES[0];
  }

  function parseInput(input) {
    input = input || {};
    const freeText = clean(input.freeText);
    const conditions = parseConditions(input.conditions);
    const warnings = [];
    const assumptions = [];

    const buckets = { machine: [], grinder: [], bean: [], milk: [], volume: [], temp: [], strength: [], flavor: [], other: [] };
    for (const c of conditions) {
      const k = norm(c.key + ' ' + c.label);
      if (/磨|grind/.test(k)) buckets.grinder.push(c.value);
      else if (/机器|设备|咖啡机|机/.test(k)) buckets.machine.push(c.value);
      else if (/豆|品种|烘焙|bean/.test(k)) buckets.bean.push(c.value);
      else if (/奶|milk/.test(k)) buckets.milk.push(c.value);
      else if (/杯|容量|毫升|ml|volume/.test(k)) buckets.volume.push(c.value);
      else if (/冰|热|温|temp/.test(k)) buckets.temp.push(c.value);
      else if (/浓|淡|强度|口味|strength/.test(k)) buckets.strength.push(c.value);
      else if (/风味|糖浆|添加|flavor/.test(k)) buckets.flavor.push(c.value);
      else buckets.other.push(c.value);
    }

    const free = norm(freeText);
    const allText = norm([freeText].concat(conditions.map(function (c) { return c.value; })).join(' '));

    const machineText = norm(buckets.machine.join(' '));
    let machineDef = machineText ? detectMachine(machineText, false) : null;
    if (!machineDef && free) machineDef = detectMachine(free, true);
    let machine;
    if (machineDef) {
      machine = { id: machineDef.id, label: machineDef.label, cap: machineDef.cap };
    } else {
      machine = { id: 'unknown', label: '未指定设备', cap: {} };
      assumptions.push('未填写咖啡机，按半自动意式机估算；如果是其他设备，补充后参数会更准。');
    }

    const grinderText = norm(buckets.grinder.join(' ') + ' ' + (free || ''));
    const grinderId = detectGrinder(grinderText);
    let grinder;
    if (grinderId) grinder = { id: grinderId, label: GRINDER_LABEL[grinderId] };
    else {
      grinder = { id: 'unknown', label: GRINDER_LABEL.unknown };
      assumptions.push('未填写磨豆机，按可做意式的磨豆机估算。');
    }
    if (grinder.id === 'blade') warnings.push('砍刀磨颗粒不均，容易产生细粉和苦涩；尽量用「点动 2 秒 × 5 次 + 过筛」，有条件换平刀/锥刀磨。');
    if (grinder.id === 'preground') warnings.push('代磨粉的新鲜度和研磨度不可控；意式建议让商家按「意式细研磨」磨，开封后尽快用完。');

    const beanText = norm(buckets.bean.join(' ') + ' ' + (free || ''));
    const bean = detectBean(beanText, warnings);
    if (!bean.origin && bean.roast === 'unknown') assumptions.push('未填写咖啡豆，按中烘拼配估算。');

    const milkText = norm(buckets.milk.join(' ') + ' ' + (free || ''));
    const milkType = detectMilk(milkText);
    let milk;
    if (milkType) milk = { type: milkType, label: MILK_LABEL[milkType] };
    else {
      milk = { type: 'unknown', label: MILK_LABEL.unknown };
      assumptions.push('未填写牛奶类型，奶咖按全脂牛奶估算。');
    }

    const volume = detectVolume(norm(buckets.volume.join(' ') + ' ' + (free || '')));
    let iced = detectIced(norm(buckets.temp.join(' ') + ' ' + (free || '')));
    const strength = detectStrength(norm(buckets.strength.join(' ') + ' ' + (free || '')));

    const modifiers = detectModifiers(norm(buckets.flavor.join(' ') + ' ' + (free || '')));

    let drink = matchTemplate(free) || pickTemplate(allText, { machine: machine, milk: milk, iced: iced });
    if (iced === null) iced = drink.id === 'coldbrew';
    if (drink.family === 'milk' && milk.type === 'none') {
      warnings.push('拿铁/卡布等奶咖通常含奶；你写了不加奶，已按无奶出杯，建议改点美式或浓缩。');
    }
    if (drink.family === 'milk' && milk.type === 'unknown') {
      milk = { type: 'whole', label: MILK_LABEL.whole };
    }

    const text = allText;
    return {
      freeText: freeText,
      conditions: conditions,
      text: text,
      machine: machine,
      grinder: grinder,
      bean: bean,
      milk: milk,
      volumeMl: volume,
      iced: !!iced,
      strength: strength || 'normal',
      modifiers: modifiers,
      drink: {
        id: drink.id, name: drink.name, family: drink.family, method: drink.method,
        vol: drink.vol, temperature: iced ? 'iced' : 'hot'
      },
      warnings: uniq(warnings),
      assumptions: uniq(assumptions)
    };
  }

  /* ---------------- 生成 ---------------- */
  function roastTemp(parsed) {
    return ROAST_TEMP[parsed.bean.roast] || 92;
  }
  function roastTime(parsed) {
    return ROAST_TIME[parsed.bean.roast] || '25–30 秒';
  }

  function espressoBase(parsed) {
    const mid = parsed.machine.id;
    const capsule = mid === 'capsule';
    const auto = mid === 'auto';
    let dose = 18;
    let yieldG = 36;
    if (parsed.drink.id === 'ristretto') yieldG = 18;
    else if (parsed.drink.id === 'lungo') yieldG = 50;
    else if (parsed.bean.roast === 'light') yieldG = 42;
    else if (parsed.bean.roast === 'medium-light') yieldG = 40;
    else if (parsed.bean.roast === 'dark') yieldG = 32;
    else if (parsed.bean.roast === 'medium-dark') yieldG = 34;
    if (capsule) { dose = 5.5; yieldG = 40; }
    const ratio = capsule ? '—' : '1:' + (yieldG / dose).toFixed(1);
    return {
      capsule: capsule, auto: auto, dose: dose, yieldG: yieldG, ratio: ratio,
      grind: capsule ? '无需研磨（胶囊）' : auto ? '机器内置研磨度 2–3 档' : '细研磨（细砂糖/面粉感）',
      temp: capsule ? '按机器预设' : auto ? (roastTemp(parsed) + '°C（机器默认）') : (roastTemp(parsed) + '°C'),
      time: capsule ? '按机器预设' : auto ? '25–30 秒（机器预设）' : roastTime(parsed),
      pressure: capsule ? '按机器' : '9 bar（如机器支持）'
    };
  }

  function milkPlan(parsed) {
    const d = parsed.drink;
    const spec = MILK_SPEC[d.id] || MILK_SPEC.latte;
    const vol = parsed.volumeMl || spec.vol;
    const plant = !!PLANT_MILK[parsed.milk.type];
    let milkMl = 0;
    let foamMl = 0;
    let iceG = 0;
    if (parsed.iced) {
      iceG = round(vol * 0.32, 5);
      milkMl = Math.max(30, vol - 36 - iceG);
    } else {
      const total = Math.max(30, vol - 36);
      milkMl = Math.round(total * (spec.milk / (spec.milk + spec.foam)));
      foamMl = total - milkMl;
    }
    return {
      vol: vol, milkMl: milkMl, foamMl: foamMl, iceG: iceG, plant: plant,
      temp: plant ? '55–62°C' : '60–65°C',
      steam: plant ? '20–30 秒' : '25–35 秒',
      texture: d.id === 'cappuccino' ? '厚奶泡（膨胀约 1.5 倍）' : d.id === 'flatwhite' ? '薄奶泡（像融化的冰淇淋）' : '细腻微泡'
    };
  }

  function addModifierParams(params, parsed) {
    for (const m of parsed.modifiers) params.push({ label: '风味：' + m.label, value: m.amount });
  }

  function buildEspresso(parsed) {
    const d = parsed.drink;
    const base = espressoBase(parsed);
    const plan = milkPlan(parsed);
    const params = [];
    const steps = [];
    const notes = [];
    const warnings = [];
    const vol = parsed.volumeMl || d.vol;

    if (base.capsule) {
      params.push({ label: '胶囊', value: '1 颗（约 5–6 g）' });
      params.push({ label: '水量', value: '40 ml' });
      params.push({ label: '水温', value: base.temp });
      params.push({ label: '萃取', value: base.time });
    } else {
      params.push({ label: '粉量', value: base.dose + ' g' });
      params.push({ label: '液重', value: base.yieldG + ' g' });
      params.push({ label: '粉液比', value: base.ratio });
      params.push({ label: '研磨', value: base.grind });
      params.push({ label: '水温', value: base.temp });
      params.push({ label: '萃取时间', value: base.time });
      params.push({ label: '压力', value: base.pressure });
    }

    if (d.family === 'milk' && parsed.milk.type !== 'none') {
      params.push({ label: '牛奶', value: parsed.milk.label });
      params.push({ label: '奶量', value: plan.milkMl + ' ml' });
      if (!parsed.iced) params.push({ label: '奶泡', value: plan.foamMl + ' ml（' + plan.texture + '）' });
      params.push({ label: '奶温', value: plan.temp });
      if (parsed.iced) params.push({ label: '冰量', value: plan.iceG + ' g' });
    }
    if (d.id === 'americano' || d.id === 'longblack') {
      params.push({ label: '水量', value: (vol - 36 > 120 ? vol - 36 : 160) + ' ml' });
      params.push({ label: '水温', value: '85–90°C' });
    }
    if (d.id === 'mocha') {
      params.push({ label: '可可', value: '15 g 可可粉 + 5 g 糖' });
    }
    if (d.id === 'dirty') {
      params.push({ label: '冰牛奶', value: plan.milkMl + ' ml' });
    }
    addModifierParams(params, parsed);

    if (parsed.iced) steps.push({ title: '冰杯', detail: '杯中先加 ' + plan.iceG + ' g 冰块，冰杯 1 分钟；倒掉融水。' });
    else steps.push({ title: '温杯', detail: '用热水温杯 30 秒，倒掉热水；同时预热冲煮头。' });

    if (base.capsule) {
      steps.push({ title: '装胶囊', detail: '放入 1 颗胶囊，选择 40 ml 浓缩档；先空放 2 秒热水预热。' });
    } else {
      steps.push({ title: '称豆与研磨', detail: '称 ' + base.dose + ' g 咖啡豆，按' + base.grind + '研磨；磨完轻敲粉碗让粉面平整。' });
      steps.push({ title: '布粉与压粉', detail: '用布粉针打散结块，粉锤垂直压平；擦净粉碗边缘。' });
    }

    steps.push({
      title: '萃取',
      detail: base.capsule
        ? '按下萃取键，接 40 ml 浓缩；闻香后尽快使用。'
        : '扣上手柄立即萃取，目标 ' + base.yieldG + ' g / ' + base.time + '。流速太快调细，太慢调粗。'
    });

    if (d.family === 'milk' && parsed.milk.type !== 'none') {
      if (parsed.iced) {
        steps.push({ title: '加奶', detail: '杯中倒入 ' + plan.milkMl + ' ml 冷藏' + parsed.milk.label + '，轻轻搅匀。' });
        steps.push({ title: '组合', detail: '把浓缩缓慢倒在水面上，形成分层；喝前搅匀。' });
      } else {
        steps.push({
          title: '打发牛奶',
          detail: '冷藏' + parsed.milk.label + '倒入拉花缸，先进气 2–4 秒，再旋涡加热到 ' + plan.temp + '；静置 10 秒，敲缸消泡。'
        });
        steps.push({
          title: '融合与拉花',
          detail: '先倒 1/3 牛奶与浓缩混合，再贴近液面倒入剩余牛奶，' + (d.id === 'cappuccino' ? '鼓起厚奶泡' : '拉出简单图案') + '。'
        });
      }
    } else if (d.id === 'americano' || d.id === 'longblack') {
      const water = vol - 36 > 120 ? vol - 36 : 160;
      steps.push({
        title: '加水',
        detail: d.id === 'longblack'
          ? '杯中先加 ' + water + ' ml 热水（85–90°C），再把浓缩缓慢倒在水面上，保留 crema。'
          : '加入 ' + water + ' ml 热水（85–90°C）；先咖啡后水或先水后咖啡都可以，先水更清透。'
      });
    } else if (d.id === 'dirty') {
      steps.push({ title: '组合', detail: '杯中倒入 ' + plan.milkMl + ' ml 冰牛奶，浓缩直接萃取在表面，不搅拌，形成脏脏的分层。' });
    } else if (d.id === 'affogato') {
      steps.push({ title: '组合', detail: '杯中放 1 球香草冰淇淋，萃取 30 g 浓缩淋在冰淇淋上，立即食用。' });
    } else if (d.id === 'conpanna' || d.id === 'vienna') {
      steps.push({ title: '组合', detail: '在浓缩上挤 30 g 打发奶油，' + (d.id === 'vienna' ? '可再筛少量可可粉' : '顶部可放一颗咖啡豆') + '。' });
    } else {
      steps.push({ title: '完成', detail: '浓缩直接饮用；先闻香，再小口喝，感受酸甜苦的平衡。' });
    }

    if (d.id === 'mocha') {
      steps.splice(1, 0, { title: '化开可可', detail: '杯底放 15 g 可可粉 + 5 g 糖，加 20 ml 热水搅成顺滑可可酱。' });
    }

    steps.push({ title: '清洁', detail: '萃取后放水 3 秒冲洗冲煮头；奶缸立即用温水冲洗。' });

    if (parsed.strength === 'strong' && !base.capsule) {
      notes.push('想要更浓：把粉量加到 20 g、液重保持 36–40 g，或额外加一份 18 g 浓缩。');
    }
    if (parsed.iced) notes.push('冰饮建议用「冰杯 + 稍浓的浓缩」，避免冰块融化后变淡。');
    if (d.family === 'milk' && plan.plant) notes.push('植物奶要摇匀再打发，温度不要超过 65°C，否则容易分层。');
    notes.push('参数是起点：先按这个配方做一杯，再按流速和口味微调研磨与粉量。');

    if (parsed.bean.roast === 'light' && d.family !== 'filter') warnings.push('浅烘豆做意式容易偏酸：先把水温提到 94°C、比例放到 1:2.3，再按口味调整。');
    if (parsed.bean.roast === 'dark') warnings.push('深烘豆苦味来得快：水温控制在 90°C 左右、缩短萃取，避免过苦。');
    if (parsed.machine.id === 'capsule' && d.family === 'milk') warnings.push('胶囊机通常没有蒸汽棒：牛奶用奶泡器/法压壶加热打发，或直接做冰饮。');

    return {
      summary: base.capsule
        ? '1 颗胶囊出 40 ml 浓缩' + (d.family === 'milk' ? '，配 ' + plan.milkMl + ' ml ' + parsed.milk.label : '') + '。'
        : base.dose + ' g 粉萃 ' + base.yieldG + ' g（' + base.ratio + '），' + base.temp + '，' + base.time + (d.family === 'milk' && parsed.milk.type !== 'none' ? '；配 ' + plan.milkMl + ' ml ' + parsed.milk.label + '，奶温 ' + plan.temp : '') + '。',
      params: params, steps: steps, notes: notes, warnings: warnings, plan: plan
    };
  }

  function buildMoka(parsed) {
    const d = parsed.drink;
    const plan = milkPlan(parsed);
    const params = [
      { label: '粉量', value: '15 g（粉槽装满、不压）' },
      { label: '水', value: '90–100 ml 热水' },
      { label: '研磨', value: '中细（比意式粗一点，像细砂糖）' },
      { label: '火力', value: '小火' },
      { label: '时间', value: '2–4 分钟（听到咕噜即离火）' }
    ];
    const steps = [
      { title: '装水', detail: '下壶加 90–100 ml 热水，水位低于安全阀；粉槽擦干。' },
      { title: '装粉', detail: '粉槽装满 15 g 咖啡粉，刮平即可，不要压实。' },
      { title: '组装加热', detail: '拧紧上下壶，放小火上；听到咕噜声、流出变浅立即离火。' },
      { title: '倒出', detail: '马上倒入杯中，避免余温继续加热产生焦苦味。' }
    ];
    const warnings = ['摩卡壶压力约 1–2 bar，不是意式浓缩；口感更厚、苦味更直接。'];
    if (d.family === 'milk' && parsed.milk.type !== 'none') {
      params.push({ label: '牛奶', value: parsed.milk.label });
      params.push({ label: '奶量', value: plan.milkMl + ' ml' });
      params.push({ label: '奶温', value: plan.temp });
      steps.push({ title: '加热牛奶', detail: '牛奶加热到 ' + plan.temp + '，用奶泡器或法压壶打发；摩卡壶没有蒸汽棒。' });
      steps.push({ title: '组合', detail: '杯中倒入摩卡咖啡，再加入热奶；比例按口味，建议 1:1 起步。' });
      warnings.push('摩卡壶做奶咖需要额外奶泡器；没有的话做黑咖或加冷奶。');
    }
    addModifierParams(params, parsed);
    return {
      summary: '15 g 粉 + 100 ml 热水，小火 2–4 分钟，听到咕噜立即离火。',
      params: params, steps: steps, notes: ['摩卡壶不要压粉、不要大火，否则容易喷溅和焦苦。'], warnings: warnings, plan: plan
    };
  }

  function filterTemp(parsed) {
    if (parsed.bean.roast === 'light') return '94–96°C';
    if (parsed.bean.roast === 'dark') return '88–92°C';
    return '92–94°C';
  }

  function buildFilter(parsed) {
    const d = parsed.drink;
    if (d.family === 'milk' && parsed.milk.type !== 'none') return buildFilterMilk(parsed);
    const id = d.id;
    const cfg = {
      v60: { dose: 15, water: 250, grind: '中细（白砂糖感）', time: '2:30–3:00' },
      chemex: { dose: 20, water: 340, grind: '中粗', time: '4:00' },
      kalita: { dose: 15, water: 250, grind: '中细', time: '2:45–3:15' },
      frenchpress: { dose: 20, water: 300, grind: '粗（海盐感）', time: '4:00' },
      aeropress: { dose: 15, water: 200, grind: '中细', time: '1:45' },
      siphon: { dose: 20, water: 300, grind: '中', time: '1:30' },
      drip: { dose: 30, water: 500, grind: '中', time: '4:00' }
    }[id] || { dose: 15, water: 250, grind: '中细', time: '2:30–3:00' };
    const temp = filterTemp(parsed);
    const params = [
      { label: '粉量', value: cfg.dose + ' g' },
      { label: '水', value: cfg.water + ' g' },
      { label: '粉水比', value: '1:' + (cfg.water / cfg.dose).toFixed(1) },
      { label: '研磨', value: cfg.grind },
      { label: '水温', value: temp },
      { label: '总时间', value: cfg.time }
    ];
    const steps = [];
    if (id === 'v60') {
      params.push({ label: '闷蒸', value: '30 g 水 / 45 秒' });
      steps.push({ title: '温滤纸', detail: '滤纸用热水冲湿，温杯并倒掉废水。' });
      steps.push({ title: '加粉', detail: '倒入 ' + cfg.dose + ' g 中细粉，轻拍滤杯让粉面平整。' });
      steps.push({ title: '闷蒸', detail: '注入 30 g 热水（' + temp + '），等待 45 秒；粉层应均匀鼓起。' });
      steps.push({ title: '三段注水', detail: '0:45 注到 100 g，1:15 注到 180 g，1:45 注到 250 g；水流稳定画小圈。' });
      steps.push({ title: '收尾', detail: '总时间 2:30–3:00；滴完后轻摇分享壶，倒杯。' });
    } else if (id === 'chemex') {
      steps.push({ title: '温滤纸', detail: '滤纸折好，用热水冲湿并温壶，倒掉废水。' });
      steps.push({ title: '加粉', detail: '倒入 ' + cfg.dose + ' g 中粗粉，轻拍平整。' });
      steps.push({ title: '闷蒸', detail: '注入 40 g 热水，等待 45 秒。' });
      steps.push({ title: '分段注水', detail: '分两段注到 340 g，保持水位不超过滤杯 2/3；总时间约 4:00。' });
      steps.push({ title: '收尾', detail: '取下滤纸，轻轻摇晃分享壶后倒杯。' });
    } else if (id === 'kalita') {
      steps.push({ title: '温滤纸', detail: '滤纸冲湿、温杯。' });
      steps.push({ title: '加粉', detail: '倒入 ' + cfg.dose + ' g 中细粉，轻拍平整。' });
      steps.push({ title: '闷蒸', detail: '注入 30 g 热水，等待 45 秒。' });
      steps.push({ title: '三段注水', detail: '分三次注到 250 g，每次间隔 30 秒；总时间 2:45–3:15。' });
    } else if (id === 'frenchpress') {
      steps.push({ title: '加粉注水', detail: '倒入 ' + cfg.dose + ' g 粗粉，注入 300 g 热水（' + temp + '），轻轻搅匀。' });
      steps.push({ title: '浸泡', detail: '盖盖（压杆不压下），静置 4:00。' });
      steps.push({ title: '破渣', detail: '揭开盖子，用勺破开浮层，撇去浮沫。' });
      steps.push({ title: '压滤', detail: '缓慢压下压杆，立即倒出，避免继续浸泡变苦。' });
    } else if (id === 'aeropress') {
      steps.push({ title: '组装', detail: '放滤纸、冲湿；爱乐压倒置或正放均可，这里用正放。' });
      steps.push({ title: '加粉注水', detail: '倒入 ' + cfg.dose + ' g 中细粉，注入 200 g 热水（85–90°C），搅拌 10 秒。' });
      steps.push({ title: '浸泡', detail: '静置到 1:30。' });
      steps.push({ title: '压滤', detail: '缓慢压下 30 秒，压到听到气声即停。' });
    } else if (id === 'siphon') {
      steps.push({ title: '装水', detail: '下壶加 300 ml 热水，装好滤布。' });
      steps.push({ title: '加热', detail: '大火加热到水上升至上壶。' });
      steps.push({ title: '加粉', detail: '倒入 20 g 中研磨粉，搅拌 10 秒。' });
      steps.push({ title: '萃取', detail: '保持 60–90 秒，再搅拌一次；离火，让咖啡回落。' });
    } else if (id === 'drip') {
      steps.push({ title: '准备', detail: '滤纸冲湿，粉槽加 30 g 中研磨粉。' });
      steps.push({ title: '注水', detail: '水箱加 500 ml 水，启动；总时间约 4:00。' });
      steps.push({ title: '完成', detail: '滴完后立即取下分享壶，避免保温盘继续加热。' });
    } else {
      steps.push({ title: '准备', detail: '滤纸冲湿，加入 ' + cfg.dose + ' g 咖啡粉。' });
      steps.push({ title: '注水', detail: '按 1:' + (cfg.water / cfg.dose).toFixed(1) + ' 注水，总时间 ' + cfg.time + '。' });
    }
    addModifierParams(params, parsed);
    const warnings = [];
    if (parsed.machine.id === 'semi' || parsed.machine.id === 'auto' || parsed.machine.id === 'capsule') {
      warnings.push('你填的是意式设备，这份是手冲配方；需要滤杯/滤纸。想用意式机做，可改做美式。');
    }
    return {
      summary: cfg.dose + ' g 粉 / ' + cfg.water + ' g 水（1:' + (cfg.water / cfg.dose).toFixed(1) + '），' + temp + '，' + cfg.time + '。',
      params: params, steps: steps,
      notes: ['手冲的关键是稳定：固定水温、粉量和注水节奏，再微调研磨。', '浅烘可以更热、更细；深烘可以更凉、更粗。'],
      warnings: warnings, plan: null
    };
  }

  function buildFilterMilk(parsed) {
    const d = parsed.drink;
    const plan = milkPlan(parsed);
    const params = [
      { label: '粉量', value: '20 g' },
      { label: '水', value: '200 g' },
      { label: '粉水比', value: '1:10（浓手冲）' },
      { label: '研磨', value: '中细' },
      { label: '水温', value: filterTemp(parsed) },
      { label: '时间', value: '2:00–2:30' },
      { label: '牛奶', value: parsed.milk.label },
      { label: '奶量', value: plan.milkMl + ' ml' },
      { label: '奶温', value: plan.temp }
    ];
    const steps = [
      { title: '温滤纸', detail: '滤纸冲湿、温杯；牛奶先冷藏。' },
      { title: '闷蒸', detail: '20 g 中细粉加 40 g 热水，闷蒸 45 秒。' },
      { title: '注水', detail: '分两段注到 200 g，总时间 2:00–2:30，得到较浓的咖啡液。' },
      { title: '加热牛奶', detail: '牛奶加热到 ' + plan.temp + '，用奶泡器/法压壶打出细泡。' },
      { title: '组合', detail: '杯中倒入咖啡液，再加入热奶；比例按口味，建议咖啡:奶 = 1:1.5 起步。' }
    ];
    addModifierParams(params, parsed);
    return {
      summary: '20 g / 200 g 浓手冲 + ' + plan.milkMl + ' ml ' + parsed.milk.label + '；没有意式机时的奶咖方案。',
      params: params, steps: steps,
      notes: ['手冲奶咖没有浓缩的油脂感，但更干净、甜感更明显。'],
      warnings: ['手冲无法产生 9 bar 浓缩；这是「浓手冲 + 奶」的替代方案，不是传统拿铁。'],
      plan: plan
    };
  }

  function buildFilterSubstitute(parsed) {
    const d = parsed.drink;
    const params = [
      { label: '粉量', value: '15 g' },
      { label: '水', value: '225 g' },
      { label: '粉水比', value: '1:15（偏浓）' },
      { label: '研磨', value: '中细' },
      { label: '水温', value: filterTemp(parsed) },
      { label: '时间', value: '2:15–2:45' }
    ];
    addModifierParams(params, parsed);
    return {
      summary: '没有意式机，用 15 g / 225 g 浓手冲替代浓缩，口感更干净。',
      params: params,
      steps: [
        { title: '温滤纸', detail: '滤纸冲湿、温杯。' },
        { title: '闷蒸', detail: '15 g 中细粉加 30 g 热水，闷蒸 45 秒。' },
        { title: '注水', detail: '分三段注到 225 g，总时间 2:15–2:45。' },
        { title: '完成', detail: '直接饮用；想更接近美式，可再加 100 ml 热水。' }
      ],
      notes: ['滤泡咖啡更干净，但缺少浓缩的厚度；如果常做奶咖，建议添置意式机或摩卡壶。'],
      warnings: ['目标饮品是「' + d.name + '」，但当前设备是手冲；已改为浓手冲替代方案。'],
      plan: null
    };
  }

  function buildColdBrew(parsed) {
    const d = parsed.drink;
    const params = [
      { label: '咖啡豆', value: '100 g' },
      { label: '水', value: '800 g' },
      { label: '粉水比', value: '1:8（浓缩液）' },
      { label: '研磨', value: '粗（海盐感）' },
      { label: '浸泡', value: '冷藏 14–16 小时（或室温 10–12 小时）' },
      { label: '过滤', value: '滤纸/细筛过滤 2 次' }
    ];
    const steps = [
      { title: '装罐', detail: '100 g 粗研磨粉放入干净容器，加入 800 g 常温水，轻轻搅匀。' },
      { title: '浸泡', detail: '盖盖冷藏 14–16 小时；不要搅拌太频繁。' },
      { title: '过滤', detail: '用滤纸或细筛过滤 2 次，得到冷萃浓缩液；装瓶冷藏可放 5–7 天。' },
      { title: '稀释', detail: '按 1:1 加水/牛奶/椰青水稀释；加冰饮用。' }
    ];
    if (d.family === 'milk' && parsed.milk.type !== 'none') {
      params.push({ label: '牛奶', value: parsed.milk.label });
      params.push({ label: '推荐比例', value: '冷萃液:奶 = 1:1' });
      steps.push({ title: '奶咖版', detail: '杯中加冰，倒入 1 份冷萃液 + 1 份' + parsed.milk.label + '，搅匀。' });
    }
    addModifierParams(params, parsed);
    return {
      summary: '100 g 粗粉 / 800 g 水，冷藏 14–16 小时，过滤后按 1:1 稀释。',
      params: params, steps: steps,
      notes: ['冷萃的咖啡因不低，浓缩液按 1:1 稀释后再喝。', '想更甜，可在过滤后加 5–10 g 糖浆。', '冷萃壶不是必需：干净玻璃罐 + 滤纸即可。'],
      warnings: [],
      plan: null
    };
  }

  function contentText(recipe) {
    const parts = [];
    parts.push(recipe.name);
    parts.push(recipe.summary);
    for (const p of recipe.params || []) parts.push(p.label + ' ' + p.value);
    for (const s of recipe.steps || []) parts.push(s.title + ' ' + s.detail);
    for (const n of recipe.notes || []) parts.push(n);
    for (const w of recipe.warnings || []) parts.push(w);
    for (const t of recipe.tags || []) parts.push(t);
    for (const c of (recipe.inputs && recipe.inputs.conditions) || []) {
      parts.push(c.label + ' ' + c.value);
      for (const img of c.images || []) if (img && img.caption) parts.push(img.caption);
    }
    if (recipe.inputs && recipe.inputs.freeText) parts.push(recipe.inputs.freeText);
    return parts.join('\n');
  }

  function suggestName(recipe) {
    const d = recipe.drink;
    const meta = recipe.meta || {};
    let base = d.name;
    if (d.temperature === 'iced' && d.id !== 'coldbrew' && base.indexOf('冰') !== 0) base = '冰' + base;
    const parts = [base];
    if (meta.bean) parts.push(meta.bean);
    if (d.family === 'milk' && meta.milk && meta.milk !== '不加奶' && meta.milk.indexOf('未指定') < 0) parts.push(meta.milk);
    if (meta.modifiers && meta.modifiers.length) parts.push(meta.modifiers.join('/'));
    if (parts.length === 1) {
      const size = (recipe.inputs && recipe.inputs.conditions && recipe.inputs.conditions.some(function (c) {
        return /杯|容量/.test(c.key);
      })) ? '' : '（中杯·' + (d.temperature === 'iced' ? '冰' : '热') + '）';
      parts[0] = '经典' + base + size;
    }
    return parts.join(' · ').slice(0, 40);
  }

  function toText(recipe) {
    const meta = recipe.meta || {};
    const lines = [];
    lines.push('【' + recipe.name + '】');
    lines.push('设备：' + (meta.machine || '未指定') + (meta.grinder ? ' / ' + meta.grinder : '') + '　豆：' + (meta.bean || '未指定') + '　奶：' + (meta.milk || '未指定'));
    lines.push('参数：');
    for (const p of recipe.params || []) lines.push('· ' + p.label + '：' + p.value);
    lines.push('步骤：');
    (recipe.steps || []).forEach(function (s, i) { lines.push((i + 1) + '. ' + s.title + '：' + s.detail); });
    if (recipe.notes && recipe.notes.length) lines.push('提示：' + recipe.notes.join('；'));
    if (recipe.warnings && recipe.warnings.length) lines.push('注意：' + recipe.warnings.join('；'));
    return lines.join('\n');
  }

  function generate(input) {
    const parsed = parseInput(input);
    const d = parsed.drink;
    let body;
    const filterMachine = ['pourover', 'french', 'aeropress', 'drip'].indexOf(parsed.machine.id) >= 0;

    if (d.method === 'cold') {
      body = buildColdBrew(parsed);
    } else if (d.method === 'moka') {
      body = buildMoka(parsed);
    } else if (d.method === 'filter') {
      body = buildFilter(parsed);
    } else if (parsed.machine.id === 'moka') {
      body = buildMoka(parsed);
    } else if (filterMachine) {
      body = d.family === 'milk' && parsed.milk.type !== 'none'
        ? buildFilterMilk(parsed)
        : buildFilterSubstitute(parsed);
    } else {
      body = buildEspresso(parsed);
    }

    const warnings = uniq((parsed.warnings || []).concat(body.warnings || []));
    const notes = uniq((body.notes || []).concat(parsed.assumptions || []));
    const now = new Date().toISOString();
    const name = suggestName({
      drink: d,
      meta: {
        machine: parsed.machine.label,
        grinder: parsed.grinder.label,
        bean: parsed.bean.short,
        milk: parsed.milk.label,
        modifiers: parsed.modifiers.map(function (m) { return m.label; })
      },
      inputs: { freeText: parsed.freeText, conditions: parsed.conditions }
    });

    const recipe = {
      id: 'r_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      name: name,
      createdAt: now,
      updatedAt: now,
      source: 'local',
      ai: null,
      drink: { id: d.id, name: d.name, family: d.family, temperature: d.temperature },
      summary: body.summary,
      params: body.params || [],
      steps: body.steps || [],
      notes: notes,
      warnings: warnings,
      tags: uniq([
        ({ espresso: '浓缩', black: '黑咖', milk: '奶咖', filter: '手冲', cold: '冷萃', special: '特调', moka: '摩卡壶' })[d.family] || '咖啡',
        d.temperature === 'iced' ? '冰' : '热',
        parsed.machine.label,
        parsed.milk.label,
        parsed.modifiers.map(function (m) { return m.label; }).join('/')
      ]),
      inputs: {
        freeText: parsed.freeText,
        ideaImages: Array.isArray(input && input.ideaImages) ? input.ideaImages : [],
        conditions: parsed.conditions
      },
      meta: {
        machine: parsed.machine.label,
        grinder: parsed.grinder.label,
        bean: parsed.bean.short,
        milk: parsed.milk.label,
        modifiers: parsed.modifiers.map(function (m) { return m.label; })
      },
      version: VERSION
    };
    recipe.contentText = contentText(recipe);
    return recipe;
  }

  return {
    VERSION: VERSION,
    parseInput: parseInput,
    generate: generate,
    suggestName: suggestName,
    toText: toText,
    contentText: contentText
  };
});
