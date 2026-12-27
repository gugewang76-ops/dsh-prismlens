import test from 'node:test'
import assert from 'node:assert/strict'
import { interpret } from '../src/intent.js'

const spec = {
  groups: ['Control', 'Model', 'Low', 'High'].map((name) => ({ name, values: [1, 2, 3] })),
  design: 'independent',
  method: 'anova',
  pairs: [
    [0, 1],
    [1, 2],
    [1, 3],
    [2, 3],
  ],
  correction: 'bonferroni',
  colors: ['#123456', '#142365', '#223456', '#272389'],
  annotations: 'p',
  shown: null,
}
const run = (s, opts = {}) => interpret(s, { ...spec, ...opts })
const patch = (s, opts) => {
  const r = run(s, opts)
  assert.deepEqual(r.questions, [], s + '  ' + r.questions.join(' '))
  return r.patch
}
test('four planned contrasts preserve direction, data and original spec', () => {
  const before = structuredClone(spec)
  const p = patch(
    '四组独立样本，比较 Control vs Model、Model vs Low、Model vs High、Low vs High，Bonferroni 校正，画散点图，显示 SD',
    { design: 'unknown', pairs: [] },
  )
  assert.deepEqual(p, {
    design: 'independent',
    method: 'anova',
    pairs: spec.pairs,
    shown: null,
    correction: 'bonferroni',
    chart: 'dot',
    error: 'sd',
  })
  assert.deepEqual(spec, before)
})
test('style edits do not retest', () => {
  assert.deepEqual(patch('只显示 Model 与 High 的比较，显著性用星号'), {
    shown: [[1, 3]],
    annotations: 'stars',
  })
  assert.deepEqual(patch('把 High 改成橙色，纵轴标题改为相对表达量，纵轴上限设为 35'), {
    yTitle: '相对表达量',
    yMax: 35,
    colors: [...spec.colors.slice(0, 3), '#ED873E'],
  })
  assert.deepEqual(patch('标题改为“High vs Low，比较实验”，画箱线图'), {
    title: 'High vs Low,比较实验',
    chart: 'box',
  })
  assert.deepEqual(patch('隐藏 Model 与 High 的比较'), {
    shown: [
      [0, 1],
      [1, 2],
      [2, 3],
    ],
  })
  assert.deepEqual(patch('纵轴上限自动，显示 P 值，去掉误差线'), {
    yMax: null,
    annotations: 'p',
    error: 'none',
  })
  assert.deepEqual(patch('改成柱状图，误差线用 SEM'), { chart: 'bar', error: 'sem' })
})
test('Chinese aliases and different schemas', () => {
  assert.deepEqual(patch('比较模型组与高剂量组').pairs, [[1, 3]])
  assert.deepEqual(patch('各组与对照组比较').pairs, [
    [0, 1],
    [0, 2],
    [0, 3],
  ])
  assert.deepEqual(patch('模型组分别与低剂量组、高剂量组比较').pairs, [
    [1, 2],
    [1, 3],
  ])
  assert.deepEqual(patch('低剂量组和高剂量组分别与模型组比较').pairs, [
    [2, 1],
    [3, 1],
  ])
  assert.deepEqual(patch('追加 Control vs Low').pairs, [...spec.pairs, [0, 2]])
  assert.deepEqual(patch('移除 Model vs Low').pairs, [
    [0, 1],
    [1, 3],
    [2, 3],
  ])
  assert.equal(patch('所有组两两比较，Holm 校正，α=5%').pairs.length, 6)
  assert.equal(patch('所有组两两比较，Holm 校正，α=5%').alpha, 0.05)
  const cn = { groups: ['对照组', '模型组', '低剂量组', '高剂量组'].map((name) => ({ name })) }
  assert.deepEqual(patch('比较模型与高剂量组，低剂量组与模型组', cn).pairs, [
    [1, 3],
    [2, 1],
  ])
  const bracket = { groups: ['D(0)', 'D+1', 'D+2', 'D+10'].map((name) => ({ name })) }
  assert.deepEqual(patch('比较 D(0) vs D+10', bracket).pairs, [[0, 3]])
})
test('test choice depends on independent units', () => {
  const two = { groups: spec.groups.slice(0, 2), design: 'unknown', method: 'descriptive', pairs: [] }
  assert.equal(patch('两组独立，比较差异', two).method, 'welch')
  assert.equal(patch('两组不配对，方差相等', two).method, 'student')
  assert.equal(patch('两组配对，画配对连线图', two).method, 'paired')
  assert.equal(patch('只做描述统计').method, 'descriptive')
  assert.ok(run('两组差异怎么分析', two).questions.length)
})
test('ambiguity and unsupported designs prompt a question', () => {
  for (const s of [
    '各组技术重复3个',
    '每组3个复孔',
    '重复测量',
    '四组配对',
    '两因素方差分析',
    '非参数检验',
    'Dunnett 校正',
    '只比较 Low、High、Model',
    '只显示对照组与高剂量组',
    '只比较 Low 与未命名组',
    '比较 A vs B',
    '不要比较 Low vs High',
    '纵轴上限 -5',
    'α=1',
  ]) {
    const r = run(s)
    assert.ok(r.questions.length, s + '  ' + JSON.stringify(r))
    assert.equal(r.patch.pairs, undefined, s)
  }
})

test('no silent replacement of planned contrasts for partial or ambiguous input', () => {
  for (const s of [
    '比较 Model vs Low、Ghost vs Another',
    '只保留 Model 和 High',
    '只显示有显著差异的比较',
    '不是独立样本',
    '各组做 t 检验',
    '画小提琴图',
  ]) {
    const r = run(s)
    assert.ok(r.questions.length, s + ' ' + JSON.stringify(r))
    assert.equal(r.patch.pairs, undefined, s)
  }
  assert.deepEqual(patch('只做总体检验').pairs, [])
  assert.deepEqual(patch('校正改为 Holm-Bonferroni'), { correction: 'holm' })
  assert.deepEqual(patch('只比较 Model vs High，去掉误差线').pairs, [[1, 3]])
  assert.deepEqual(
    patch('配对连线图', { groups: spec.groups.slice(0, 2), design: 'paired', pairs: [[0, 1]] }),
    { chart: 'paired' },
  )
  assert.ok(
    run('两组配对', {
      groups: [
        { name: 'A', values: [1, 2] },
        { name: 'B', values: [null, 3] },
      ],
    }).questions.length,
  )
})

test('conversational follow-up modifies visible p values and chart labels only', () => {
  assert.deepEqual(patch('只保留 Model vs High 的 P 值', { annotations: 'stars' }), {
    shown: [[1, 3]],
    annotations: 'p',
  })
  assert.deepEqual(patch('Y轴标题改为相对活性，上限设为 40'), { yTitle: '相对活性', yMax: 40 })
  assert.ok(run('想看用药是否有剂量依赖性').questions.length)
})
