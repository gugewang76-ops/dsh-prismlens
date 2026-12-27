import test from 'node:test'
import assert from 'node:assert/strict'
import { proposeNativeLocal } from '../src/native-intent.mjs'
import { parseFactor, proposeFactorLocal } from '../src/factor-plan.js'
let groups = ['空白组', '模型组', '药物组'].map((name, i) => ({ name, values: [i + 1, i + 5, i + 2.7] }))
let df = parseFactor(
  '时间,处理,数值\n' +
    ['早期', '中期', '末期']
      .flatMap((r) =>
        ['空白组', '模型组', '药物组'].flatMap((c) => [5, 12, 13].map((x) => [r, c, x].join(','))),
      )
      .join('\n'),
)
let tryit = (mode, t, prev = null) => {
  let r =
    mode === 'F'
      ? proposeFactorLocal(t, df, prev)
      : proposeNativeLocal(t, groups.slice(0, Number(mode)), prev)
  return r.plan
}
const base = tryit('3', '三组相互独立，单因素 ANOVA，所有组两两比较，Tukey 校正，标星号')
const factorBase = tryit('F', '各组合独立，双因素 ANOVA，每行内比较各列，Šídák 校正，标星号')
for (let [mode, prefix, list] of [
  [
    '2',
    '两组独立，',
    [
      '数据不满足正态分布',
      '方差未知，先检测方差是否齐',
      '正态性不符合，用参数法',
      '可不可以做配对检验',
      '每一组来自同一个样本的三次测量',
      '同一人治疗前后',
      '同一病人各取三次',
      '不是相互独立的',
      '是独立还是配对的？',
      '做双尾单样本检验',
      '想比较两组的中位数',
      '双侧检验，显著阈值为1%',
      '等方差 t，样本方差不同',
      '独立 t 检验，误差线用 SEM 或者 SD',
      '不用参数检验',
      '去掉最后两行',
      '多个零值改为0.01',
      'P=0.05 时显示双星',
      '双尾单侧都看',
      'P值改成0.03',
      '同一个人前后复测',
      '做 t 检验或者秩和检验',
      '怀疑是配对的',
      '如果结果不显著，改用其他检验',
      'LSD 检验',
      '重复了三次的均值当三个样本',
      'xy 相关',
      'log2 转换后做普通 t 检验',
      '患者配对关系未知',
      '控制年龄后检验',
    ],
  ],
  [
    '3',
    '各组独立，',
    [
      '方差不同',
      '方差不相等',
      '方差齐性不成立',
      '方差不齐，普通方差分析',
      '残差不服从正态分布，用 ANOVA',
      '样本不符合正态假定',
      '多组t检验',
      '三组分别做t检验并进行多重校正',
      '做配对组间的比较',
      '已知数据非正态，采用参数检验',
      '对照是第二组，做 Dunnett 检验',
      '用 Holm 校正',
      'Games-Howell 事后分析',
      'LSD 法比较',
      '做协方差分析',
      '方差不相等，Tukey 事后检验',
      '比较空白组和模型组，不要检验药物组',
      '只看药物组与其他两组',
      'Welch 检验后用 Dunnett T3',
      '设第一组为参照组',
      '做ANOVA，后续所有组比较不需要校正',
      '只比较1组和3组',
      '只比较空白组和治疗组',
      '显著性阈值改为0.01',
      '显著性标记为四颗星',
      '只显示 p 值大于 0.05 的比较',
      '不要比较空白组与模型组，只比较药物组与模型组',
      '两组数据，用单因素 ANOVA',
    ],
  ],
  [
    'F',
    '各组合独立，双因素分析，',
    [
      '各组方差不相等',
      '不服从正态分布',
      '采用非参数检验',
      '不含交互项',
      '只分析交互项，不要主效应',
      '只做主效应分析',
      '不要检查交互',
      '在每一行比较各列，每一列比较各行',
      '不做简单效应，只要两两比较',
      '在中期比较空白组和模型组',
      '每列内比较早期与末期，但只看模型组',
      '每列的比较分别校正，每行内比较各列',
      '每行内比较各列，用 LSD 校正',
      'Dunnett T3 事后检验',
      '每行内比较各列，不用做多重校正',
      '把行列对调',
      '把每个时间点作为独立的实验因素',
      '模型组重复测量，其他组独立',
      '样本量太小先插补',
      '删去缺测行',
      '每行内比较各列，校正方法任选',
      '0.01 才算显著',
      '低于0.01才加星号',
      '90% 置信水平',
      '重复实验结果用平均值代替单个样本',
      '同一人前后取值',
      '仅分析两个单独的处理组',
      '三组但只纳入前两组',
      '对行求均值后画图',
      '做log10变换',
    ],
  ],
  [
    'C',
    '',
    [
      '改成柱图，显著性符号改成红色',
      '用紫色画括号，改成柱图',
      '纵轴范围0–15，截掉大于15的值',
      '改成散点图，用实心圆',
      '改成柱状图，添加虚线参考线',
      '把0改成缺失，改为蓝色',
      '改成折线图，保留统计',
      '改成柱状图，全都加星，不管结果',
      '改成柱状图，统计方法不变，只分析前两组',
      '改为柱图，隐藏图例',
      '改为柱图，绘制中位数',
      '改成柱图，图宽 200 毫米',
      '改为柱状图，显示柱顶数字',
      '改为柱图，纵轴采用对数刻度',
      '改为柱图，把空白组和药物组顺序互换',
      '改成柱图，交换第一组和第三组',
      '改为柱图，P值标成两位小数',
      '改为柱图，只显示显著的星号',
      '改为柱图，其他都不要变',
    ],
  ],
]) {
  for (let s of list) {
    const p = tryit(mode === 'C' ? '3' : mode, prefix + s, mode === 'C' ? base : null)
    test('scope ' + mode + ' / ' + s, () => {
      if (mode === 'C' && s.includes('200 毫米')) return assert.equal(p.widthCm, 20)
      if (mode === 'C' && s.includes('只显示显著'))
        return assert.deepEqual(p, { ...base, chart: 'bar', onlySignificant: true, annotations: 'stars' })
      if (['数据不满足正态分布', '样本不符合正态假定'].includes(s))
        return assert.equal(p.method, mode === '2' ? 'mannWhitney' : 'kruskal')
      if (['方差不同', '方差不相等', '方差齐性不成立'].includes(s))
        return assert.equal(p.method, 'welchAnova')
      assert.equal(p, null)
    })
  }
}
test('Valid grouped and column controls remain usable', () => {
  assert.equal(base.correction, 'tukey')
  assert.equal(factorBase.correction, 'sidak')
  assert.equal(tryit('2', '两组独立，方差不同').method, 'welch')
  assert.equal(tryit('2', '同一病人做前后配对 t 检验').method, 'paired')
  assert.equal(tryit('3', '三组独立，单因素 ANOVA，比较第 1 组与第 3 组，Bonferroni 校正').pairs[0][1], 2)
  assert.equal(tryit('F', '各处理组合独立，每行内比较各列，标注星号，只标 P < 0.05').onlySignificant, true)
})

import { interpret } from '../src/intent.js'
import { handle } from '../index.js'
import { groupReferenceWarning } from '../src/study-language.js'

const labels = ['对照组', '低剂量组', '高剂量组']
const looksAlike = labels.map((name, i) => ({ name, values: [1 + i, 4 + i, 5 + i] }))
const matched = parseFactor(
  '时间,组别,数值\n' +
    ['早期', '中期', '晚期']
      .flatMap((r) => looksAlike.flatMap((g) => g.values.map((x) => [r, g.name, x].join(','))))
      .join('\n'),
)
const ct = '各组独立，普通单因素 ANOVA，',
  ft = '各组合独立，普通双因素 ANOVA，每行内比较各列，'
const target = '，Bonferroni 校正'
const cplan = proposeNativeLocal(ct + '所有组两两比较，Tukey 校正，标星号', looksAlike).plan
const fplan = proposeFactorLocal(ft + '所有两两比较，Šídák 校正，标星号', matched).plan
test('check a whole reference before testing a pair or filtering the graph', () => {
  for (const pair of [
    '阳性对照组与高剂量组',
    '对照组与高剂量组甲',
    '对照组与高剂量组-2',
    '对照组与高剂量组A',
    '低剂量组和非对照组',
    '对照组与高剂量组、阳性对照组与低剂量组',
    '对照组和阳性高剂量组',
    '安慰剂组与对照组比较',
  ]) {
    const c = proposeNativeLocal(ct + '只比较' + pair + target, looksAlike)
    const f = proposeFactorLocal(ft + '只比较' + pair + target, matched)
    assert.equal(c.plan, null, 'Column ' + pair)
    assert.equal(f.plan, null, 'Grouped ' + pair)
    assert.equal(
      proposeNativeLocal('改成箱线图，只标' + pair, looksAlike, cplan).plan,
      null,
      'Column graph ' + pair,
    )
    assert.equal(
      proposeFactorLocal('改成折线图，只标' + pair, matched, fplan).plan,
      null,
      'Grouped graph ' + pair,
    )
    assert.ok(
      interpret('只比较' + pair, { groups: looksAlike, design: 'independent' }).questions.length,
      'preview ' + pair,
    )
  }
  for (const pair of ['对照组与高剂量组', '高剂量组 vs 对照组', '对照组和高剂量组']) {
    assert.deepEqual(proposeNativeLocal(ct + '只比较' + pair + target, looksAlike).plan.pairs, [[0, 2]])
    assert.deepEqual(proposeFactorLocal(ft + '只比较' + pair + target, matched).plan.pairs, [[0, 2]])
    assert.deepEqual(proposeNativeLocal('只标' + pair, looksAlike, cplan).plan.shown, [[0, 2]])
    assert.deepEqual(proposeFactorLocal('只标' + pair, matched, fplan).plan.shown, [[0, 2]])
  }
  assert.equal(proposeNativeLocal(ct + '以假对照组为对照，Dunnett 校正', looksAlike).plan, null)
  assert.equal(proposeNativeLocal(ct + '以对照组为对照，Dunnett 校正', looksAlike).plan.correction, 'dunnett')
  assert.equal(proposeNativeLocal(ct + '各组与对照组比较' + target, looksAlike).plan.pairs.length, 2)
  assert.deepEqual(
    proposeNativeLocal(ct + '只比较阳性对照组与高剂量组' + target, [
      ...looksAlike,
      { name: '阳性对照组', values: [1, 2, 3] },
    ]).plan.pairs,
    [[2, 3]],
  )
  assert.equal(
    proposeNativeLocal(
      ct + '只比较 Positive Control vs High' + target,
      ['Control', 'Low', 'High'].map((name, i) => ({ ...looksAlike[i], name })),
    ).plan,
    null,
  )
})
test('partial references do not reach model calls in any workspace', async () => {
  const bad = '只比较阳性对照组与高剂量组' + target
  const meta = {
    rowTitle: '时间',
    colTitle: '组别',
    yTitle: '数值',
    rows: matched.rows,
    cols: matched.cols,
    counts: matched.cells.map((row) => row.map((v) => v.length)),
  }
  const signal = new AbortController().signal
  const services = new Proxy(
    {},
    {
      get() {
        throw Error('Should not consult model')
      },
    },
  )
  for (const req of [
    { op: 'propose', names: labels, counts: [3, 3, 3], text: bad, settings: {} },
    { op: 'nativePropose', names: labels, counts: [3, 3, 3], text: ct + bad, previous: null },
    { op: 'factorPropose', meta, text: ft + bad, previous: null },
  ]) {
    const out = await handle(req, services, signal)
    assert.ok(!out.plan)
    assert.deepEqual(out.questions, [groupReferenceWarning])
  }
})

test('unspecified names cannot turn into every Tukey pair or the entire display', () => {
  for (const phrase of [
    '比较不存在组和错误组',
    '只比较一号组与二号组',
    '指定阴性组和阳性组',
    '与安慰剂组比较',
    '只比较未知甲',
    '以安慰剂组做参照',
    '只显示未知组',
    '只标未知组和错误组',
    '未知组和错误组',
  ]) {
    const request = phrase + '，Tukey 校正'
    assert.equal(proposeNativeLocal(ct + request, looksAlike).plan, null, 'Column ' + phrase)
    assert.equal(proposeFactorLocal(ft + request, matched).plan, null, 'Grouped ' + phrase)
  }
  for (const phrase of ['比较所有组', '全部两两比较', '比较各组']) {
    assert.equal(proposeNativeLocal(ct + phrase + '，Tukey 校正', looksAlike).plan.pairs.length, 3)
    assert.deepEqual(proposeFactorLocal(ft + phrase + '，Tukey 校正', matched).plan.pairs, [])
  }
})
