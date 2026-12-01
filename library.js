/*
 * 已录入的设备/豆子/牛奶参数库（本地，离线可用）。
 * 这些是“已知信息”，匹配到后会在条件行出现「已录入信息」按钮，
 * 生成时作为精确资料发给 AI；不会上传图片。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CoffeeLibrary = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ENTRIES = [
    {
      id: 'nespresso-essenza-mini', kind: 'machine', label: 'Nespresso Essenza Mini',
      aliases: ['nespresso', 'essenza', '胶囊咖啡机', '胶囊机', 'nespresso胶囊机'],
      specs: [
        { label: '类型', value: '胶囊机，19 bar' },
        { label: '单杯浓缩', value: '40 ml（浓缩档）' },
        { label: '水箱', value: '0.6 L' },
        { label: '蒸汽', value: '无蒸汽棒' }
      ],
      notes: '只能用原厂胶囊；做奶咖需要另配奶泡器，或直接做冰饮。'
    },
    {
      id: 'delonghi-ec685', kind: 'machine', label: 'De’Longhi EC685',
      aliases: ['ec685', '德龙ec685', '德龙', '半自动咖啡机'],
      specs: [
        { label: '类型', value: '半自动，15 bar' },
        { label: '粉碗', value: '51 mm 增压粉碗' },
        { label: '蒸汽', value: '手动蒸汽棒' },
        { label: '建议粉量', value: '14–16 g' }
      ],
      notes: '增压粉碗容错高，研磨偏细一点；蒸汽棒先空放冷凝水。'
    },
    {
      id: 'bambino-plus', kind: 'machine', label: 'Breville Bambino Plus',
      aliases: ['bambino', 'breville', '铂富', 'bambino plus'],
      specs: [
        { label: '类型', value: '半自动，9 bar' },
        { label: '粉碗', value: '54 mm' },
        { label: '蒸汽', value: '自动奶泡，可设温度' },
        { label: '建议粉量', value: '16–18 g' }
      ],
      notes: '自动奶泡先选低温档，植物奶更容易打发。'
    },
    {
      id: 'moka-express', kind: 'machine', label: 'Bialetti Moka Express 3 杯份',
      aliases: ['bialetti', '比乐蒂', '摩卡壶', 'moka', 'moka express'],
      specs: [
        { label: '类型', value: '摩卡壶，3 杯份' },
        { label: '下壶水量', value: '100 ml 热水' },
        { label: '粉量', value: '15 g，中细研磨' },
        { label: '压力', value: '约 1–2 bar，不是 9 bar' }
      ],
      notes: '下壶只能装热水，粉槽不要压实；出液变浅立刻离火。'
    },
    {
      id: 'v60-02', kind: 'machine', label: 'Hario V60 02',
      aliases: ['v60', 'hario', '手冲', '滤杯', 'v60手冲'],
      specs: [
        { label: '类型', value: '锥形滤杯，02 号' },
        { label: '建议粉水比', value: '15 g / 250 g' },
        { label: '水温', value: '浅烘 92–94 °C' },
        { label: '总时长', value: '2:15–2:45' }
      ],
      notes: '先闷蒸 30 秒；最后一段中心注水，避免绕圈过度萃取。'
    },
    {
      id: 'aeropress', kind: 'machine', label: 'AeroPress',
      aliases: ['aeropress', '爱乐压'],
      specs: [
        { label: '类型', value: '浸泡+压滤' },
        { label: '建议粉量', value: '15 g' },
        { label: '水温', value: '80–85 °C' },
        { label: '浸泡', value: '1:30，压 30 秒' }
      ],
      notes: '压杆到底会苦，压到“嘶”声前停。'
    },
    {
      id: 'french-press', kind: 'machine', label: '法压壶',
      aliases: ['法压壶', 'french press', '法压'],
      specs: [
        { label: '类型', value: '全浸泡' },
        { label: '研磨', value: '粗砂糖' },
        { label: '粉水比', value: '1:15' },
        { label: '浸泡', value: '4 分钟' }
      ],
      notes: '倒出前先撇掉浮渣，避免细粉入口。'
    },
    {
      id: 'cold-brew', kind: 'machine', label: '冷萃壶',
      aliases: ['冷萃壶', '冷萃', 'cold brew', 'coldbrew'],
      specs: [
        { label: '类型', value: '冷浸泡' },
        { label: '粉水比', value: '100 g / 800 ml' },
        { label: '研磨', value: '中粗' },
        { label: '时间', value: '冷藏 14–16 小时' }
      ],
      notes: '冷藏浸泡更干净；喝前兑水或牛奶 1:1。'
    },
    {
      id: 'comandante-c40', kind: 'grinder', label: 'Comandante C40 MK4',
      aliases: ['c40', 'comandante', '司令官'],
      specs: [
        { label: '刀盘', value: '40 mm 锥刀' },
        { label: '手冲', value: '20–25 格' },
        { label: '意式', value: '8–12 格' },
        { label: '冷萃', value: '28–32 格' }
      ],
      notes: '以 0 格为刀盘闭合点，每次调 1 格记录变化。'
    },
    {
      id: 'timemore-c2', kind: 'grinder', label: 'Timemore C2',
      aliases: ['c2', '泰摩', 'timemore', '栗子c2'],
      specs: [
        { label: '刀盘', value: '38 mm 锥刀' },
        { label: '手冲', value: '18–22 格' },
        { label: '意式', value: '8–11 格' },
        { label: '冷萃', value: '25–28 格' }
      ],
      notes: '细粉略多，手冲最后一段不要搅动。'
    },
    {
      id: 'df64', kind: 'grinder', label: 'DF64 平刀磨',
      aliases: ['df64', 'df64v', '平刀磨'],
      specs: [
        { label: '刀盘', value: '64 mm 平刀' },
        { label: '意式', value: '10–15 刻度（视刀盘）' },
        { label: '手冲', value: '45–55 刻度' }
      ],
      notes: '平刀风味干净，但残粉多，换豆先空磨 2 g。'
    },
    {
      id: 'ek43', kind: 'grinder', label: 'Mahlkönig EK43',
      aliases: ['ek43', 'mahlkonig', '迈赫迪'],
      specs: [
        { label: '刀盘', value: '98 mm 平刀' },
        { label: '意式', value: '1.8–2.4（视校准）' },
        { label: '手冲', value: '8–10' }
      ],
      notes: '校准差异大，第一次用先做一杯 1:2 浓缩定基准。'
    },
    {
      id: 'blade-grinder', kind: 'grinder', label: '砍刀式磨豆机',
      aliases: ['砍刀', '刀盘磨', 'blade grinder', '打粉机'],
      specs: [
        { label: '类型', value: '砍刀/螺旋桨' },
        { label: '均匀度', value: '低，细粉多' },
        { label: '适合', value: '法压/冷萃，不适合意式' }
      ],
      notes: '点动 2–3 秒停一次，摇匀再磨，避免局部过细。'
    },
    {
      id: 'ethiopia-yirgacheffe', kind: 'bean', label: '埃塞俄比亚 耶加雪菲',
      aliases: ['耶加雪菲', 'yirgacheffe', '埃塞俄比亚', 'ethiopia', '埃塞'],
      specs: [
        { label: '处理法', value: '水洗' },
        { label: '烘焙', value: '浅烘' },
        { label: '风味', value: '柑橘、茉莉、红茶' },
        { label: '建议水温', value: '92–94 °C' }
      ],
      notes: '浅烘怕过萃，最后一段降低注水扰动。'
    },
    {
      id: 'colombia-huila', kind: 'bean', label: '哥伦比亚 慧兰',
      aliases: ['慧兰', 'huila', '哥伦比亚', 'colombia'],
      specs: [
        { label: '处理法', value: '水洗' },
        { label: '烘焙', value: '中浅–中烘' },
        { label: '风味', value: '焦糖、坚果、柑橘' },
        { label: '建议水温', value: '90–92 °C' }
      ],
      notes: '甜感好，奶咖和黑咖都稳。'
    },
    {
      id: 'brazil-cerrado', kind: 'bean', label: '巴西 喜拉多',
      aliases: ['喜拉多', 'cerrado', '巴西', 'brazil'],
      specs: [
        { label: '处理法', value: '半日晒/日晒' },
        { label: '烘焙', value: '中–深烘' },
        { label: '风味', value: '巧克力、花生、低酸' },
        { label: '建议水温', value: '88–90 °C' }
      ],
      notes: '做奶咖底子稳；深烘不要用太高水温。'
    },
    {
      id: 'kenya-aa', kind: 'bean', label: '肯尼亚 AA',
      aliases: ['肯尼亚', 'kenya', 'kenya aa', 'aa'],
      specs: [
        { label: '处理法', value: '水洗' },
        { label: '烘焙', value: '浅–中浅' },
        { label: '风味', value: '黑加仑、番茄、明亮酸' },
        { label: '建议水温', value: '92–94 °C' }
      ],
      notes: '酸质强，配奶要选脂肪高的牛奶。'
    },
    {
      id: 'decaf', kind: 'bean', label: '低因咖啡豆',
      aliases: ['低因', 'decaf', '无咖啡因'],
      specs: [
        { label: '处理法', value: '瑞士水/CO₂' },
        { label: '烘焙', value: '中烘' },
        { label: '建议水温', value: '90 °C' }
      ],
      notes: '低因豆结构松，研磨略粗一格，避免苦尾。'
    },
    {
      id: 'oatly-barista', kind: 'milk', label: 'Oatly 咖啡大师燕麦奶',
      aliases: ['oatly', '燕麦奶', 'oat milk', '咖啡大师'],
      specs: [
        { label: '类型', value: '燕麦奶，Barista' },
        { label: '脂肪', value: '3%' },
        { label: '加热', value: '55–60 °C' },
        { label: '打发', value: '可打薄奶泡' }
      ],
      notes: '超过 65 °C 容易分层；先摇匀再倒。'
    },
    {
      id: 'whole-milk', kind: 'milk', label: '全脂牛奶',
      aliases: ['全脂', 'whole milk', '牛奶', '鲜奶'],
      specs: [
        { label: '类型', value: '乳制品，全脂 3.5%' },
        { label: '加热', value: '60–65 °C' },
        { label: '打发', value: '奶泡稳定' }
      ],
      notes: '乳糖不耐受可换无乳糖奶，甜感会更明显。'
    },
    {
      id: 'skim-milk', kind: 'milk', label: '脱脂牛奶',
      aliases: ['脱脂', 'skim', 'skim milk'],
      specs: [
        { label: '类型', value: '乳制品，脱脂' },
        { label: '加热', value: '60–65 °C' },
        { label: '打发', value: '奶泡粗，易消泡' }
      ],
      notes: '适合清爽冰饮，热奶咖建议混一半全脂。'
    },
    {
      id: 'soy-milk', kind: 'milk', label: '豆奶',
      aliases: ['豆奶', 'soy', 'soy milk', '豆浆'],
      specs: [
        { label: '类型', value: '植物奶，大豆' },
        { label: '加热', value: '55–60 °C' },
        { label: '打发', value: '易起泡但消泡快' }
      ],
      notes: '选无糖豆奶；和浅烘豆搭配容易出豆腥味。'
    }
  ];

  function normalize(text) {
    return String(text == null ? '' : text)
      .toLowerCase()
      .replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); })
      .replace(/[’']/g, '')
      .replace(/[\s\-_/·,，。.、()（）]+/g, '')
      .trim();
  }

  function kindOf(label) {
    const l = normalize(label);
    if (/咖啡机|机器|设备|machine/.test(l)) return 'machine';
    if (/磨豆机|磨豆|研磨|grinder/.test(l)) return 'grinder';
    if (/咖啡豆|豆子|品种|bean/.test(l)) return 'bean';
    if (/牛奶|奶|milk/.test(l)) return 'milk';
    return '';
  }

  function match(value, label) {
    const q = normalize(value);
    if (!q) return null;
    const kind = kindOf(label);
    let best = null;
    let bestLen = 0;
    ENTRIES.forEach(function (entry) {
      if (kind && entry.kind !== kind) return;
      entry.aliases.forEach(function (alias) {
        const a = normalize(alias);
        if (!a) return;
        if (q.indexOf(a) >= 0 && a.length > bestLen) {
          best = entry;
          bestLen = a.length;
        }
      });
    });
    return best;
  }

  function specsText(entry) {
    if (!entry) return '';
    return (entry.specs || []).map(function (s) { return s.label + ' ' + s.value; }).join('；');
  }

  function apiText(entry) {
    if (!entry) return '';
    return entry.label + '：' + specsText(entry) + (entry.notes ? '。' + entry.notes : '');
  }

  return {
    ENTRIES: ENTRIES,
    normalize: normalize,
    kindOf: kindOf,
    match: match,
    specsText: specsText,
    apiText: apiText
  };
});
