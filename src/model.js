export const palette = [
  '#237f73',
  '#cf6745',
  '#5379bd',
  '#a571b1',
  '#bb8a38',
  '#438cae',
  '#c4597e',
  '#66783e',
  '#516284',
  '#81aa6c',
  '#bc715d',
  '#727380',
]
export const methods = {
  descriptive: '仅描述统计',
  welch: 'Welch 独立样本 t 检验',
  student: '等方差独立样本 t 检验',
  paired: '配对 t 检验',
  anova: '普通单因素方差分析',
}
export const designs = { unknown: '待确认', independent: '独立样本', paired: '配对样本' }
export const corrections = {
  bonferroni: 'Bonferroni',
  holm: 'Holm',
  none: '不校正',
  dunnett: 'Dunnett · Prism 四组预设',
}
export const dunnettPairs = [
  [0, 1],
  [0, 2],
  [0, 3],
]
export const charts = { dot: '散点图', bar: '柱状图', box: '箱线图', paired: '配对图' }
export const errors = { sd: '标准差 SD', sem: '标准误 SEM', none: '仅均值' }
export const annotations = { p: 'P 值', stars: '星号', none: '隐藏' }
export const demoText =
  'Control\tModel\tLow\tHigh\n12\t24\t19\t15\n14\t23\t23\t18\n11\t27\t17\t14\n13\t22\t22\t16\n10\t26\t20\t17\n15\t25\t21\t19'
export function table(text, header = 'auto') {
  if (typeof text !== 'string' || text.length > 250000) throw Error('请使用 250 KB 以内的 CSV 或制表符文本。')
  const raw = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n+$/, '')
  const delim = raw.includes('\t') ? '\t' : raw.includes(',') ? ',' : ';'
  const rows = raw.split('\n').map((line, index) => {
    const row = []
    let q = false,
      closed = false,
      s = ''
    for (let i = 0; i < line.length; i++) {
      const c = line[i]
      if (c === '"') {
        if (q && line[i + 1] === '"') {
          s += '"'
          i++
        } else if (q) {
          closed = true
          q = false
        } else if (!s.trim() && !closed) {
          q = true
          s = ''
        } else throw Error('第 ' + (index + 1) + ' 行引号位置有误。')
      } else if (!q && c === delim) {
        row.push(s.trim())
        s = ''
        closed = false
      } else if (closed && c.trim()) throw Error('第 ' + (index + 1) + ' 行引号后有多余内容。')
      else s += c
    }
    if (q) throw Error('第 ' + (index + 1) + ' 行引号未闭合。请用单行组名。')
    row.push(s.trim())
    return row
  })
  const n = rows.reduce((m, r) => Math.max(m, r.length), 0)
  if (n < 2 || n > 12 || rows.length > 1001)
    throw Error('请输入 2–12 列，每列最多 1000 个观测。每一列代表一组。')
  if (
    header === 'auto' &&
    rows[0].some((x) => numeric(x.replace(/^−/, '-'))) &&
    rows[0].some((x) => x && !numeric(x.replace(/^−/, '-')))
  )
    throw Error('首行混有数字和文字。请先选择“首行为组名”或“首行为数据”再粘贴。')
  if (header === false || (header === 'auto' && rows[0].every((x) => numeric(x.replace(/^−/, '-')) || !x)))
    rows.unshift(Array.from({ length: n }, (_, i) => '组 ' + (i + 1)))
  if (rows.length > 1001) throw Error('每列最多 1000 个观测。')
  return rows.map((r) => Array.from({ length: n }, (_, i) => r[i] ?? ''))
}
const numeric = (x) =>
  /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x) &&
  Number.isFinite(Number(x)) &&
  Math.abs(Number(x)) < 1e100 &&
  (Number(x) === 0 || Math.abs(Number(x)) >= 1e-100)
export function read(matrix) {
  if (
    !Array.isArray(matrix) ||
    !Array.isArray(matrix[0]) ||
    matrix.length > 1001 ||
    matrix[0].length < 2 ||
    matrix[0].length > 12 ||
    !matrix.every(
      (r) =>
        Array.isArray(r) &&
        r.length === matrix[0].length &&
        r.every((c) => typeof c === 'string' && c.length < 201),
    )
  )
    throw Error('表格尺寸或字段不合要求。每项最多 200 字。')
  const names = matrix[0].map((n) => n.trim())
  if (names.some((n) => !n || n.length > 40 || /[\u0000-\u001f]/.test(n)))
    throw Error('每组需要一个 1–40 字的单行组名。')
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length)
    throw Error('组名重复。请用不同名称区分各组。')
  let last = matrix.length - 1
  while (last > 0 && matrix[last].every((c) => !c.trim())) last--
  return names.map((name, i) => ({
    name,
    values: matrix.slice(1, last + 1).map((r, j) => {
      const x = r[i].trim().replace(/^−/, '-')
      if (!x) return null
      if (!numeric(x) || (Number(x) === 0 && /[1-9]/.test(x.split(/[eE]/)[0])))
        throw Error(name + ' 第 ' + (j + 1) + ' 个数值无法识别。缺失请留空，不要填 0。')
      return Number(x)
    }),
  }))
}
export const same = (p, q) => (p[0] === q[0] && p[1] === q[1]) || (p[0] === q[1] && p[1] === q[0])
export const has = (list, p) => list.some((q) => same(p, q))
export const allPairs = (n) =>
  Array.from({ length: n }, (_, i) => Array.from({ length: n - i - 1 }, (_, j) => [i, j + i + 1])).flat()
export const toggle = (list, p) => (has(list, p) ? list.filter((q) => !same(p, q)) : [...list, p])
export function initial(matrix = table(demoText), demo = true) {
  const n = matrix[0].length
  return {
    matrix,
    demo,
    design: demo ? 'independent' : 'unknown',
    method: demo ? 'anova' : 'descriptive',
    pairs: demo
      ? [
          [0, 1],
          [1, 2],
          [1, 3],
          [2, 3],
        ]
      : [],
    correction: demo ? 'bonferroni' : n === 2 ? 'none' : 'holm',
    alpha: 0.05,
    chart: 'dot',
    error: 'sd',
    title: demo ? '不同处理组的响应水平' : '组间比较',
    yTitle: demo ? '相对响应值 (a.u.)' : '观测值',
    yMax: null,
    colors: palette.slice(0, n),
    annotations: 'p',
    shown: null,
  }
}
export function checkPatch(base, input) {
  const patch = {}
  const n = base.matrix[0].length
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('无法读取建议。')
  const mapping = {
    design: designs,
    method: methods,
    correction: corrections,
    chart: charts,
    error: errors,
    annotations,
  }
  for (const [k, x] of Object.entries(input)) {
    let valid = false
    if (Object.hasOwn(mapping, k)) valid = typeof x === 'string' && Object.hasOwn(mapping[k], x)
    if (k === 'alpha') valid = typeof x === 'number' && x >= 0.0001 && x <= 0.2
    if (k === 'title' || k === 'yTitle')
      valid = typeof x === 'string' && x.length <= 80 && !/[\x00-\x1f]/.test(x)
    if (k === 'yMax') valid = x === null || (Number.isFinite(x) && Math.abs(x) < 1e100)
    if (k === 'colors')
      valid =
        Array.isArray(x) &&
        x.length === n &&
        x.every((c) => typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c))
    if (k === 'pairs' || k === 'shown')
      valid =
        (k === 'shown' && x === null) ||
        (Array.isArray(x) &&
          x.length <= 66 &&
          x.every(
            (p, i) =>
              Array.isArray(p) &&
              p.length === 2 &&
              p[0] !== p[1] &&
              p.every((v) => Number.isInteger(v) && v >= 0 && v < n) &&
              !has(x.slice(0, i), p),
          ))
    if (!valid) throw Error('不支持的设置或参数有误（' + k + '）。')
    patch[k] = x
  }
  if ('pairs' in patch && !('shown' in patch)) patch.shown = null
  const next = { ...base, ...patch }
  if (next.shown && !next.shown.every((p) => has(next.pairs, p))) throw Error('只能显示已纳入检验的比较对。')
  return patch
}
export const fmt = (n, d = 4) =>
  !Number.isFinite(n)
    ? '—'
    : n === 0
      ? '0'
      : Math.abs(n) < 1e-3 || Math.abs(n) >= 1e5
        ? n.toExponential(2)
        : String(Number(n.toPrecision(d)))
export const ptext = (p) => (p === 0 ? 'P < 1e-300' : 'P = ' + fmt(p, 3))
export const star = (p) =>
  p <= 0.0001 ? '****' : p <= 0.001 ? '***' : p <= 0.01 ? '**' : p <= 0.05 ? '*' : 'ns'
export function validateDesign(s) {
  if (
    s.chart === 'paired' &&
    (s.design !== 'paired' || s.groups.length !== 2 || s.groups.some((g) => g.values.includes(null)))
  )
    throw Error('配对图需要两列已确认配对且逐行完整的数据。')
  if (
    s.correction === 'dunnett' &&
    (s.method !== 'anova' ||
      s.design !== 'independent' ||
      s.groups.length !== 4 ||
      s.alpha !== 0.05 ||
      JSON.stringify(s.pairs) !== JSON.stringify(dunnettPairs))
  )
    throw Error('Dunnett 预设只支持 4 组独立样本、第一组作对照、α = 0.05。请切换校正或恢复预设。')
  if (s.method === 'descriptive') return
  if (s.design === 'unknown') throw Error('请先确认样本关系。每行对齐并不代表配对。')
  if ((s.design === 'paired') !== (s.method === 'paired'))
    throw Error('当前检验与配对设置不符。多组重复测量请在 Prism 中另选模型。')
  if (s.groups.length > 2 !== (s.method === 'anova')) throw Error('请为当前组数选择匹配的检验。')
}
export function restore(text) {
  const { format, data } = JSON.parse(text)
  if (format !== 'prismlens/1' || typeof data?.demo !== 'boolean') throw Error('请选择由本插件保存的 JSON。')
  const { matrix, demo, ...patch } = data
  read(matrix)
  if (demo && matrix[0].length !== 4) throw Error('模拟方案需要四列。')
  const b = initial(matrix, demo)
  return { ...b, ...checkPatch(b, patch) }
}
export function summaryCSV(spec, report) {
  const val = (x) =>
    typeof x === 'number'
      ? String(x)
      : '"' +
        String(x ?? '')
          .replace(/^[=+\-@\t\r]/, "'$&")
          .replaceAll('"', '""') +
        '"'
  const rows = [
    ['PrismLens 插件计算', methods[spec.method], 'α', spec.alpha, '校正', corrections[spec.correction]],
    ['组名', 'n', '均值', 'SD', 'SEM', '中位数', 'Q1', 'Q3', '最小值', '最大值'],
    ...report.summary.map((v, i) => [
      spec.groups[i].name,
      v.n,
      v.mean,
      v.sd,
      v.sem,
      v.median,
      v.q1,
      v.q3,
      v.min,
      v.max,
    ]),
  ]
  if (spec.correction === 'dunnett')
    rows.push(['Dunnett 组间比较须查看 Prism 输出 comparisons.csv，当前仅预览总体检验。'])
  const o = report.overall
  if (o) rows.push([], ['统计量', '数值', 'df1', 'df2', 'P'], [o.stat, o.value, o.df1, o.df2, o.p])
  rows.push(
    [],
    ['组 A', '组 B', '均值差 A−B', '原始 P', '校正后 P', '显著'],
    ...report.comparisons.map((c) => [
      spec.groups[c.a].name,
      spec.groups[c.b].name,
      c.diff,
      c.p,
      c.adjusted,
      c.significant ? '是' : '否',
    ]),
    ...report.warnings.map((t) => [t]),
  )
  return '\uFEFF' + rows.map((r) => r.map(val).join(',')).join('\r\n')
}
