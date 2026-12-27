import { displayFields, cleanColumnDisplay, validateColumnDisplay } from './native-display.js'
// Shared at the user interface, model and local host boundaries. No process or file access.
import { styleFields, validateStyle } from './native-style.js'
export const nativeMethods = {
  student: '独立样本 t 检验 · 等方差',
  welch: 'Welch 独立样本 t 检验',
  paired: '配对 t 检验',
  mannWhitney: 'Mann–Whitney 检验',
  ks: 'Kolmogorov–Smirnov 两样本检验',
  logWelch: '对数正态 Welch t 检验',
  logStudent: '对数正态独立 t 检验 · 等几何标准差',
  logPaired: '配对比值 t 检验 · 对数正态',
  wilcoxon: 'Wilcoxon 配对符号秩检验',
  anova: '普通单因素 ANOVA',
  welchAnova: 'Brown–Forsythe 与 Welch ANOVA',
  kruskal: 'Kruskal–Wallis 检验',
  rmAnova: '重复测量单因素 ANOVA',
  friedman: 'Friedman 检验',
  descriptive: '仅描述统计',
}
export const nativeCorrections = {
  none: '不做事后比较',
  dunn: 'Dunn · 自选组对',
  bonferroni: 'Bonferroni · 自选组对',
  sidak: 'Šídák · 自选组对',
  holmSidak: 'Holm–Šídák · 自选组对',
  dunnett: 'Dunnett · 与首列比较',
  tukey: 'Tukey · 全部两两比较',
}
export const nativeSchemes = [
  'Prism Light',
  'Viridis',
  'Colorblind Safe',
  'Black and White',
  'Ocean',
  'Flames',
]
export const nativeCharts = {
  dot: '散点图',
  bar: '柱图叠加散点',
  box: '箱线图 · 最小值至最大值',
}
export const nativeLabels = { stars: '星号', p: '精确 P 值', none: '隐藏标注' }
export const isMatched = (method) =>
  ['paired', 'logPaired', 'wilcoxon', 'rmAnova', 'friedman'].includes(method)
export const customCorrection = (c) => ['bonferroni', 'sidak', 'holmSidak', 'dunn'].includes(c)
export function correctionChoices(method) {
  if (['anova', 'rmAnova'].includes(method))
    return ['none', 'bonferroni', 'sidak', 'holmSidak', 'tukey', 'dunnett']
  if (['kruskal', 'friedman'].includes(method)) return ['none', 'dunn']
  return ['none']
}
export const nativePairs = (n) =>
  Array.from({ length: n }, (_, i) => Array.from({ length: n - i - 1 }, (_, j) => [i, i + j + 1])).flat()
export function nativeChoices(n) {
  return [
    ...(n === 2
      ? ['welch', 'student', 'paired', 'mannWhitney', 'wilcoxon', 'ks', 'logWelch', 'logStudent', 'logPaired']
      : ['anova', 'welchAnova', 'kruskal', 'rmAnova', 'friedman']),
    'descriptive',
  ]
}

const requiredFields = [
  'method',
  'correction',
  'pairs',
  'chart',
  'scheme',
  'yMin',
  'yMax',
  'yStep',
  'yTitle',
  'title',
  'annotations',
  'shown',
]
const fields = [...requiredFields, ...styleFields, ...displayFields]
const check = (ok, msg) => {
  if (!ok) throw Error(msg)
}
const safeText = (s) =>
  typeof s === 'string' &&
  !!s &&
  s === s.trim() &&
  !/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069\ud800-\udfff\ufffe\uffff]/u.test(s)
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
function checkFields(p) {
  check(
    p && typeof p === 'object' && !Array.isArray(p) && Object.keys(p).every((k) => fields.includes(k)),
    '方案中包含未知设置，请重新核对。',
  )
}
function checkPairs(pairs, n, max) {
  check(Array.isArray(pairs) && pairs.length <= max, '比较或标注数量超限。')
  const seen = new Set()
  for (const pair of pairs) {
    check(
      Array.isArray(pair) &&
        pair.length === 2 &&
        Number.isInteger(pair[0]) &&
        Number.isInteger(pair[1]) &&
        pair[0] >= 0 &&
        pair[0] < pair[1] &&
        pair[1] < n,
      '比较须按列从左至右指定两个不同的组。',
    )
    check(!seen.has(String(pair)), '组间比较重复。')
    seen.add(String(pair))
  }
  return seen
}
export function validateNativeGroups(groups) {
  check(Array.isArray(groups) && groups.length >= 2 && groups.length <= 12, '请在「数据」页输入 2–12 列。')
  const names = new Set()
  return Array.from(groups, (g, index) => {
    check(
      safeText(g?.name) && g.name.length <= 40 && !/^[=+@-]/.test(g.name),
      '组名应为 1–40 字的单行文字，不得有首尾空格或以 = + @ - 开头。',
    )
    const name = g.name.normalize('NFKC').toLowerCase()
    check(!names.has(name), '存在重复组名，请核对大小写和全角字符。')
    names.add(name)
    check(Array.isArray(g.values) && g.values.length >= 1 && g.values.length <= 1000, '每列应有 1–1000 行。')
    const values = Array.from(g.values)
    check(
      values.every((x) => x === null || Number.isFinite(x)),
      '读数只能是有限数值或空单元格。',
    )
    check(values.some(Number.isFinite), '第 ' + (index + 1) + ' 列至少需要一项观测。')
    return { name: g.name, values }
  })
}

// Complete only omitted fields. Explicit contradicting requests must reach the validator.
export function fillNativePlan(patch, n, previous = null) {
  checkFields(patch)
  check(Number.isInteger(n) && n >= 2 && n <= 12, '请核对列数。')
  const p = {
    chart: 'dot',
    scheme: 'Prism Light',
    yMin: null,
    yMax: null,
    yStep: null,
    yTitle: '观测值',
    title: '组间比较',
    shown: null,
    ...previous,
    ...patch,
  }
  if (!Object.hasOwn(p, 'correction'))
    p.correction = p.pairs?.length ? correctionChoices(p.method)[1] || 'none' : 'none'
  if (!Object.hasOwn(p, 'pairs')) {
    if (n === 2 && p.method !== 'descriptive') p.pairs = [[0, 1]]
    else if (p.correction === 'tukey') p.pairs = nativePairs(n)
    else if (p.correction === 'dunnett') p.pairs = nativePairs(n).filter(([a]) => !a)
    else p.pairs = []
  }
  if (!Object.hasOwn(p, 'annotations'))
    p.annotations = p.pairs?.length && (p.shown ?? p.pairs).length <= 20 ? 'stars' : 'none'
  return cleanColumnDisplay(p, patch)
}

export function validateNativeShape(p, n, previous = null) {
  checkFields(p)
  check(Number.isInteger(n) && n >= 2 && n <= 12, '需要 2–12 列。')
  check(
    requiredFields.every((k) => Object.hasOwn(p, k)),
    '方案缺少必要字段，请重新生成。',
  )
  check(nativeChoices(n).includes(p.method), '当前检验方法与列数不符。')
  check(
    typeof p.correction === 'string' && Object.hasOwn(nativeCorrections, p.correction),
    '不支持此比较校正。',
  )
  check(correctionChoices(p.method).includes(p.correction), '所选检验不支持当前多重比较方法。')
  if (previous)
    check(
      ['method', 'correction', 'pairs'].every((k) => eq(previous[k], p[k])),
      '改图不能更改统计方法、比较范围或校正。请重开原生对话。',
    )
  const family = checkPairs(p.pairs, n, customCorrection(p.correction) ? 20 : (n * (n - 1)) / 2)
  if (customCorrection(p.correction)) {
    check(family.size > 0, '请明确选择 1–20 对比较。')
  } else {
    const required = fillNativePlan({ method: p.method, correction: p.correction }, n).pairs
    check(
      required.length === family.size && required.every((pair) => family.has(String(pair))),
      '比较组对与检验或校正方法不符，请重新核对。',
    )
  }
  check(
    typeof p.chart === 'string' &&
      Object.hasOwn(nativeCharts, p.chart) &&
      nativeSchemes.includes(p.scheme) &&
      typeof p.annotations === 'string' &&
      Object.hasOwn(nativeLabels, p.annotations),
    '请核对图型、配色和标注方式。',
  )
  if (p.shown !== null) {
    const shown = checkPairs(p.shown, n, 20)
    check(shown.size && [...shown].every((k) => family.has(k)), '图上标注须从已检验的组对里选择。')
  }
  if (p.annotations !== 'none') {
    check(family.size, '此方案没有组间比较，请隐藏标注。')
    check((p.shown ?? p.pairs).length <= 20, '图上最多标注 20 对。请缩小显示范围或隐藏标注。')
  }
  validateColumnDisplay(p, n)
  const axis = [p.yMin, p.yMax, p.yStep]
  if (!axis.every((x) => x === null)) {
    check(
      axis.every(Number.isFinite) && p.yMin < p.yMax && p.yStep > 0,
      '请同时指定纵轴下限、上限及正刻度间隔，或全部留空以自动缩放。',
    )
    const ticks = (p.yMax - p.yMin) / p.yStep
    check(ticks >= 1 && ticks <= 100, '请调整纵轴间隔，保留 1–100 格。')
  }
  for (const title of [p.title, p.yTitle])
    check(
      safeText(title) && title.length <= 60 && !/["'“”‘’\\]/.test(title),
      '图题和纵轴标题均需 1–60 字，不能有引号、反斜杠或控制字符。',
    )
  validateStyle(p, n)
  const result = Object.fromEntries(fields.filter((k) => Object.hasOwn(p, k)).map((k) => [k, p[k]]))
  if (result.colors) result.colors = result.colors.map((c) => c?.toUpperCase() ?? null)
  for (const k of ['pairs', 'shown']) if (result[k]) result[k] = result[k].map(([a, b]) => [a, b])
  return result
}

export function validateNativePlan(plan, groups, previous = null) {
  const valid = validateNativeGroups(groups)
  const p = validateNativeShape(plan, valid.length, previous)
  if (p.method !== 'descriptive')
    check(
      valid.every((g) => g.values.filter(Number.isFinite).length >= 2),
      '统计检验每组至少需要两项有效观测。',
    )
  if (p.method.startsWith('log'))
    check(
      valid.every((g) => g.values.every((x) => x === null || x > 0)),
      '对数正态检验要求所有有效值严格大于零。',
    )
  if (isMatched(p.method))
    check(
      valid.every((g) => g.values.length === valid[0].values.length && !g.values.includes(null)),
      '配对与重复测量要求每一行对应同一实验单位，各列等长且没有缺失。请核实配对关系。',
    )
  return p
}
