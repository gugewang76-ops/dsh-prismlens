import test from 'node:test'
import assert from 'node:assert/strict'
import { fillNativePlan, validateNativePlan } from '../src/native-plan.js'
import { proposeNativeLocal } from '../src/native-intent.mjs'
import { columnDisplaySummary } from '../src/native-display.js'
const data = ['对照', '处理一', '处理二'].map((name, i) => ({
  name,
  values: [2, 5 + i, 4 - i, 6 + i * 2, 8 + 3 * i],
}))
const base = validateNativePlan(
  fillNativePlan(
    {
      method: 'anova',
      correction: 'sidak',
      pairs: [
        [0, 1],
        [0, 2],
      ],
    },
    3,
  ),
  data,
)
const request = (text, p = base) => proposeNativeLocal(text, data, p)
const run = (text, p = base) => {
  let result = request(text, p)
  assert.ok(result.plan, text + ' ' + result.questions.join(' '))
  return result.plan
}
test('Column native marks and spreads are independent of calculation and axis style', () => {
  const a = run(
    '改为柱图叠加散点，误差线用 SEM，只标显著，括号线宽 1 pt，标注字号 11，标注字体 Arial，标注和括号间距 2 mm。',
  )
  assert.equal(a.spread, 'sem')
  assert.equal(a.chart, 'bar')
  assert.equal(a.annotationFont, 'Arial')
  assert.equal(a.font, undefined)
  assert.equal(a.annotationSize, 11)
  assert.equal(a.fontSize, undefined)
  assert.equal(a.onlySignificant, true)
  assert.equal(a.labelGap, 0.2)
  assert.equal(a.bracketWidth, 1)
  assert.match(columnDisplaySummary(a), /Arial/)
  const b = run('改为均值和 95% CI，显示精确 P 值，显示全部比较，标注字体改成宋体，标注字号增加 1', a)
  assert.equal(b.spread, 'ci95')
  assert.equal(b.chart, 'bar')
  assert.equal(b.annotationFont, 'SimSun')
  assert.equal(b.annotationSize, 12)
  assert.equal(b.onlySignificant, false)
  assert.equal(b.annotations, 'p')
  const c = run('改成箱线图，隐藏标注', b)
  for (const key of [
    'spread',
    'annotationSize',
    'annotationFont',
    'labelGap',
    'bracketWidth',
    'onlySignificant',
  ])
    assert.ok(!Object.hasOwn(c, key), key)
  for (const p of [a, b, c])
    for (const key of ['method', 'correction', 'pairs']) assert.deepEqual(p[key], base[key])
  const d = run('改回散点图，不显示误差线，标注星号。', c)
  assert.equal(d.chart, 'dot')
  assert.equal(d.spread, 'none')
  assert.equal(d.annotations, 'stars')
})
for (const text of [
  '只标显著',
  '只标 P ≤ 0.05',
  '只在图上显示 P < 0.05 的比较',
  '只显示校正后 P 值不超过 5% 的比较',
  '隐藏不显著组对',
  '仅保留有统计学显著性的比较',
]) {
  test('Filter only the graph: ' + text, () => {
    const a = run(text)
    assert.deepEqual(a, { ...base, onlySignificant: true })
  })
}
test('Graph exclusions, conflicting filters and unsupported legends never silently apply a partial style', () => {
  for (const text of [
    '图例字体 Arial',
    '只标 P > 0.05',
    '仅显示 P≤0.01',
    '误差线为SD或SEM',
    '箱线图，误差线用 SEM',
    '画柱图，误差线用90%CI',
    '画柱图，误差线为置信区间',
    '改为柱图，隐藏散点',
    '不画柱图，改为蓝色',
    '标注字号 26',
    '标注与括号间距 1.009 cm',
    '括号线宽 6 pt',
    '隐藏标注，标注字号 10',
    '只标不显著组对',
    '改成散点图，手动加星',
    '显示不显著，只标显著',
  ]) {
    const r = request(text)
    assert.equal(r.plan, null, text)
    assert.ok(r.questions.length, text)
  }
  for (const props of [
    { onlySignificant: 'false' },
    { annotationFont: 'Comic Sans MS' },
    { annotationSize: 99 },
    { spread: 'median' },
    { bracketWidth: 0 },
    { labelGap: -0.2 },
    { annotations: 'none', onlySignificant: true },
  ])
    assert.throws(() => validateNativePlan({ ...base, ...props }, data))
})
test('A comparison remains a comparison when the graph switches to SD, SEM or CI on the first turn', () => {
  const p = run(
    '各组独立，单因素 ANOVA，对照 vs 处理一、对照 vs 处理二，Šídák 校正，画散点图，均值 ± SEM，星号标注，只标显著。',
    null,
  )
  assert.equal(p.method, 'anova')
  assert.equal(p.correction, 'sidak')
  assert.deepEqual(p.pairs, base.pairs)
  assert.equal(p.spread, 'sem')
  assert.equal(p.onlySignificant, true)
})
