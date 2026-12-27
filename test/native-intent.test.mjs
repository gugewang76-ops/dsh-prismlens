import { mergeStyle, parseStyle, styleSummary, validateStyle } from '../src/native-style.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseNativeIntent, nativeExamples, proposeNativeLocal } from '../src/native-intent.mjs'
import {
  nativeChoices,
  validateNativeGroups,
  validateNativePlan,
  fillNativePlan,
} from '../src/native-plan.js'

const groups = ['Control', 'Model', 'Low', 'High']
const pairs = [
  [0, 1],
  [1, 2],
  [1, 3],
  [2, 3],
]
const base = {
  method: 'anova',
  correction: 'bonferroni',
  pairs,
  chart: 'dot',
  scheme: 'Ocean',
  yMin: 0,
  yMax: 40,
  yStep: 5,
  yTitle: '响应值',
  annotations: 'stars',
  shown: null,
}
function parses(text, changes, previous = base, names = groups) {
  const snapshot = structuredClone(previous)
  assert.deepEqual(
    parseNativeIntent(text, names, previous),
    {
      plan: { ...snapshot, ...changes },
      changes,
      warnings: [],
    },
    text,
  )
  assert.deepEqual(previous, snapshot)
}
function rejects(text, previous = base, names = groups) {
  const snapshot = structuredClone(previous)
  const result = parseNativeIntent(text, names, previous)
  assert.deepEqual(result.plan, snapshot, text)
  assert.deepEqual(result.changes, {}, text)
  assert.ok(result.warnings.length && result.warnings[0], text)
  assert.deepEqual(previous, snapshot)
}

test('parse a complete four-group plan with no invented defaults', () => {
  parses(
    '独立样本，普通单因素 ANOVA，比较 Control vs Model、Model vs Low、Model vs High、Low vs High，双侧 Bonferroni 校正，散点图，Ocean 配色，纵轴 0 到 40，间隔 5，纵轴标题改为响应值，显示所有比较，星号标注',
    base,
    {},
  )
  parses('只换成箱线图', { chart: 'box' }, {})
  parses(
    '双侧 Bonferroni 校正，α=0.05，普通单因素方差分析',
    { correction: 'bonferroni', method: 'anova' },
    {},
  )
})
test('test pairs use source group order and direction, including names with punctuation', () => {
  parses('指定四对比较：Control vs Model、Model vs Low、Model vs High、Low vs High。', { pairs }, {})
  parses(
    '比较 MODEL 和 control，high vs. low',
    {
      pairs: [
        [1, 0],
        [3, 2],
      ],
    },
    {},
  )
  parses('比较对照组与模型组、模型组与低剂量组、模型组与高剂量组、低剂量组与高剂量组', { pairs }, {})
  parses(
    '比较 A+B vs. A、A (治) vs B(低)',
    {
      pairs: [
        [1, 0],
        [2, 3],
      ],
    },
    {},
    ['A', 'A+B', 'A (治)', 'B(低)'],
  )
  parses(
    'Control、Low、High 分别与 Model 比较',
    {
      pairs: [
        [0, 1],
        [2, 1],
        [3, 1],
      ],
    },
    {},
  )
  parses(
    'Model 分别与 Control、Low、High 比较',
    {
      pairs: [
        [1, 0],
        [1, 2],
        [1, 3],
      ],
    },
    {},
  )
  parses(
    '各组与 Control 比较',
    {
      pairs: [
        [0, 1],
        [0, 2],
        [0, 3],
      ],
    },
    {},
  )
  parses(
    '所有组两两比较',
    {
      pairs: [
        [0, 1],
        [0, 2],
        [0, 3],
        [1, 2],
        [1, 3],
        [2, 3],
      ],
    },
    {},
  )
})
test('follow-up display edits preserve the family and the statistical settings', () => {
  parses('只标注 Low 和 High 的显著性，精确 P 值', {
    shown: [[2, 3]],
    annotations: 'p',
  })
  parses('仅显示 Model vs Low 和 Low vs High', {
    shown: [
      [1, 2],
      [2, 3],
    ],
  })
  parses('图中只保留模型组和低剂量组的比较，星号标注', { shown: [[1, 2]] })
  parses('显示所有比较，标注精确 P 值', { shown: null, annotations: 'p' }, { ...base, shown: [[1, 3]] })
  parses('隐藏所有显著性标注', { annotations: 'none' })
  parses('只保留图上 Low 和 High 的星号', { shown: [[2, 3]] })
  parses('显著性采用精确 P 值，检验与比较不变', { annotations: 'p' })
})
test('recognize graph type, schemes and numeric axis settings', () => {
  parses('从散点图改成柱状图，配色切换为 Flames', {
    chart: 'bar',
    scheme: 'Flames',
  })
  parses('把柱图改成箱线图，Colorblind Safe 配色，Y轴设0至30，间隔 10', {
    chart: 'box',
    scheme: 'Colorblind Safe',
    yMax: 30,
    yStep: 10,
  })
  parses('散点图改成箱线图，Ocean配色换成Flames，Y轴上限调到50，图中只显示Model与High的比较，精确p值', {
    chart: 'box',
    scheme: 'Flames',
    yMax: 50,
    annotations: 'p',
    shown: [[1, 3]],
  })
  parses('使用黑白配色，纵轴范围 -10～25，主刻度间隔 2.5', {
    scheme: 'Black and White',
    yMin: -10,
    yMax: 25,
    yStep: 2.5,
  })
  parses('Y 轴最小值设为 -12.5，最大值设成 25，间隔 2.5', {
    yMin: -12.5,
    yMax: 25,
    yStep: 2.5,
  })
  parses('Y轴0–100，步长10', { yMax: 100, yStep: 10 })
  parses('图形改为柱图，其余不变', { chart: 'bar' })
  parses('换成箱线图，不要动原来的显著性标注', { chart: 'box' })
})
test('quoted titles do not trigger unrelated settings', () => {
  parses('请不要修改原来的分析，只想把纵轴标题从“响应值”改成“净读数”', {
    yTitle: '净读数',
  })
  parses('纵轴标题改为“N = 3，TNF-α（%）”', { yTitle: 'N = 3，TNF-α（%）' })
  parses('纵轴标题设为「Low vs High, Ocean 箱线图」', {
    yTitle: 'Low vs High, Ocean 箱线图',
  })
  parses('Y轴标题：Response (a.u.)，柱状图', {
    yTitle: 'Response (a.u.)',
    chart: 'bar',
  })
})
test('do not silently add a comparison or use a different multiplicity family', () => {
  for (const command of [
    '比较 High vs High，箱线图',
    '比较 Low vs High、High vs Low',
    '比较四对，Control vs Model、Low vs High，箱线图',
    '比较 Control vs Model、Bad vs High，散点图',
    '比较 Control vs Model、Unknown vs Nobody',
    '仅显示 Control 和 High 的 P 值',
    '只标出Low和Control的差异',
    'Model 分别与 Control、Low、Wrong 比较',
    '比较 Control、Model、Low、High',
    '仅显示 Model vs Low，显示所有比较',
  ])
    rejects(command)
  rejects('只标出 Low 与 High 的比较', { ...base, annotations: 'none' })
  rejects('改为柱图', {}, ['A', 'a', 'C'])
  rejects('改为柱图', {}, ['A', 'Ｂ', 'B'])
})
test('unsupported statistical designs and requests fail atomically', () => {
  for (const command of [
    '双因素 ANOVA，柱图',
    '非参数检验，比较 Control 与 High',
    '配对 t 检验，箱线图',
    '重复测量 ANOVA',
    '不等方差 ANOVA',
    'Welch ANOVA',
    '不校正，柱图',
    '非独立样本 ANOVA',
    '单侧 Bonferroni 检验',
    '采用 Holm-Bonferroni 校正',
    '做 Dunnett 校正',
    'α=0.01，柱图',
    '显示原始 P 值',
    '修改配色为糖果色，改成箱线图',
    '把 Wrong 改成橙色，换柱状图',
    '纵轴用对数，柱状图',
    '图上同时标星号和精确 P 值',
  ])
    rejects(command)
})
test('do not accept malformed values, unsafe titles or conflicting requests', () => {
  for (const command of [
    '',
    '试试看',
    '柱图或箱线图',
    'Ocean 和 Flames 配色',
    '纵轴 30 到 10',
    '纵轴上限 15，最大值 25',
    '纵轴上限 -20',
    '间隔 0',
    '间隔 -1',
    '纵轴范围 0 到 100，间隔 0.0001',
    '纵轴上限 1e9999',
    '纵轴上限 50a，柱图',
    '纵轴标题设为“注\\入”',
    '纵轴标题设为“标题\nClose”',
    '标题设为"test"',
    '不支持的组名\0',
  ])
    rejects(command)
})

const sample = (n = 4) =>
  Array.from({ length: n }, (_, i) => ({ name: groups[i] || 'G' + i, values: [i + 1, i + 2, i + 4] }))
const full = (method, n, patch = {}) => fillNativePlan({ method, ...patch }, n)
test('replay three suggested instructions and protect the original family', () => {
  let previous
  for (const [i, text] of Object.values(nativeExamples).entries()) {
    const res = proposeNativeLocal(text, sample(), previous)
    assert.deepEqual(res.questions, [])
    assert.deepEqual(res.plan.pairs, pairs)
    assert.equal(res.plan.chart, ['dot', 'bar', 'box'][i])
    assert.equal(res.plan.scheme, ['Prism Light', 'Colorblind Safe', 'Viridis'][i])
    assert.deepEqual(res.plan.shown, i === 1 ? [[2, 3]] : null)
    previous = res.plan
  }
  const y = proposeNativeLocal('图题改为“差异”，纵轴恢复自动', sample(), previous).plan
  assert.deepEqual(y, { ...previous, title: '差异', yMin: null, yMax: null, yStep: null })
  assert.equal(proposeNativeLocal('改用 Tukey，其他不变', sample(), previous).plan, null)
  assert.equal(proposeNativeLocal('比较 Control vs Model', sample(), previous).plan, null)
})
test('all methods obey the design, dimensions, group count and required options', () => {
  for (const n of [2, 3, 12]) {
    for (const method of nativeChoices(n)) {
      const p = full(method, n)
      assert.deepEqual(validateNativePlan(p, sample(n)), p)
      assert.equal(p.pairs.length, n === 2 && method !== 'descriptive' ? 1 : 0)
      if (method !== 'descriptive') assert.throws(() => validateNativePlan(p, sample(n === 2 ? 3 : 2)))
    }
  }
  for (const method of ['anova', 'rmAnova'])
    for (const correction of ['tukey', 'dunnett', 'bonferroni', 'sidak', 'holmSidak']) {
      const p = full(method, 4, {
        correction,
        ...(['dunnett', 'tukey'].includes(correction) ? {} : { pairs }),
      })
      assert.deepEqual(validateNativePlan(p, sample()), p)
      assert.equal(p.pairs.length, correction === 'tukey' ? 6 : correction === 'dunnett' ? 3 : 4)
    }
  for (const method of ['kruskal', 'friedman']) {
    const p = full(method, 4, { correction: 'dunn', pairs })
    assert.deepEqual(validateNativePlan(p, sample()), p)
    assert.throws(() => validateNativePlan({ ...p, correction: 'bonferroni' }, sample()))
  }
})
test('strict group validation, unpaired missing values and positive log measurements', () => {
  const a = sample(2)
  a[0].values = [-1, null, 7, 9]
  assert.deepEqual(validateNativeGroups(a), a)
  for (const m of ['welch', 'student', 'ks', 'mannWhitney', 'descriptive'])
    assert.doesNotThrow(() => validateNativePlan(full(m, 2), a))
  for (const m of ['paired', 'wilcoxon', 'logPaired', 'logStudent', 'logWelch'])
    assert.throws(() => validateNativePlan(full(m, 2), a))
  for (const invalid of [
    undefined,
    [],
    sample(1),
    sample(13),
    [...a, { name: 'HIGH', values: [NaN] }],
    [...a, { name: '名字', values: [null] }],
    [...a, { name: 'control', values: [2] }],
    [...a, { name: '=cmd', values: [1] }],
    [...a, { name: 'a\nb', values: [1] }],
    [...a, { name: 'a', values: ['2'] }],
    [...a, { name: 'a', values: new Array(5) }],
  ])
    assert.throws(() => validateNativeGroups(invalid))
  const uneven = sample(3)
  uneven[1].values[1] = null
  for (const m of ['rmAnova', 'friedman']) assert.throws(() => validateNativePlan(full(m, 3), uneven))
  assert.doesNotThrow(() => validateNativePlan(full('anova', 3), uneven))
})
test('selection, maximum display count, titles, unknown fields and revision checks', () => {
  const p = full('anova', 4, { correction: 'bonferroni', pairs })
  const good = { ...p, chart: 'box', shown: [[0, 1]], title: '响应（%）', yMin: -1, yMax: 45, yStep: 5 }
  assert.deepEqual(validateNativePlan(good, sample(), p), good)
  for (const patch of [
    { method: 'rmAnova' },
    { correction: 'sidak' },
    { pairs: [[0, 1]] },
    { shown: [[0, 3]] },
    { shown: [] },
    { pairs: [[1, 0]] },
    { pairs: [[1, 1]] },
    { chart: 'pie' },
    { scheme: 'unknown' },
    { yMax: 20 },
    { yMin: 0, yMax: 40, yStep: -1 },
    { title: 'bad\nClose' },
    { yTitle: 'bad\\title' },
    { title: '"unsafe"' },
    { title: 'x'.repeat(61) },
    { script: 'new' },
  ])
    assert.throws(() => validateNativePlan({ ...p, ...patch }, sample(), p))
  const t = full('anova', 12, { correction: 'tukey' })
  assert.equal(t.pairs.length, 66)
  assert.equal(t.annotations, 'none')
  assert.throws(() => validateNativePlan({ ...t, annotations: 'stars' }, sample(12)))
  assert.doesNotThrow(() =>
    validateNativePlan({ ...t, annotations: 'stars', shown: t.pairs.slice(0, 20) }, sample(12)),
  )
  assert.throws(() => validateNativePlan({ ...t, correction: 'sidak' }, sample(12)))
})
test('Chinese requests select the intended native methods, without using equal lengths to assume pairing', () => {
  for (const [method, text] of Object.entries({
    student: '两组独立，等方差 t 检验',
    welch: '独立样本 Welch t 检验',
    paired: '按行配对 t 检验',
    wilcoxon: 'Wilcoxon 配对检验',
    mannWhitney: '两组独立，Mann-Whitney 检验',
    ks: 'KS 两样本检验',
    logWelch: '独立，对数正态，Welch t 检验',
    logStudent: '独立，对数正态，等几何标准差',
    logPaired: '对数正态配对 t 检验',
    descriptive: '仅描述统计',
  }))
    assert.equal(proposeNativeLocal(text, sample(2)).plan?.method, method, text)
  for (const [text, method, c] of [
    ['首列为对照，Dunnett 校正', 'anova', 'dunnett'],
    ['独立样本，全部两两比较', 'anova', 'tukey'],
    ['独立，Welch ANOVA', 'welchAnova', 'none'],
    ['四组独立，按 Holm-Sidak 比较 Control vs Model', 'anova', 'holmSidak'],
    ['配对非参数检验，Dunn，比较 Control 和 Model', 'friedman', 'dunn'],
    ['各组独立，Kruskal-Wallis', 'kruskal', 'none'],
    ['按行重复测量，Tukey 校正', 'rmAnova', 'tukey'],
    ['按行重复测量，Bonferroni，比较 Control 和 Low', 'rmAnova', 'bonferroni'],
    ['配对，Friedman', 'friedman', 'none'],
  ]) {
    const r = proposeNativeLocal(text, sample())
    assert.equal(r.plan?.method, method, text)
    assert.equal(r.plan?.correction, c, text)
  }
  for (const text of ['比较 Control vs Model', '画箱线图', '按行配对且独立样本', '比较几组疗效'])
    assert.ok(proposeNativeLocal(text, sample()).questions.length, text)
})
test('first-column comparisons and partial local axis settings have explicit review values', () => {
  const r = proposeNativeLocal(
    '独立样本，Dunnett，第一组是对照组，只显示 Control vs High 的精确 P 值',
    sample(),
  )
  assert.deepEqual(r.plan.pairs, [
    [0, 1],
    [0, 2],
    [0, 3],
  ])
  assert.deepEqual(r.plan.shown, [[0, 3]])
  assert.equal(r.plan.annotations, 'p')
  const revision = proposeNativeLocal('纵轴上限为 50，图题改为“实验读数”', sample(), r.plan)
  assert.deepEqual(revision.plan, { ...r.plan, yMin: 0, yMax: 50, yStep: 10, title: '实验读数' })
  assert.ok(revision.warnings.length)
})

test('style instructions bind exact columns and preserve the statistical plan and unmentioned series', () => {
  parses('把 High 改成橙色，换柱状图', { chart: 'bar', colors: [null, null, null, '#F28E2B'] })
  const change = {
    colors: [null, null, '#2878B5', '#D43F3A'],
    font: 'Arial',
    fontSize: 12,
    widthCm: 14,
    labelAngle: 45,
  }
  parses(
    '把低剂量组改为蓝色，高剂量组改成 #D43F3A，图宽 14 cm，横轴标签倾斜 45 度，字体改为 Arial，字号 12',
    change,
  )
  parses('X 轴长度 19.5 厘米，横轴标签倾斜 33 度，字号 24', { widthCm: 19.5, labelAngle: 33, fontSize: 24 })
  parses('图宽5厘米，标签角度1度，字号6', { widthCm: 5, labelAngle: 1, fontSize: 6 })
  parses(
    '第二列换成 #AB1，图宽120毫米，横轴标签水平',
    { colors: [null, '#AABB11', '#2878B5', '#D43F3A'], widthCm: 12, labelAngle: 0 },
    { ...base, ...change },
  )
  parses('保持配色不变，横轴标签竖直，字号 11 磅', { labelAngle: 90, fontSize: 11 }, { ...base, ...change })
  parses('图题为“图宽20厘米，第一列红色”，字体用 Arial', { title: '图宽20厘米，第一列红色', font: 'Arial' })
  const series = ['A+B', 'A', 'B高', 'B低']
  parses('A+B 组用 #123456，B低 蓝色', { colors: ['#123456', null, null, '#2878B5'] }, base, series)
  assert.deepEqual(parseStyle('各列颜色依次为蓝色、红色、橙色、紫色', groups).patch.colors, [
    '#2878B5',
    '#D43F3A',
    '#F28E2B',
    '#8055A7',
  ])
  assert.deepEqual(mergeStyle({ ...base, ...change }, { font: undefined }, base), {
    ...base,
    colors: change.colors,
    fontSize: 12,
    widthCm: 14,
    labelAngle: 45,
  })
  assert.match(styleSummary(change, groups), /Low #2878B5/)
})

test('invalid or ambiguous native series edits never fall through to a partial plan', () => {
  for (const text of [
    '图宽 90cm',
    '横轴标签倾斜 91度',
    '字号 -5',
    '字体改成不支持字体',
    '修改 Low 颜色为天外色',
    'High 用 #123XYZ',
    'Low 蓝色，Low 橙色',
    '第八列用红色',
    '各组颜色依次为红色、蓝色',
    '图宽12像素',
    '图宽 10cm，宽度 16cm',
  ]) {
    rejects(text + '，改为柱图')
  }
  for (const patch of [
    { colors: [] },
    { colors: [null, null, null, 'red'] },
    { colors: Array(4) },
    { colors: ['#000000', ' #445566', null, null] },
    { font: 'Arial\nExit' },
    { fontSize: 0 },
    { fontSize: 25 },
    { widthCm: Infinity },
    { widthCm: 20.1 },
    { widthCm: 4.9 },
    { labelAngle: '45' },
    { labelAngle: 45.5 },
    { labelAngle: -1 },
  ])
    assert.throws(() => validateStyle(patch, 4))
})

test('relative edits require a known prior value, and named colour sequences follow the stated order', () => {
  const prev = { ...base, widthCm: 12, fontSize: 12, colors: ['#636363', '#333333', null, null] }
  parses('图宽再增加20毫米，字号减小2磅', { widthCm: 14, fontSize: 10 }, prev)
  parses('High、Low 颜色分别为 #882211、蓝色', { colors: ['#636363', '#333333', '#2878B5', '#882211'] }, prev)
  parses('恢复默认配色', { colors: [null, null, null, null] }, prev)
  parses('第一列恢复默认颜色', { colors: [null, '#333333', null, null] }, prev)
  rejects('图宽增加2厘米，换成柱图')
  rejects('High、Low 依次用蓝色、红色、绿 色，换成箱线图', prev)
  rejects('字号增加2厘米，换成柱图', prev)
})
test('An explicitly stated study size must match the table', () => {
  const t = '三组独立，按 Holm-Sidak 比较 Control vs Model'
  assert.equal(proposeNativeLocal(t, sample(3)).plan?.correction, 'holmSidak')
  assert.match(proposeNativeLocal(t, sample(4)).questions.join(' '), /组数/)
})
