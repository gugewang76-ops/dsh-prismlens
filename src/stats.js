// Independent preview only. No Prism results are read or generated here.
const methods = new Set(['anova', 'student', 'welch', 'paired', 'descriptive'])
const corrections = new Set(['bonferroni', 'holm', 'none'])
const scaleError = '数值超出可计算范围，请统一换算单位后重试。'

function check(condition, message) {
  if (!condition) throw new Error(message)
}

// Lanczos (g = 7). All inputs below are >= 1/2.
function logGamma(z) {
  const coeffs = [
    676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905,
    -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7,
  ]
  let sum = 0.9999999999998099
  coeffs.forEach((v, i) => {
    sum += v / (z + i)
  })
  const u = z + 6.5
  return 0.5 * Math.log(2 * Math.PI) + (z - 0.5) * Math.log(u) - u + Math.log(sum)
}

// Modified Lentz evaluation of the continued fraction in the incomplete beta.
function fraction(a, b, x) {
  const safe = (z) => (Math.abs(z) < 1e-290 ? (z < 0 ? -1e-290 : 1e-290) : z)
  let c = 1,
    d = 1 / safe(1 - ((a + b) * x) / (a + 1))
  let h = d
  function step(k) {
    d = 1 / safe(1 + k * d)
    c = safe(1 + k / c)
    h *= d * c
    return d * c
  }
  for (let i = 1; i <= 2048; i++) {
    const t = a + 2 * i
    step((i * (b - i) * x) / ((t - 1) * t))
    const change = step((-(a + i) * (a + b + i) * x) / (t * (t + 1)))
    if (Math.abs(change - 1) < 1e-14) return h
  }
  throw new Error('概率计算未收敛，请核对输入范围并用专业软件复核。')
}

// Survival probability via I_x(df2/2,df1/2), with x and 1-x computed separately.
// This avoids taking 1-CDF for small upper tails.
export function fTail(f, df1, df2) {
  check(Number.isFinite(f) && f >= 0 && df1 > 0 && df2 > 0, scaleError)
  if (f === 0) return 1
  const a = df2 / 2,
    b = df1 / 2,
    r = (df1 * f) / df2
  const x = 1 / (1 + r),
    y = r / (1 + r)
  check(Number.isFinite(r), scaleError)
  const base = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * (x > 0.5 ? Math.log1p(-y) : Math.log(x)) +
      b * (y > 0.5 ? Math.log1p(-x) : Math.log(y)),
  )
  const p = x < (a + 1) / (a + b + 2) ? (base * fraction(a, b, x)) / a : 1 - (base * fraction(b, a, y)) / b
  check(Number.isFinite(p), scaleError)
  return Math.max(0, Math.min(1, p))
}

function moments(xs) {
  const origin = xs[0]
  const delta = xs.reduce((s, x) => s + (x - origin), 0) / xs.length
  const ss = xs.reduce((s, x) => s + (x - origin - delta) ** 2, 0)
  const mean = origin + delta
  check(Number.isFinite(ss) && Number.isFinite(mean), scaleError)
  check(ss > 0 || xs.every((x) => x === origin), scaleError)
  return { mean, ss, n: xs.length }
}

function summarize({ n, mean, ss }, xs) {
  const sorted = [...xs].sort((a, b) => a - b)
  const quantile = (p) => {
    const k = (n - 1) * p,
      i = Math.floor(k)
    return sorted[i] + (sorted[Math.ceil(k)] - sorted[i]) * (k - i)
  }
  const sd = n > 1 ? Math.sqrt(ss / (n - 1)) : null
  return {
    n,
    mean,
    sd,
    sem: sd === null ? null : sd / Math.sqrt(n),
    median: quantile(0.5),
    min: sorted[0],
    max: sorted[n - 1],
    q1: quantile(0.25),
    q3: quantile(0.75),
  }
}

function tResult(diff, variance, df) {
  check(variance > 0 && df > 0, '标准误为零，请检查组内或配对差值是否完全相同。')
  check(Number.isFinite(variance) && Number.isFinite(df), scaleError)
  const value = diff / Math.sqrt(variance)
  return { stat: 't', value, df1: df, df2: null, p: fTail(value ** 2, 1, df) }
}

function twoGroup(method, [x, y], data) {
  if (method === 'paired') {
    const { mean, n, ss } = moments(data[0].map((v, i) => v - data[1][i]))
    return tResult(mean, ss / (n - 1) / n, n - 1)
  }
  const diff = x.mean - y.mean
  if (method === 'student') {
    const df = x.n + y.n - 2
    return tResult(diff, ((x.ss + y.ss) / df) * (1 / x.n + 1 / y.n), df)
  }
  const v = x.ss / (x.n - 1) / x.n,
    w = y.ss / (y.n - 1) / y.n
  const ratio = v / (v + w)
  const df = 1 / (ratio ** 2 / (x.n - 1) + (1 - ratio) ** 2 / (y.n - 1))
  return tResult(diff, v + w, df)
}

function oneWay(stats) {
  const n = stats.reduce((sum, x) => sum + x.n, 0)
  const df1 = stats.length - 1,
    df2 = n - stats.length
  const mse = stats.reduce((sum, x) => sum + x.ss, 0) / df2
  check(mse > 0, '各组组内方差均为零，无法进行普通单因素方差分析。')
  check(Number.isFinite(mse), scaleError)
  const offset = stats[0].mean
  const grand = stats.reduce((s, x) => s + x.n * (x.mean - offset), 0) / n
  const between = stats.reduce((s, x) => s + x.n * (x.mean - offset - grand) ** 2, 0)
  const value = between / df1 / mse
  return { mse, overall: { stat: 'F', value, df1, df2, p: fTail(value, df1, df2) } }
}

function adjust(results, correction, alpha) {
  let previous = 0
  ;[...results]
    .sort((a, b) => a.p - b.p)
    .forEach((row, rank) => {
      const factor = correction === 'none' ? 1 : results.length - (correction === 'holm' ? rank : 0)
      row.adjusted = previous = Math.min(1, Math.max(previous, row.p * factor))
      row.significant = row.adjusted <= alpha
    })
}

export function analyze(options = {}) {
  const { groups, method, correction = 'bonferroni', alpha = 0.05 } = options ?? {}
  check(Array.isArray(groups) && groups.length > 0, '请至少录入一组数据。')
  check(methods.has(method), '请选择有效的统计方法。')
  check(corrections.has(correction), '请选择有效的多重比较校正方法。')
  check(Number.isFinite(alpha) && alpha > 0 && alpha < 1, '显著性水平须大于 0 且小于 1。')
  const descriptive = method === 'descriptive'
  const anova = method === 'anova'
  if (anova) check(groups.length >= 3, '普通单因素方差分析预览需要至少三组独立数据。')
  if (!anova && !descriptive) check(groups.length === 2, 't 检验需要且仅需两组数据。')

  const names = new Set(),
    warnings = []
  let missing = 0
  const data = Array.from(groups, (group) => {
    check(typeof group?.name === 'string' && group.name.trim(), '请填写每列的组名。')
    const name = group.name.trim()
    check(!names.has(name), '存在重复组名，请先区分不同组。')
    names.add(name)
    check(Array.isArray(group.values), '请按列输入数值。')
    const xs = []
    for (const x of group.values) {
      if (x === null) {
        missing++
        continue
      }
      check(Number.isFinite(x), name + ' 含有非数值或无穷值。')
      xs.push(x)
    }
    check(
      xs.length >= (descriptive ? 1 : 2),
      name + (descriptive ? ' 没有有效数值。' : ' 至少需要 2 个有效数值。'),
    )
    return xs
  })
  if (method === 'paired') {
    check(
      missing === 0 && data[0].length === data[1].length,
      '配对样本须逐行对应，不能有空值或行数不一致。请核对配对关系。',
    )
  } else if (missing) {
    warnings.push('按列忽略了 ' + missing + ' 个空单元格，请核对各组有效样本量。')
  }
  const stats = data.map(moments)
  const summary = stats.map((s, i) => summarize(s, data[i]))
  if (descriptive) {
    if (stats.some((x) => x.n === 1)) warnings.push('单个观测值无法估计样本标准差和标准误。')
    return { summary, overall: null, comparisons: [], warnings }
  }
  if (stats.some((x) => !x.ss)) warnings.push('有组内方差为零的列，请检查重复值和测量精度。')
  const pairs = options.pairs === undefined ? (anova ? [] : [[0, 1]]) : options.pairs
  check(Array.isArray(pairs), '请按组选择比较对。')
  const { mse, overall } = anova ? oneWay(stats) : { overall: twoGroup(method, stats, data) }
  const seen = new Set()
  const comparisons = Array.from(pairs, (pair) => {
    check(
      Array.isArray(pair) &&
        pair.length === 2 &&
        Array.from(pair).every((i) => Number.isInteger(i) && i >= 0 && i < stats.length),
      '比较对中含有无效组，请重新选择。',
    )
    const [a, b] = pair
    check(a !== b, '不能将同一组与自身比较。')
    const key = [Math.min(a, b), Math.max(a, b)].join(',')
    check(!seen.has(key), '同一比较对只能选择一次，调换顺序也算重复。')
    seen.add(key)
    const diff = stats[a].mean - stats[b].mean
    const p = anova ? tResult(diff, mse * (1 / stats[a].n + 1 / stats[b].n), overall.df2).p : overall.p
    return { a, b, diff, p }
  })
  adjust(comparisons, correction, alpha)
  if (comparisons.length > 1 && correction === 'none')
    warnings.push('多对比较未校正，整组检验的假阳性风险可能增加。')
  if (overall.p === 0 || comparisons.some((c) => c.p === 0))
    warnings.push('部分 P 值小于数值表示范围，显示为 0 时不能解读为概率等于零。')
  return { summary, overall, comparisons, warnings }
}
