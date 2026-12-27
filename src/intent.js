import { checkGroupReferences } from './study-language.js'
// Offline suggestions only. A caller reviews the patch before applying it.
// Group indices and their order always refer to the supplied table.
const labels = {
  anova: '普通单因素方差分析',
  welch: 'Welch 双样本 t 检验',
  student: '等方差独立样本 t 检验',
  paired: '配对 t 检验',
  descriptive: '描述统计',
}
const colorMap = {
  蓝: '#3478C4',
  深蓝: '#234781',
  浅蓝: '#78BCEF',
  橙: '#ED873E',
  橘: '#ED873E',
  红: '#D9534F',
  深红: '#A6313C',
  绿: '#25956D',
  青: '#1A9C9A',
  紫: '#8165BE',
  粉: '#DF759C',
  灰: '#8995A4',
  黑: '#202735',
  黄: '#DFB338',
  白: '#FFFFFF',
  blue: '#3478C4',
  red: '#D9534F',
  orange: '#ED873E',
  green: '#25956D',
  purple: '#8165BE',
  teal: '#1A9C9A',
  pink: '#DF759C',
  gray: '#8995A4',
  grey: '#8995A4',
}
const roleNames = [
  ['control', 'ctrl', '对照', '对照组'],
  ['model', '模型', '模型组', '造模组'],
  ['low', 'low dose', 'low-dose', '低剂量', '低剂量组', '低组'],
  ['high', 'high dose', 'high-dose', '高剂量', '高剂量组', '高组'],
]
const normalize = (x) =>
  String(x ?? '')
    .normalize('NFKC')
    .trim()
const unique = (xs) => [...new Set(xs)]
const key = ([a, b]) => (a < b ? a + ':' + b : b + ':' + a)
function distinct(pairs) {
  const seen = new Set()
  return pairs.filter((p) => !seen.has(key(p)) && seen.add(key(p)))
}
const ids = (text) => [...text.matchAll(/\0(\d+)\0/g)].map((m) => +m[1])

function tokenizer(groups) {
  const names = groups.map((g) => normalize(g.name).toLowerCase())
  const map = new Map()
  function add(s, i) {
    if (s && !s.includes('\0')) map.set(s, map.has(s) && map.get(s) !== i ? '?' : i)
  }
  names.forEach((name, i) => {
    add(name, i)
    if (/[\u4e00-\u9fff]组$/.test(name) && name.length >= 3) add(name.slice(0, -1), i)
    for (const family of roleNames) if (family.includes(name)) family.forEach((s) => add(s, i))
  })
  const pattern = [...map.keys()]
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&'))
    .join('|')
  if (!pattern) return (s) => s
  // Latin names (including single-letter names) must match whole words.
  const re = new RegExp(pattern, 'gi')
  return (s) =>
    s.replace(re, (word, at) => {
      if (
        (/^\w/.test(word) && /\w/.test(s[at - 1] || '')) ||
        (/\w$/.test(word) && /\w/.test(s[at + word.length] || ''))
      )
        return word
      return '\0' + map.get(word.toLowerCase()) + '\0'
    })
}

function style(text, spec, patch, questions, warnings) {
  // Protect literal labels from the method, group and colour recognizers.
  text = text.replace(
    /((?:纵|垂直|y)\s*轴(?:的)?\s*(?:标题|名称|标签)?|图标题|图名|主标题|标题)\s*(?:[:=]|(?:改成|改为|改到|换成|设置为|设为|叫做|写成|为))\s*(?:[“"「]([^”"」]+)[”"」]|([^,;。!?\n]+))/gi,
    (_, field, q, v) => {
      const value = (q || v || '').trim()
      if (!value || value.length > 100) questions.push('标题请用 1 到 100 个字符。')
      else if (/^(?:纵|垂直|y)/i.test(field)) {
        if (/^[+-]?[\d.]+(?:\s*[-~至到]+\s*[\d.]+)?$/.test(value))
          questions.push('请明确纵轴上限，例如“纵轴上限 35”。')
        else patch.yTitle = value
      } else patch.title = value
      return ' '
    },
  )
  if (patch.yTitle) text = text.replace(/(^|[,;])\s*上限/, '$1纵轴上限')
  const limit = text.match(
    /(?:纵|y)\s*轴(?:的)?\s*(?:上限|最大值|最高值|顶端)\s*(?:[=:]|调到|改到|改为|设为|设置为|改成|为|到)?\s*(自动|默认|恢复自动|[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)/i,
  )
  if (limit) {
    if (/自动|默认/.test(limit[1])) patch.yMax = null
    else if (Number.isFinite(+limit[1]) && +limit[1] > 0) patch.yMax = +limit[1]
    else questions.push('纵轴上限需是正数，也可以设为自动。')
  }
  if (/(?:纵|y)\s*轴.{0,3}(?:下限|范围|最小值|起点)|对数轴|log\s*(?:轴|scale)/i.test(text)) {
    questions.push('当前仅支持设置纵轴标题和上限。是否只调整这两项？')
  }
  const chart = [
    ...text.matchAll(
      /散点图?|点图|柱状?图|条形图|箱线图?|箱须图?|盒须图?|配对(?:连线|线|图)|\b(dot|bar|box)(?:\s*plot)?\b/gi,
    ),
  ].at(-1)?.[0]
  if (chart)
    patch.chart = /箱|盒|box/i.test(chart)
      ? 'box'
      : /柱|条|bar/i.test(chart)
        ? 'bar'
        : /配对/.test(chart)
          ? 'paired'
          : 'dot'
  const err = [...text.matchAll(/标准误(?:差)?|标准差|\b(?:sem|sd)\b/gi)].at(-1)?.[0]
  if (/(?:去掉|不要|隐藏|取消|不显示|不画|无)(?:误差[线棒条]?|标准差|标准误|sd|sem)/i.test(text))
    patch.error = 'none'
  else if (err) patch.error = /标准误|sem/i.test(err) ? 'sem' : 'sd'
  if (/(?:去掉|不要|隐藏|取消|不显示|不画|无)(?:所有|全部)?(?:显著性|标注|星号|括号|p\s*值)/i.test(text))
    patch.annotations = 'none'
  else if (/星号|星标|星星|星级|\*{2,}/.test(text)) patch.annotations = 'stars'
  else if (
    /(?:图上|显示|标注|改成|用|改为|展示|标出|写出|换成|标明|保留)[^,;。]{0,80}(?:p\s*值|p-value)/i.test(text)
  )
    patch.annotations = 'p'
  return text
}

function recolor(part, spec, patch, questions) {
  const palette =
    /(?:#[\da-f]{6}(?![\da-f])|深蓝|浅蓝|深红|[蓝红橙橘绿青紫粉灰黑黄白]色|\b(?:blue|red|orange|green|purple|teal|pink|gr[ae]y)\b)/gi
  const colors = [...part.matchAll(palette)]
  if (!colors.length) return false
  const names = unique(ids(part))
  const all = /所有组|全部组|每组|全图|各组|都改成/.test(part) && !names.length
  if ((!names.length && !all) || (colors.length !== 1 && colors.length !== names.length)) {
    questions.push('请逐组说明颜色，例如“把 High 改成橙色”。')
    return true
  }
  const next = (patch.colors || spec.colors || []).slice()
  if (next.length !== spec.groups.length) {
    questions.push('请先为每组设置初始颜色。')
    return true
  }
  ;(all ? spec.groups.map((_, i) => i) : names).forEach((i, k) => {
    const token = (colors[k] || colors[0])[0].toLowerCase().replace('色', '')
    next[i] = colorMap[token] || token
  })
  patch.colors = next
  return true
}

function targets(s, n) {
  const indexes = ids(s)
  const single = unique(indexes)
  const all = /两两(?:比较|对比|检验)|两两$|全配对|所有(?:组间)?比较|全部(?:组间)?比较|all pairs/i.test(s)
  const list = all && single.length > 1 ? single : Array.from({ length: n }, (_, i) => i)
  if (all && single.length !== 1) return list.flatMap((a, k) => list.slice(k + 1).map((b) => [a, b]))
  if (
    single.length === 1 &&
    /(?:所有|其余|其他|其它|每|各)(?:的)?组|(?:分别|都|全部|所有|均)(?:和|跟|与|对)|以.*为(?:参照|对照|基准)|作为(?:对照|参照)|vs\s*all/i.test(
      s,
    )
  ) {
    const ref = single[0]
    return list.filter((i) => i !== ref).map((i) => [ref, i])
  }
  if (/分别|各自|均与|都与|都和/.test(s) && indexes.length > 2) {
    const before = ids(s.split(/分别|各自|均与|都与|都和/)[0])
    if (before.length === 1) return indexes.slice(1).map((i) => [before[0], i])
    if (before.length === indexes.length - 1) return before.map((i) => [i, indexes.at(-1)])
  }
  const parts = s.split(/[,、;。!?\n]/).filter((x) => ids(x).length)
  // Do not interpret an unqualified list of three names as all pairwise tests.
  if (
    parts.some((x) => ids(x).length !== 2 && !/\0\d+\0\s*(?:和|与|跟|vs\.?|对|比|[-–—/])\s*\0\d+\0/i.test(x))
  )
    return null
  if (!parts.length) return null
  const out = []
  for (const part of parts) {
    const group = ids(part)
    if (group.length === 2) out.push(group)
    else {
      const matches = [...part.matchAll(/\0(\d+)\0\s*(?:和|与|跟|vs\.?|对|比|[-–—/])\s*\0(\d+)\0/gi)]
      if (matches.length * 2 !== group.length) return null
      out.push(...matches.map((m) => [+m[1], +m[2]]))
    }
  }
  return out
}

function comparisons(text, spec, patch, questions, warnings) {
  // Editing error bars or annotations must not delete statistical tests.
  text = text.replace(
    /(?:去掉|移除|删除|不要|取消|隐藏|不显示|不画)(?:误差[线棒条]?|标准差|标准误|sd|sem|显著性标记|星号|p\s*值)/gi,
    '',
  )
  const before = spec.pairs || []
  const n = spec.groups.length
  const hide = /隐藏|不显示|不展示|不标(?:出|注)|不画|去掉.{1,22}标注/.test(text)
  const show =
    /只(?:在图上)?(?:展示|显示|画|标|保留.{0,50}(?:标注|括号|星号|[pP]\s*值|显著性))|(?:显示|展示|标注|图上|标出|标明).{0,25}\0/.test(
      text,
    )
  const visual = hide || show
  if (/(?:只|仅)(?:显示|标出|标注|画|保留)(?:有)?显著/.test(text)) {
    questions.push('请给出预先指定的展示组对。当前不会按显著性自动筛选结果。')
    return
  }
  if (/只(?:看|保留)/.test(text) && !visual && ids(text).length) {
    questions.push('只在图上显示这几对，还是要重新指定统计比较？')
    return
  }
  const unmatched = text.replace(/\0\d+\0\s*组?\s*vs\.?\s*\0\d+\0/gi, '').replace(/\0\d+\0\s*vs\s*all/gi, '')
  if (/\bvs\b/i.test(unmatched)) {
    questions.push('有未匹配的组名。请用表头逐对指定比较。')
    return
  }
  if (
    !visual &&
    /(?:只|仅)(?:做|看|要)?(?:整体|总体)(?:检验|分析|比较|差异)?|(?:不要|不做|取消)(?:组间|事后|两两|多重)比较/.test(
      text,
    )
  ) {
    if (ids(text).length) questions.push('只检验整体，还是同时检验列出的组对？')
    else {
      patch.pairs = []
      patch.shown = null
    }
    return
  }
  const add = /追加|增加|新增|添加|补做|加上|再(?:加|比较|检验)/.test(text)
  const remove = /移除|去掉|删除|取消|不再检验|不再比较|排除/.test(text)
  if (visual && /(?:追加|新增|重新检验|补做|增加|再比较)/.test(text)) {
    questions.push('请把改变检验和改变图上标注分成两条指令。')
    return
  }
  if (visual && /(?:所有|全部)(?:的)?(?:比较|标注|括号)/.test(text) && !ids(text).length) {
    patch.shown = hide ? [] : null
    return
  }
  if (/(?:取消|移除|清空|删除)(?:所有|全部)?(?:组间)?比较/.test(text) && !ids(text).length) {
    patch.pairs = []
    patch.shown = null
    return
  }
  if (!ids(text).length && !/两两|全配对|所有比较|全部比较|all pairs/i.test(text)) {
    if (
      n === 2 &&
      !visual &&
      /比较|对比|差异|检验/.test(text) &&
      !/(?:比较|对比)\s*[a-z0-9]{1,10}\s*(?:与|跟|和)/i.test(text)
    ) {
      patch.pairs = [[0, 1]]
      patch.shown = null
    } else if (
      /各组.{0,6}(?:与|和|跟)|只(?:比较|检验)|(?:比较|对比).{0,15}(?:和|与|跟)|分别(?:和|与)|vs\b/i.test(text)
    ) {
      questions.push('请用表头指定比较双方，例如“比较 A vs B、A vs C”。')
    }
    return
  }
  if (
    /(?:不要|不做|不比|除外|除了|但不|而不|不是|别比)/.test(text) ||
    (remove && /[,、;]/.test(text) && /只比较|同时比较|再比较|只检验/.test(text))
  ) {
    questions.push('请直接列出最终要检验的组对，避免把排除项加入检验。')
    return
  }
  if (
    !visual &&
    !/比较|对比|检验|差异|组间|两两|全配对|vs\b|分别和|分别与|all pairs|对照|参照|追加|补做|新增|删除|移除/i.test(
      text,
    )
  )
    return
  // Ignore no unknown pair in a comma-separated list.
  if (
    text
      .split(/[,、;。!?\n]/)
      .some((part) => !ids(part).length && /(?:[a-z0-9]+|组)\s*(?:和|与|跟)\s*(?:[a-z0-9]+|.+组)/i.test(part))
  ) {
    questions.push('比较名单里有未匹配的组名，请核对表头。')
    return
  }
  const pairs = targets(text, n)
  if (!pairs?.length || pairs.some(([a, b]) => a === b)) {
    questions.push('无法唯一确定组对。请逐对输入表头，例如“比较 A vs B、A vs C”。')
    return
  }
  const wanted = distinct(pairs)
  const keys = new Set(wanted.map(key))
  if (visual) {
    if (!wanted.every((p) => before.some((q) => key(p) === key(q)))) {
      questions.push('想标注的组对尚未全部检验。要先把它们加入统计比较吗？')
      return
    }
    patch.shown = (hide ? spec.shown || before : before).filter((p) =>
      hide ? !keys.has(key(p)) : keys.has(key(p)),
    )
  } else {
    if (remove && !wanted.every((p) => before.some((q) => key(q) === key(p)))) {
      questions.push('要移除的组对不在当前检验中，请核对。')
      return
    }
    patch.pairs = remove
      ? before.filter((p) => !keys.has(key(p)))
      : add
        ? distinct(before.concat(wanted))
        : wanted
    patch.shown = null
    if (add) warnings.push('若已看过结果，新增的比较应标记为探索性。校正将覆盖更新后的整组检验。')
  }
}

export function interpret(text, spec) {
  const questions = [],
    warnings = [],
    patch = {}
  const groups = spec?.groups || []
  const n = groups.length
  const ask = (reply) => ({ patch: {}, reply, warnings: [], questions: [reply] })
  if (!n) return ask('请先粘贴数据并填写组名。')
  let s = normalize(text).replace(/\0/g, '')
  if (!s || s.length > 2000) return ask('请用 1 到 2000 个字描述目的，或分步提出修改。')
  if (
    !groups.every((g) => normalize(g.name)) ||
    unique(groups.map((g) => normalize(g.name).toLowerCase())).length !== n
  )
    return ask('请先给每组填写不同的表头。')
  if (
    /^(?:四组独立(?:样本)?[,， ]*)?(?:第[一1]组(?:作为|为|作)对照[,， ]*)?(?:做|使用|用)?\s*Dunnett(?:\s*(?:检验|校正|比较))?[。!]?$/i.test(
      s,
    )
  ) {
    if (!/第[一1]组/.test(s))
      return ask(
        'Dunnett 预设只支持首组为对照。若设计匹配，请明确输入“四组独立样本，第一组为对照，Dunnett”。',
      )
    if (n !== 4 || (!s.includes('独立') && spec.design !== 'independent'))
      return ask('本机 Dunnett 预设须有四组独立观测，第一组是对照。请先核对设计。')
    return {
      reply: '使用 Prism 本机四组预设。' + groups[0].name + ' 为对照，替换为三对比较。',
      questions: [],
      warnings: ['固定 α = 0.05。先核对残差正态性、独立性和方差齐性。应用后请到 Prism 页执行。'],
      patch: {
        design: 'independent',
        method: 'anova',
        correction: 'dunnett',
        pairs: [
          [0, 1],
          [0, 2],
          [0, 3],
        ],
        alpha: 0.05,
        shown: null,
      },
    }
  }
  s = style(s, spec, patch, questions, warnings)
  const tagged = tokenizer(groups)(s)
  if (tagged.includes('\0?\0')) return ask('有多个组对应同一名称，请先消除表头或别名的歧义。')
  try {
    for (const part of tagged.split(/[,;。!?\n]/)) checkGroupReferences(part, true)
  } catch (error) {
    return ask(error.message)
  }
  const clean = tagged
    .split(/[,;。!?\n]/)
    .map((part) => {
      if (!recolor(part, spec, patch, questions)) return part
      if (/比较|检验|vs\b|显著性/.test(part)) questions.push('请用逗号隔开修改颜色和比较组别的指令。')
      return ''
    })
    .join(',')
  if (
    /(?:不|非)独立|(?:不是|并非|没有|无|不确定是否|不能确认)(?:独立|配对)|是否(?:是)?(?:独立|配对)|配对还是独立|独立还是配对/.test(
      clean,
    )
  )
    return ask('请确认实验单位和各行的对应关系，不能从表格排列判断是否配对。')
  if (/小提琴图|雷达图|饼图|热图|折线图|曲线图|95\s*%?\s*(?:ci|置信区间)/i.test(clean))
    return ask('这种图形或误差线暂不支持。可选散点图、柱状图、箱线图，两组配对时可连线。')
  const independent = /独立|非配对|不配对|未配对|不同(?:个体|样本|小鼠)|unpaired|independent/i.test(clean)
  const paired =
    /(?:配对|同一(?:批|只|位|个|名)?(?:受试者|个体|患者|动物|小鼠|样本)|自身前后|自身对照|治疗前后|\bpaired\b)/i.test(
      clean.replace(/非配对|不配对|未配对|配对(?:连线|线|图)|全配对/g, ''),
    )
  const design = independent ? 'independent' : paired ? 'paired' : spec.design || 'unknown'
  const summary = /仅(?:作|做|看|要)?描述|只(?:做|看|要)?描述|只汇总|不做(?:假设)?检验|描述统计/.test(clean)
  const analysis =
    summary ||
    paired ||
    independent ||
    /检验|实验目的|哪种方法|怎么分析|什么分析|比较|差异|对比|研究|影响|有效|是否|anova|welch|student|vs\b|方差|相关|回归|非参数|重复测量|技术重复|两两|总体|整体|疗效|药效|改善|降低|升高|缓解|t\s*test/i.test(
      clean,
    )
  const unsupported = /技术重复|复孔|技术复孔|伪重复|重复孔/.test(clean)
  const complex =
    /双因素|两因素|多因素|二因素|交互作用|嵌套|混合效应|剂量依赖|剂量反应|趋势检验|生存|回归|相关(?:性|分析|系数)|列联|卡方|阳性率|存活率|非参数|非正态|不服从正态|秩和|中位数检验|mann.?whitney|wilcoxon|kruskal|friedman|two.way|dunnett|tukey|sidak|šidák|fdr|单侧检验/i.test(
      clean,
    )
  const welch = /welch|不等方差|方差不齐|异方差/i.test(clean)
  const student = /student|方差齐性成立|方差相等|等方差(?!假设)/i.test(clean.replace(/不等方差/g, ''))
  const ordinary = /anova|方差分析/i.test(clean)
  if (unsupported) return ask('技术重复不能直接当作独立样本。每一行是否已按独立实验单位汇总？')
  if (
    !summary &&
    (complex ||
      (n > 2 &&
        ((design === 'paired' && analysis) ||
          /重复测量|多时间点|纵向|前后配对/.test(clean) ||
          welch ||
          student)))
  ) {
    return ask('这项设计或方法超出当前预览的检验范围。请在 Prism 中核对专门的分析方式，或改为仅做描述统计。')
  }
  if (
    (independent && paired) ||
    ((paired || design === 'paired') && (welch || student || ordinary)) ||
    (welch && student)
  )
    return ask('设计与检验要求有冲突。各组是独立样本，还是按行一一对应的同一对象？')
  if (patch.chart === 'paired' && (n !== 2 || design !== 'paired'))
    return ask('配对连线须有两列并按行一一对应。确认是两组配对数据吗？')
  if (independent || paired) patch.design = design
  if (n > 2 && /\bt\s*(?:检验|test)|多次t检验/i.test(clean))
    return ask('三组及以上暂不支持逐对独立 t 检验。若满足条件，可在单因素方差分析中指定比较并统一校正。')
  if (design === 'paired' && n === 2 && analysis) {
    const left = groups[0].values || [],
      right = groups[1].values || []
    if (left.length !== right.length || left.some((v, i) => v == null || right[i] == null))
      return ask('两组有缺失值或行数不等。请先逐行核对配对关系，避免错配。')
  }
  comparisons(clean, spec, patch, questions, warnings)
  const visualOnly = patch.shown !== undefined && !patch.pairs
  if (summary) {
    patch.method = 'descriptive'
    patch.pairs = []
    patch.shown = null
  } else if ((analysis || patch.pairs) && !visualOnly) {
    if (n < 2) questions.push('组间检验至少需要两组数据。')
    else if (design === 'unknown') questions.push('各列是独立样本，还是同一对象按行配对？确认后再选择检验。')
    else if (n === 2) {
      if (ordinary) questions.push('两列数据当前支持 t 检验。要采用双侧 t 检验吗？')
      else {
        patch.method =
          design === 'paired'
            ? 'paired'
            : student
              ? 'student'
              : welch
                ? 'welch'
                : spec.method === 'student'
                  ? 'student'
                  : 'welch'
        if (!patch.pairs) {
          patch.pairs = [[0, 1]]
          patch.shown = null
        }
      }
    } else {
      patch.method = 'anova'
      if (!(patch.pairs ?? spec.pairs)?.length && !questions.length && !/总体|整体|只做方差分析/.test(clean))
        questions.push('要只做整体检验，还是指定组对？可输入“各组与对照组比较”或“两两比较”。')
    }
  }
  if (/holm[\s-]*bonferroni|霍尔姆[\s-]*(?:邦费罗尼|邦弗伦尼)/i.test(clean)) patch.correction = 'holm'
  else if (/bonferroni|邦费罗尼|邦弗伦尼/i.test(clean)) patch.correction = 'bonferroni'
  else if (/holm|霍尔姆/i.test(clean)) patch.correction = 'holm'
  else if (/(?:不做|不|无需|取消|无)(?:多重(?:比较)?)?校正/.test(clean)) patch.correction = 'none'
  else if (
    patch.pairs?.length > 1 &&
    !spec.pairs?.length &&
    !['holm', 'bonferroni'].includes(spec.correction)
  )
    patch.correction = 'bonferroni'
  const alpha = clean.match(
    /(?:α|alpha|显著性水平|检验水准)\s*(?:[=:]|设为|为|改为)?\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(%?)/i,
  )
  if (alpha) {
    const a = +alpha[1] / (alpha[2] ? 100 : 1)
    if (a > 0 && a < 1) patch.alpha = a
    else questions.push('请给出 0 与 1 之间的显著性水平，例如 0.05。')
  }
  if (patch.method === 'anova' || patch.method === 'student')
    warnings.push('请核对独立实验单位、组内残差近似正态及方差齐性。')
  if (patch.method === 'paired') warnings.push('请确认同一行来自同一对象，且成对差值近似正态。')
  if (patch.method === 'welch') warnings.push('Welch 检验允许方差不同，请核对样本独立性、分布和极端值。')
  if (
    (patch.pairs ?? spec.pairs)?.length > 1 &&
    (patch.correction ?? spec.correction) === 'none' &&
    !visualOnly
  )
    warnings.push('多次比较未校正，整体误报风险会升高。')
  const notes = []
  if (patch.method) notes.push('建议采用' + labels[patch.method])
  if (patch.pairs?.length)
    notes.push('检验 ' + patch.pairs.map(([a, b]) => groups[a].name + ' vs ' + groups[b].name).join('、'))
  if (patch.correction)
    notes.push({ holm: 'Holm 校正', bonferroni: 'Bonferroni 校正', none: '不校正' }[patch.correction])
  if (visualOnly && !patch.correction && patch.alpha === undefined)
    notes.push('仅调整图上显示，保留全部检验及其校正范围')
  if (patch.chart)
    notes.push('改为' + { dot: '散点图', bar: '柱状图', box: '箱线图', paired: '配对连线图' }[patch.chart])
  if (patch.error)
    notes.push({ sd: '误差线用标准差', sem: '误差线用标准误', none: '隐藏误差线' }[patch.error])
  if (patch.annotations)
    notes.push({ p: '标注 P 值', stars: '标注星号', none: '隐藏显著性标注' }[patch.annotations])
  if (patch.colors) {
    const names = groups.filter((g, i) => patch.colors[i] !== spec.colors[i]).map((g) => g.name)
    notes.push(names.length ? '更新' + names.join('、') + '的颜色' : '目标颜色已设置')
  }
  if (patch.shown?.length)
    notes.push('图中保留 ' + patch.shown.map(([a, b]) => groups[a].name + ' vs ' + groups[b].name).join('、'))
  if (patch.title) notes.push('图标题改为“' + patch.title + '”')
  if (patch.yTitle) notes.push('纵轴标题改为“' + patch.yTitle + '”')
  if (patch.yMax !== undefined) notes.push('纵轴上限设为' + (patch.yMax ?? '自动'))
  if (!Object.keys(patch).length && !questions.length)
    questions.push('暂未识别。请说明实验设计、预设比较或一项图形修改。')
  const reply =
    notes.join('。') || (questions.length ? '还需确认实验意图。' : '已生成修改建议，请确认后应用。')
  return { patch, reply, warnings: unique(warnings), questions: unique(questions) }
}
