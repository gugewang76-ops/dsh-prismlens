import test from 'node:test'
import assert from 'node:assert/strict'
import {
  validateFactorMeta,
  validateFactorPlan,
  fillFactorPlan,
  factorChoices,
  factorStats,
  proposeFactorLocal,
  defaultFactorDesign,
} from '../src/factor-plan.js'

const meta = {
  rowTitle: '时间',
  colTitle: '处理',
  yTitle: '响应',
  rows: ['基线', '随访一', '随访二'],
  cols: ['对照', '低剂量', '高剂量'],
  counts: [
    [3, 3, 3],
    [3, 3, 3],
    [3, 3, 3],
  ],
}
const ordinary = validateFactorMeta(meta)
const complete = validateFactorMeta({ ...meta, subjectCounts: [3, 3, 3] })
const missing = validateFactorMeta({
  ...meta,
  subjectCounts: [3, 3, 3],
  counts: [
    [3, 2, 3],
    [3, 3, 3],
    [3, 3, 3],
  ],
})
const review = (text, f = ordinary, p = null) => {
  const { plan, questions } = proposeFactorLocal(text, f, p)
  assert.ok(plan, text + ' / ' + questions.join(' '))
  return plan
}
const refuse = (text, f = ordinary, p = null) => {
  const { plan, questions } = proposeFactorLocal(text, f, p)
  assert.equal(plan, null, text)
  assert.ok(questions.length, text)
}
const start = '各组合独立，双因素分析，每行内比较各列，'
const rm =
  '同一对象按行重复测量，双因素 ANOVA，在每列内比较各行，只比较基线与随访一、基线与随访二，Šídák 校正，画折线图，标注星号，只标基线与随访二。'

test('three designs distinguished and old plans imply ordinary only', () => {
  for (const [data, expected] of [
    [ordinary, 'ordinary'],
    [complete, 'rmRows'],
    [missing, 'mixedRows'],
  ]) {
    assert.equal(defaultFactorDesign(data), expected)
    const plan = fillFactorPlan({}, data)
    assert.equal(plan.design, expected)
    assert.deepEqual(validateFactorPlan(plan, data), plan)
    const { design, ...legacy } = plan
    if (data === ordinary) {
      assert.deepEqual(validateFactorPlan(legacy, data), plan)
      assert.deepEqual(validateFactorPlan(plan, data, legacy), plan)
    } else assert.throws(() => validateFactorPlan(legacy, data))
  }
  for (const [data, design] of [
    [ordinary, 'rmRows'],
    [ordinary, 'mixedRows'],
    [missing, 'rmRows'],
    [missing, 'ordinary'],
    [complete, 'ordinary'],
    [complete, 'unspecified'],
  ])
    assert.throws(() => validateFactorPlan(fillFactorPlan({ design }, data), data))
  assert.equal(
    validateFactorPlan(fillFactorPlan({ design: 'mixedRows' }, complete), complete).design,
    'mixedRows',
  )
})

test('matched design requires confirmation, missing cells cannot use RM ANOVA', () => {
  for (const text of [
    '普通双因素 ANOVA',
    '各组合独立，双因素分析',
    '按列重复测量，双因素分析',
    '双因素 ANOVA',
    '同一对象，技术重复，双因素 ANOVA',
  ])
    refuse(text, complete)
  for (const text of ['按行重复测量，双因素分析', '同一批个体，混合效应模型', '各组合独立，配对，双因素分析'])
    refuse(text)
  refuse('同一对象按行重复测量 ANOVA，每行内比较各列', missing)
  const proposal = proposeFactorLocal(
    '按行重复测量，使用混合效应模型，在每行内比较各列，Šídák 校正，画折线图，标注星号。',
    missing,
  )
  const { plan } = proposal
  assert.equal(plan.design, 'mixedRows')
  assert.equal(plan.chart, 'line')
  assert.equal(plan.annotations, 'stars')
  assert.equal(plan.simple, 'columns')
  assert.ok(proposal.warnings.some((s) => s.includes('缺测')))
})

test('independent targeted comparisons are distinct from a display-only subset', () => {
  const p = review(start + '只比较高剂量与对照，Bonferroni 校正，画折线图，显示精确 P 值')
  assert.deepEqual(p.pairs, [[0, 2]])
  assert.equal(p.correction, 'bonferroni')
  assert.equal(p.annotations, 'p')
  assert.equal(p.shown, null)
  const all = review(start + 'Tukey 校正，只标对照与高剂量，星号')
  assert.deepEqual(all.pairs, [])
  assert.equal(all.annotations, 'stars')
  assert.deepEqual(all.shown, [[0, 2]])
  assert.deepEqual(review('只标低剂量 vs 高剂量', ordinary, all), { ...all, shown: [[1, 2]] })
  assert.deepEqual(review('显示全部标注', ordinary, all), { ...all, shown: null })
  assert.deepEqual(review('隐藏显著性标注', ordinary, all), { ...all, shown: null, annotations: 'none' })
  refuse('只标对照与低剂量', ordinary, p)
  refuse('只比较对照与低剂量，图题改为“响应”', ordinary, p)
  refuse(start + '只比较未知组与高剂量')
  refuse(start + '只比较高剂量与对照，Tukey')
  refuse(start + '只标低剂量与未知组')
  refuse(start + '只在基线比较低剂量与对照')
})

test('matched comparisons target a full control star or all levels, display can be narrower', () => {
  const p = review(rm, complete)
  assert.deepEqual(review(rm.replace('只比较基线与随访一、基线与随访二', '以基线为对照'), complete), p)
  refuse(rm.replace('只比较基线与随访一、基线与随访二', '以未知为对照'), complete)
  assert.equal(p.design, 'rmRows')
  assert.deepEqual(p.pairs, [
    [0, 1],
    [0, 2],
  ])
  assert.deepEqual(p.shown, [[0, 2]])
  assert.equal(p.correction, 'sidak')
  assert.equal(p.chart, 'line')
  const edited = review(
    '改成分组柱图，图例字体 Arial，图例字号 12，标注字体 Arial，标注字号 11，显示精确 P 值。',
    complete,
    p,
  )
  assert.deepEqual(edited, {
    ...p,
    chart: 'groupedBar',
    legendFont: 'Arial',
    legendSize: 12,
    annotationFont: 'Arial',
    annotationSize: 11,
    annotations: 'p',
  })
  for (const key of factorStats) assert.deepEqual(edited[key], p[key])
  const changed = review('图例字号增加 2，标注字体改为宋体', complete, edited)
  assert.deepEqual(changed, { ...edited, legendSize: 14, annotationFont: 'SimSun' })
  for (const text of [
    '改用混合效应模型，改为柱图',
    '只标随访一与随访二',
    '图例字体 Comic Sans',
    '标注字号 27',
  ])
    refuse(text, complete, p)
  for (const f of [complete, missing]) {
    const base = fillFactorPlan(
      {
        simple: 'columns',
        correction: 'sidak',
        pairs: [
          [0, 1],
          [1, 2],
        ],
      },
      f,
    )
    assert.deepEqual(validateFactorPlan(base, f), base)
    assert.throws(() => validateFactorPlan({ ...base, pairs: [[0, 2]] }, f), /对照/)
  }
})

test('shape and membership of pairs, displayed subset and fonts are checked at execution boundary', () => {
  const p = fillFactorPlan(
    {
      simple: 'columns',
      pairs: [
        [0, 1],
        [1, 2],
      ],
      annotations: 'stars',
      shown: [[1, 2]],
    },
    ordinary,
  )
  assert.deepEqual(factorChoices('columns', ordinary, p.pairs), ['sidak', 'bonferroni', 'holmSidak'])
  assert.equal(p.correction, 'sidak')
  const invalid = [
    null,
    [1],
    [[1, 0]],
    [[0, 0]],
    [[0, 3]],
    [[0, 1, 2]],
    [[0, '1']],
    [
      [0, 1],
      [0, 1],
    ],
  ]
  for (const pairs of [
    ...invalid,
    [
      [0, 1],
      [0, 2],
      [1, 2],
    ],
  ])
    assert.throws(() => validateFactorPlan({ ...p, pairs }, ordinary))
  for (const shown of [...invalid.slice(1), [], [[0, 2]]])
    assert.throws(() => validateFactorPlan({ ...p, shown }, ordinary))
  for (const patch of [
    { annotations: 'none' },
    { chart: 'box' },
    { legendSize: '12' },
    { legendFont: 'random' },
    { annotationSize: 5 },
    { annotationFont: 'Arial\n' },
    { fontSize: 16, unknown: true },
  ])
    assert.throws(() => validateFactorPlan({ ...p, ...patch }, ordinary))
  const clone = validateFactorPlan(p, ordinary)
  clone.pairs[0][0] = 2
  clone.shown[0][0] = 0
  assert.deepEqual(p.pairs, [
    [0, 1],
    [1, 2],
  ])
  assert.deepEqual(p.shown, [[1, 2]])
})

test('explicit indicator and typography edits do not recalculate an existing analysis', () => {
  const p = review(start + '标注星号，图题改为“独立实验”，字体宋体，字号 10')
  const q = review(
    '图例字体改为微软雅黑，标注字号 16，图题改为“混合效应模型”，第一列蓝色，纵轴 0 到 24，间隔 4',
    ordinary,
    p,
  )
  assert.equal(q.design, 'ordinary')
  assert.equal(q.font, 'SimSun')
  assert.equal(q.legendFont, 'Microsoft YaHei')
  assert.equal(q.annotationSize, 16)
  assert.equal(q.fontSize, 10)
  assert.equal(q.title, '混合效应模型')
  assert.deepEqual(q.colors, ['#2878B5', null, null])
  assert.deepEqual([q.yMin, q.yMax, q.yStep], [0, 24, 4])
  for (const edit of [
    { design: 'mixedRows' },
    { simple: 'rows' },
    { correction: 'bonferroni' },
    { correction: 'sidak', pairs: [[0, 2]] },
  ])
    assert.throws(() => validateFactorPlan({ ...p, ...edit }, ordinary, p))
})
