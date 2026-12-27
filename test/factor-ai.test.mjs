import test from 'node:test'
import assert from 'node:assert/strict'
import { proposeFactor } from '../src/factor-ai.js'
import { fillFactorPlan, validateFactorMeta } from '../src/factor-plan.js'

const first = {
  op: 'factorPropose',
  meta: {
    rowTitle: '时间',
    colTitle: '处理',
    yTitle: '响应',
    rows: ['早期', '中期', '晚期'],
    cols: ['对照', '实验'],
    counts: [
      [3, 3],
      [3, 4],
      [4, 4],
    ],
  },
  text: '各组合相互独立，做双因素 ANOVA，检验交互作用，每行内比较各列，Šídák 校正。',
  previous: null,
}
const factor = validateFactorMeta(first.meta)
const previous = fillFactorPlan({ simple: 'columns', correction: 'sidak' }, factor)
function mock(patch, extra = {}, finish = 'stop') {
  const calls = []
  const body = JSON.stringify({
    reply: '核对独立观测与比较方向。',
    questions: [],
    warnings: [],
    patch,
    ...extra,
  })
  const services = {
    agentDefaultModel: { currentSelection: () => ({ provider: 'fixture', model: 'local' }) },
    llm: {
      async prepareCall() {
        return {
          config: { tools: [1], toolChoice: 'required' },
          async *stream(request) {
            calls.push(request)
            yield { type: 'block-end', block: { type: 'text', text: body.slice(0, 19) } }
            yield { type: 'block-end', block: { type: 'text', text: body.slice(19) } }
            yield { type: 'finish', reason: { kind: finish } }
          },
        }
      },
    },
  }
  return { services, calls }
}
const run = (patch, opts = {}, extra) => proposeFactor(mock(patch, extra).services, { ...first, ...opts })
test('factor model receives only level names, counts, instruction and validated previous plan', async () => {
  const m = mock({ simple: 'columns', correction: 'sidak' })
  const out = await proposeFactor(m.services, first)
  assert.deepEqual(out.plan, previous)
  assert.equal(m.calls.length, 1)
  const { tools, toolChoice, messages, system } = m.calls[0]
  assert.equal(tools, undefined)
  assert.equal(toolChoice, undefined)
  assert.match(system, /交互作用/)
  assert.deepEqual(JSON.parse(messages[0].content[0].text), {
    meta: first.meta,
    text: first.text,
    previous: null,
  })
})
test('factor rejects injected payload fields and invalid metadata before model invocation', async () => {
  const m = mock({ simple: 'none' })
  for (const bad of [
    { cells: [] },
    { meta: { ...first.meta, cells: [[1, 2]] } },
    { meta: { ...first.meta, counts: [[3, 1]] } },
    { meta: { ...first.meta, cols: ['A', 'a'] } },
    { previous: { ...previous, values: [1] } },
    { text: ' ' },
  ])
    await assert.rejects(() => proposeFactor(m.services, { ...first, ...bad }))
  assert.equal(m.calls.length, 0)
})
test('factor models ask for independence and block repeated or ambiguous experimental units', async () => {
  const m = mock({ simple: 'none' })
  for (const text of [
    '只检验交互作用',
    '独立与重复测量混合设计',
    '各组独立，组内同一对象配对',
    '技术重复，各组合独立',
    '各组合独立，α=0.1',
    '各组合独立，不检验交互作用',
  ]) {
    const result = await proposeFactor(m.services, { ...first, text })
    assert.equal(result.plan, null)
    assert.ok(result.questions.length)
  }
  assert.equal(m.calls.length, 0)
})
test('factor permits direction-specific correction and blocks mismatched explicit directions', async () => {
  const text = '各组合相互独立，做双因素 ANOVA，检验交互作用，每列内比较各行，Tukey 校正。'
  const { plan } = await run({ simple: 'rows' }, { text })
  assert.equal(plan.correction, 'tukey')
  assert.equal((await run({ simple: 'rows', correction: 'sidak' })).plan, null)
  assert.equal((await run({ simple: 'columns', correction: 'bonferroni' })).plan, null)
  await assert.rejects(() => run({ simple: 'columns', correction: 'tukey' }))
  const overall = await run({ simple: 'none' }, { text: '各组合独立，双因素分析只看交互作用和主效应。' })
  assert.equal(overall.plan.correction, 'none')
})
test('factor refuses changed statistics or unrequested aesthetics when reopening the project', async () => {
  const opts = { text: '图题改为“响应趋势”。', previous }
  const { plan } = await run({ title: '响应趋势' }, opts)
  assert.deepEqual(plan, { ...previous, title: '响应趋势' })
  assert.equal((await run({ simple: 'rows', title: '响应趋势' }, opts)).plan, null)
  assert.equal((await run({ title: '响应趋势', scheme: 'Ocean' }, opts)).plan, null)
  assert.equal((await run({ title: '响应趋势' }, opts, { questions: ['需要确认吗？'] })).plan, null)
  await assert.rejects(() => run({ title: '响应趋势', colors: ['#332211', null] }, opts))
})
test('factor passes only explicitly requested style overrides in column order', async () => {
  const opts = { text: '图宽改为 14 厘米，横轴标签角度改为 45 度。', previous }
  const { plan } = await run({ widthCm: 14, labelAngle: 45 }, opts)
  assert.equal(plan.widthCm, 14)
  assert.equal(plan.labelAngle, 45)
  assert.equal(plan.simple, previous.simple)
})
test('factor rejects unexpected model fields, unfinished responses and model absence', async () => {
  await assert.rejects(() => run({ simple: 'none', rawData: [[2]] }))
  await assert.rejects(() => proposeFactor(mock({ simple: 'none' }, {}, 'length').services, first))
  await assert.rejects(() => proposeFactor({}, first), /模型/)
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    () => proposeFactor(mock({ simple: 'none' }).services, first, controller.signal),
    /abort/i,
  )
})

const repeated = {
  ...first,
  meta: {
    ...first.meta,
    counts: [
      [3, 4],
      [3, 4],
      [3, 4],
    ],
    subjectCounts: [3, 4],
  },
  text: '按行重复测量，双因素 ANOVA，在每列内比较各行，以早期为对照，Šídák 校正，画折线图，标注星号，只标早期与晚期。',
}
const selected = {
  design: 'rmRows',
  simple: 'rows',
  pairs: [
    [0, 1],
    [0, 2],
  ],
  correction: 'sidak',
  chart: 'line',
  annotations: 'stars',
  shown: [[0, 2]],
}
const incomplete = {
  ...repeated,
  meta: {
    ...repeated.meta,
    counts: [
      [3, 4],
      [2, 4],
      [3, 4],
    ],
  },
  text: '按行重复测量，使用混合效应模型，每行内比较各列，折线图显示星号。',
}

test('repeated suggestions use aggregate cell and per-column subject counts only', async () => {
  const m = mock(selected)
  const { plan } = await proposeFactor(m.services, repeated)
  for (const k of Object.keys(selected)) assert.deepEqual(plan[k], selected[k])
  const raw = m.calls[0].messages[0].content[0].text
  assert.deepEqual(JSON.parse(raw), { meta: repeated.meta, text: repeated.text, previous: null })
  assert.doesNotMatch(raw, /"subjects"|"cells"|S\d+-\d+/)
  assert.match(m.calls[0].system, /subjectCounts/)
  const mixed = await run({ design: 'mixedRows', simple: 'columns' }, incomplete)
  assert.equal(mixed.plan.design, 'mixedRows')
  assert.equal(mixed.plan.chart, 'line')
  assert.equal(mixed.plan.annotations, 'stars')
  assert.equal(mixed.plan.correction, 'sidak')
})

test('unsupported assignments and identity fields stop before asking the provider', async () => {
  const m = mock(selected)
  for (const meta of [
    {
      ...repeated.meta,
      subjects: [
        ['A', 'B'],
        ['C', 'D'],
      ],
    },
    { ...repeated.meta, subjectCounts: [3, '4'] },
    { ...repeated.meta, subjectCounts: [2, 4] },
    { ...repeated.meta, subjectCounts: [3, 4], ids: [] },
    { ...repeated.meta, observations: [3.52] },
  ])
    await assert.rejects(() => proposeFactor(m.services, { ...repeated, meta }))
  for (const req of [
    { ...repeated, text: first.text },
    { ...repeated, text: '双因素分析，画折线图' },
    { ...incomplete, text: repeated.text },
    { ...incomplete, text: '跨列重复测量，混合效应模型' },
    { ...first, text: incomplete.text },
    { ...repeated, text: repeated.text.replace('以早期为对照', '以未知为对照') },
  ])
    assert.equal((await proposeFactor(m.services, req)).plan, null)
  assert.equal(m.calls.length, 0)
})

test('model cannot exchange selected tests with display subsets, change design, or add fonts', async () => {
  for (const patch of [
    { design: 'mixedRows' },
    { design: 'ordinary' },
    { pairs: [] },
    { pairs: [[0, 2]] },
    { shown: [[0, 1]] },
    { annotations: 'none' },
    { chart: 'groupedBar' },
    { legendFont: 'Arial' },
  ])
    assert.equal((await run({ ...selected, ...patch }, repeated)).plan, null)
  assert.equal((await run({ design: 'rmRows', simple: 'columns' }, incomplete)).plan, null)
  const { plan } = await run(selected, repeated)
  const edit = {
    ...repeated,
    previous: plan,
    text: '改成分组柱图，图例字体 Arial，图例字号 12，标注字体 宋体，标注字号 11，显示精确 P 值，只标早期与中期。',
  }
  const next = await run(
    { chart: 'groupedBar', legendFont: 'Arial', annotations: 'p', shown: [[0, 1]] },
    edit,
  )
  assert.deepEqual(next.plan, {
    ...plan,
    chart: 'groupedBar',
    legendFont: 'Arial',
    legendSize: 12,
    annotationFont: 'SimSun',
    annotationSize: 11,
    annotations: 'p',
    shown: [[0, 1]],
  })
  assert.equal((await run({ chart: 'groupedBar', pairs: [] }, edit)).plan, null)
  assert.equal((await run({ chart: 'groupedBar', annotationSize: 14 }, edit)).plan, null)
  assert.equal((await run({ chart: 'groupedBar', design: 'mixedRows' }, edit)).plan, null)
  const hidden = await run({ annotations: 'none' }, { ...edit, text: '隐藏显著性标注' })
  assert.deepEqual(hidden.plan, { ...plan, annotations: 'none', shown: null })
  const m = mock({ chart: 'groupedBar' })
  const explicit = await proposeFactor(m.services, { ...edit, text: '改用混合效应模型，改成分组柱图。' })
  assert.equal(explicit.plan, null)
  assert.equal(m.calls.length, 0)
})
test('matched columns and both dimensions pass only aggregate metadata and cannot be reassigned by a model', async () => {
  for (const [matching, design, count, desc] of [
    ['cols', 'rmCols', [5, 6, 7], '按列'],
    ['both', 'rmBoth', [6], '行列都'],
    ['both', 'mixedBoth', [6], '行列都'],
  ]) {
    const mixed = design.startsWith('mixed')
    const counts = Array.from({ length: 3 }, (_, r) =>
      Array.from(
        { length: 3 },
        (_, c) => count[matching === 'cols' ? r : 0] - (mixed && r === 2 && c === 1 ? 1 : 0),
      ),
    )
    const meta = { ...first.meta, cols: ['对照', '低剂量', '高剂量'], subjectCounts: count, counts, matching }
    const input = {
      ...first,
      meta,
      text:
        desc +
        '重复测量，' +
        (mixed ? '混合效应模型' : '双因素 ANOVA') +
        '，每行内比较各列，Šídák 校正，柱状图叠加散点，均值±SEM，只标显著，星号，只在中期标注对照 vs 高剂量。',
    }
    const plan = {
      design,
      simple: 'columns',
      correction: 'sidak',
      chart: 'groupedBarDot',
      spread: 'sem',
      strata: [1],
      annotations: 'stars',
      onlySignificant: true,
      shown: [[0, 2]],
    }
    const m = mock(plan)
    const reply = await proposeFactor(m.services, input)
    assert.equal(reply.plan?.design, design, reply.questions.join('/'))
    const unit = JSON.parse(m.calls[0].messages[0].content[0].text)
    assert.deepEqual(unit.meta, meta)
    assert.deepEqual(reply.plan.shown, [[0, 2]])
    assert.deepEqual(reply.plan.strata, [1])
    for (const invalid of [
      { design: 'rmRows' },
      { spread: 'sd' },
      { strata: [2] },
      { annotations: 'p' },
      { onlySignificant: false },
      { shown: [[0, 1]] },
      {
        pairs: [
          [0, 1],
          [0, 2],
        ],
      },
      { simple: 'rows' },
      { chart: 'line' },
    ]) {
      const r = await proposeFactor(mock({ ...plan, ...invalid }).services, input)
      assert.equal(r.plan, null, JSON.stringify(invalid))
    }
    const m2 = mock(plan)
    const r = await proposeFactor(m2.services, { ...input, text: '按行重复测量，双因素分析' })
    assert.equal(r.plan, null)
    assert.equal(m2.calls.length, 0)
  }
})
test('a precise visual request pins parsed fields without placing any labels in the system message', async () => {
  const m = mock({ simple: 'columns', chart: 'groupedBar', spread: 'sem', annotations: 'stars' })
  const message = {
    ...first,
    text: first.text + '分组柱状图叠加散点，均值±SEM，标注星号，图题改为“我的模拟数据”。',
  }
  const r = await proposeFactor(m.services, message)
  assert.equal(r.plan, null)
  assert.match(r.questions[0], /图型/)
  assert.match(m.calls[0].system, /"chart":"groupedBarDot"/)
  assert.match(m.calls[0].system, /"spread":"sem"/)
  assert.doesNotMatch(m.calls[0].system, /我的模拟数据/)
  const fix = mock({ simple: 'columns', chart: 'groupedBarDot', spread: 'sem', annotations: 'stars' })
  const valid = await proposeFactor(fix.services, message)
  assert.equal(valid.plan.chart, 'groupedBarDot')
  assert.equal(valid.plan.title, '我的模拟数据')
})
