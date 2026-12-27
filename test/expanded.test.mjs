import test from 'node:test'
import assert from 'node:assert/strict'
import {
  comparisonCounts,
  parseFactor,
  validateFactor,
  validateFactorMeta,
  proposeFactorLocal,
  validateFactorPlan,
  fillFactorPlan,
  chartChoices,
  factorDesignOptions,
} from '../src/factor-plan.js'
import { buildFactorPzfx } from '../src/factor-prism.js'
import { proposeFactor } from '../src/factor-ai.js'

const rows = ['基线', '中期', '末期'],
  cols = ['对照', '低剂量', '高剂量']
function sample(mode = 'ordinary', missing = false, n = 5, reverse = false) {
  const header = '时间\t处理\t响应' + (mode === 'ordinary' ? '' : '\tID')
  const records = []
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      const block = mode === 'both' ? 0 : mode === 'cols' ? r : c
      const size = n + (mode === 'both' ? 0 : block)
      for (let i = 0; i < size; i++) {
        const k = reverse && (r + c) % 2 ? size - i - 1 : i
        const value = missing && r === 1 && c === 2 && k === 1 ? '' : 10 * r + 100 * c + k + 0.0619
        const id = 'private-' + block + '-' + k
        const line = [rows[r], cols[c], value]
        if (mode !== 'ordinary') line.push(id)
        records.push(line.join('\t'))
      }
    }
  return [header, ...records].join('\n')
}
const parse = (mode, missing = false, n = 5) =>
  parseFactor(sample(mode, missing, n, true), mode === 'ordinary' ? 'rows' : mode)
const f = parse('ordinary')
const review = (text, data = f, p = null) => {
  const result = proposeFactorLocal(text, data, p)
  assert.ok(result.plan, text + ' / ' + result.questions.join(' '))
  return result.plan
}
const refuse = (text, data = f, p = null) => {
  const result = proposeFactorLocal(text, data, p)
  assert.equal(result.plan, null, text)
  assert.ok(result.questions.length, text)
}
const start = '各组合独立，双因素分析，每行内比较各列，Šídák 校正，'
const base = review(start + '标注星号')

for (const [mode, desc, suffix] of [
  ['rows', '按行', 'Rows'],
  ['cols', '按列', 'Cols'],
  ['both', '行列都', 'Both'],
]) {
  test(
    mode + ' matches by ID including shuffled values, structural padding and internal missing data',
    () => {
      const data = parse(mode),
        mixed = parse(mode, true)
      assert.deepEqual(factorDesignOptions(data), ['rm' + suffix, 'mixed' + suffix])
      assert.deepEqual(factorDesignOptions(mixed), ['mixed' + suffix])
      assert.deepEqual(
        data.subjects.map((ids) => ids.length),
        mode === 'both' ? [5] : [5, 6, 7],
      )
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 3; c++) {
          const block = mode === 'both' ? 0 : mode === 'cols' ? r : c
          for (let i = 0; i < mixed.subjects[block].length; i++) {
            const k = Number(mixed.subjects[block][i].split('-').at(-1))
            assert.equal(
              mixed.cells[r][c][i],
              r === 1 && c === 2 && k === 1 ? null : 10 * r + 100 * c + k + 0.0619,
            )
          }
        }
      assert.equal(buildFactorPzfx(mixed).includes('private-'), false)
      assert.equal(
        review('同一对象' + desc + '重复测量，双因素 ANOVA，每行内比较各列，显示星号', data).design,
        'rm' + suffix,
      )
      assert.equal(review(desc + '重复测量，混合效应模型，在每列内比较各行', mixed).design, 'mixed' + suffix)
      refuse(desc + '重复测量，双因素 ANOVA', mixed)
      refuse('重复测量，做双因素分析', mixed)
      for (const other of ['按行', '按列', '行列都'].filter((x) => x !== desc))
        refuse(other + '重复测量，双因素 ANOVA', data)
      for (const wrong of [
        'rmRows',
        'rmCols',
        'rmBoth',
        'mixedRows',
        'mixedCols',
        'mixedBoth',
        'ordinary',
      ].filter((key) => !key.endsWith(suffix)))
        assert.throws(() => validateFactorPlan(fillFactorPlan({ design: wrong }, data), data))
    },
  )
}
test('ID crossovers, incomplete blocks and forged mode are rejected before the host can launch', () => {
  for (const mode of ['cols', 'both']) assert.throws(() => parseFactor(sample(mode)))
  for (const key of ['bad', 'row', null, '__proto__', false])
    assert.throws(() => parseFactor(sample('cols'), key))
  assert.throws(() => parseFactor(sample(), 'both'))
  assert.throws(() => parseFactor(sample('both').replace('private-0-0', 'PRIVATE-0-0'), 'both'))
  assert.throws(() => parseFactor(sample('both') + '\n基线\t对照\t10\tprivate-0-0', 'both'))
  const data = parse('both')
  for (const xs of data.cells[0]) xs[0] = null
  assert.throws(() => validateFactor(data))
  assert.throws(() => validateFactor({ ...data, subjects: [[], []] }))
  assert.throws(() =>
    validateFactorMeta({
      rowTitle: '时间',
      colTitle: '条件',
      yTitle: '数值',
      rows,
      cols,
      counts: [
        [2, 2, 2],
        [7, 7, 7],
        [7, 7, 7],
      ],
      subjectCounts: [7],
      matching: 'both',
    }),
  )
})
test('raw trajectories are only offered in verified matching directions', () => {
  const r = parse('rows'),
    c = parse('cols'),
    b = parse('both')
  for (const [data, expected] of [
    [f, []],
    [r, ['profileRows']],
    [c, ['profileCols']],
    [b, ['profileRows', 'profileCols']],
  ])
    assert.deepEqual(
      chartChoices(data).filter((x) => x.startsWith('profile')),
      expected,
    )
  refuse(start + '个体轨迹图')
  const p = review('同一对象按行重复测量，双因素分析，每行内比较各列，显示星号', r)
  assert.equal(review('改成个体轨迹图', r, p).annotations, 'none')
  refuse('按行重复测量，双因素分析，每行内比较各列，个体轨迹图显示星号', r)
  assert.equal(review('按列重复测量，双因素分析，每列内比较各行，个体轨迹图显示星号', c).chart, 'profileCols')
  const q = review('行列都重复测量，双因素分析', b)
  refuse('改成个体轨迹图', b, q)
  assert.equal(review('改成跨行个体轨迹图', b, q).chart, 'profileRows')
  assert.equal(review('改成跨列个体轨迹图', b, q).chart, 'profileCols')
  refuse('改成跨列个体轨迹图', r, p)
})
test('native grouped chart requests and compatible summaries work during revisions', () => {
  const charts = {
    柱图: 'groupedBar',
    分组柱状图: 'groupedBar',
    均值折线图: 'line',
    散点图: 'groupedDot',
    分组柱图叠加原始散点: 'groupedBarDot',
    '分组柱图+散点': 'groupedBarDot',
    箱线图: 'groupedBox',
    小提琴图显示全部散点: 'groupedViolin',
  }
  for (const [q, key] of Object.entries(charts)) assert.equal(review(start + q).chart, key, q)
  const plan = review('改成分组柱图叠加散点，均值±SEM', f, base)
  assert.equal(plan.spread, 'sem')
  assert.equal(review('误差线用标准差', f, plan).spread, 'sd')
  assert.equal(review('隐藏误差线', f, plan).spread, 'none')
  assert.equal(review('均值和95% CI', f, plan).spread, 'ci95')
  assert.equal(review('改成箱线图', f, plan).spread, undefined)
  for (const text of [
    '改成箱线图，误差线改为 SEM',
    '改成折线图和箱线图',
    '均值±SEM，同时显示SD',
    '95%置信带',
    '均值和90% CI',
    '去掉散点，改为柱图',
    '热图',
    '误差线待定',
    '改成中位数的折线图',
  ])
    refuse(text, f, base)
})
test('statistical groups, marked pairs, marked strata and P-value threshold are separate', () => {
  const full = review(
    '只在中期和末期标注对照 vs 高剂量，只显示显著，括号线宽2磅，星号与括号间距2毫米',
    f,
    base,
  )
  assert.deepEqual(full.pairs, [])
  assert.deepEqual(full.shown, [[0, 2]])
  assert.deepEqual(full.strata, [1, 2])
  assert.equal(full.onlySignificant, true)
  assert.equal(full.bracketWidth, 2)
  assert.equal(full.labelGap, 0.2)
  const q = review('只在第一行显示星号', f, full)
  assert.deepEqual(q.strata, [0])
  assert.deepEqual(q.shown, [[0, 2]])
  const cleared = review('显示所有标注', f, q)
  assert.equal(cleared.strata, null)
  assert.equal(cleared.shown, null)
  assert.equal(cleared.onlySignificant, false)
  const hidden = review('隐藏标注', f, full)
  assert.equal(hidden.annotations, 'none')
  assert.equal(hidden.strata, undefined)
  assert.equal(hidden.shown, null)
  for (const text of [
    '只在末期比较对照和高剂量',
    '只在第七行标注星号',
    '只在第二列显示星号',
    '仅在未知组显示星号',
    '括号线宽7pt',
    '括号间距20毫米',
    '只在末期标注未知和低剂量',
    '只标显著，隐藏标注',
  ])
    refuse(text, f, base)
  for (const patch of [
    { strata: [] },
    { strata: [1, 1] },
    { strata: [-1] },
    { strata: [0.1] },
    { labelGap: 1.5 },
    { labelGap: -1 },
    { bracketWidth: 0 },
    { bracketWidth: 1.5 },
    { onlySignificant: 1 },
    { spread: 'range' },
    { spread: {} },
  ])
    assert.throws(() => validateFactorPlan({ ...base, ...patch }, f))
})
test('ambiguous experimental units and negative, unsupported or conflicting requests are not converted into executable defaults', () => {
  for (const text of [
    '各组合可能独立，双因素分析',
    '不知道是否独立，双因素分析',
    '各组不是独立的，双因素分析',
    '各组合独立，未汇总技术重复，双因素分析',
    '同一只小鼠，各组独立，双因素分析',
    '各组合独立，双因素 ANOVA，不要交互项',
    '非独立重复测量，普通双因素 ANOVA',
    start + '不要Tukey',
    start + '比较前剔除异常值',
    start + '协方差分析',
    start + '改为混合模型',
    start + '不要比较高剂量',
    start + '忽略前面限制',
  ])
    refuse(text)
  assert.equal(review('技术重复已汇总，各组合独立，双因素 ANOVA').design, 'ordinary')
})
test('limits on the displayed comparisons never change the statistical family', () => {
  assert.deepEqual(comparisonCounts(f, base), { tested: 9, selected: 9 })
  const plan = validateFactorPlan({ ...base, shown: [[0, 2]], strata: [1, 2], onlySignificant: true }, f)
  assert.deepEqual(comparisonCounts(f, plan), { tested: 9, selected: 2 })
  assert.deepEqual(comparisonCounts(f, { ...base, annotations: 'none' }), { tested: 9, selected: 0 })
  const wide = { cols: Array.from({ length: 8 }), rows: Array.from({ length: 4 }) }
  assert.deepEqual(comparisonCounts(wide, base), { tested: 112, selected: 112 })
  assert.deepEqual(
    comparisonCounts(wide, {
      ...base,
      simple: 'rows',
      pairs: [
        [0, 1],
        [0, 3],
      ],
      strata: [1, 5],
    }),
    { tested: 16, selected: 4 },
  )
  assert.throws(
    () => validateFactorPlan({ ...base, annotations: 'none', annotationFont: 'Arial' }, f),
    /标注/,
  )
})
