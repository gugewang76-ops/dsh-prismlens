import { test } from 'node:test'
import assert from 'node:assert/strict'
import { proposeNative } from '../src/native-ai.js'
import { fillNativePlan } from '../src/native-plan.js'

const first = {
  op: 'nativePropose',
  names: ['Control', 'Model', 'Low', 'High'],
  counts: [6, 6, 6, 6],
  text: '四组独立样本，单因素，比较 Control vs Model、Model vs Low、Low vs High，用 Bonferroni 校正。',
  previous: null,
}
const testPlan = {
  method: 'anova',
  correction: 'bonferroni',
  pairs: [
    [0, 1],
    [1, 2],
    [2, 3],
  ],
  yTitle: '响应值',
  yMin: 0,
  yMax: 40,
  yStep: 5,
}
const previous = fillNativePlan(testPlan, 4)
const revision = {
  ...first,
  previous,
  text: '只将纵轴标题从“响应值”改为“净读数”，检验、配色和标注保持不变。',
}
const two = { ...first, names: ['A', 'B'], counts: [8, 8] }
const answer = (patch, more) => ({ reply: '供核对的建议。', warnings: [], questions: [], patch, ...more })

// Only the DSH service boundary is stubbed. No network, UI, Prism process or real model.
function mock(body, finish = 'stop', extra = []) {
  const sent = []
  const prepared = []
  const raw = typeof body === 'string' ? body : JSON.stringify(body)
  const services = {
    agentDefaultModel: { currentSelection: () => ({ model: 'local-test', provider: 'mock' }) },
    llm: {
      async prepareCall(route, signal, transform) {
        prepared.push({ route, signal })
        assert.equal(transform('ok'), 'ok')
        return {
          config: { tools: ['run'], toolChoice: 'required' },
          async *stream(msg) {
            sent.push(msg)
            yield { type: 'block-end', block: { type: 'reasoning', text: 'not visible' } }
            yield { type: 'block-end', block: { type: 'text', text: raw.slice(0, 13) } }
            yield* extra
            yield { type: 'block-end', block: { type: 'text', text: raw.slice(13) } }
            if (finish) yield { type: 'finish', reason: { kind: finish } }
          },
        }
      },
    },
  }
  return { services, sent, prepared }
}
const propose = (req, patch, more) => proposeNative(mock(answer(patch, more)).services, req)

test('native DSH request carries only group metadata and text, parses streamed JSON and fenced JSON', async () => {
  const before = structuredClone(first)
  const json = JSON.stringify(answer(testPlan))
  for (const raw of [json, '\x60\x60\x60JSON\r\n' + json + '\r\n\x60\x60\x60']) {
    const m = mock(raw)
    const draft = await proposeNative(m.services, first)
    assert.deepEqual(draft, { plan: previous, reply: '供核对的建议。', warnings: [], questions: [] })
    assert.deepEqual(first, before)
    assert.equal(m.prepared[0].route.model, 'local-test')
    assert.equal(m.sent[0].signal, m.prepared[0].signal)
    assert.equal(m.sent.length, 1)
    const { messages, system, tools, toolChoice } = m.sent[0]
    assert.match(system, /独立实验单位/)
    assert.equal(tools, undefined)
    assert.equal(toolChoice, undefined)
    const { names, counts, text, previous: prior } = first
    assert.deepEqual(messages, [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: JSON.stringify({ names, counts, text, previous: prior }),
          },
        ],
      },
    ])
  }
})

test('initial model plan supports the two-column methods, equal-count repeated measures and descriptive summaries', async () => {
  const paired = ['paired', 'wilcoxon', 'logPaired']
  for (const method of ['student', 'welch', 'mannWhitney', 'ks', 'logWelch', 'logStudent', ...paired]) {
    const text = paired.includes(method) ? '配对样本' : '两组独立样本'
    const { plan } = await propose({ ...two, text }, { method })
    assert.equal(plan.method, method)
    assert.equal(plan.correction, 'none')
    assert.deepEqual(plan.pairs, [[0, 1]])
  }
  for (const method of ['anova', 'welchAnova', 'kruskal', 'friedman', 'rmAnova', 'descriptive']) {
    const text = ['friedman', 'rmAnova'].includes(method)
      ? '同一个体重复测量'
      : method === 'descriptive'
        ? '仅描述统计'
        : '四个相互独立的样本，检验总体'
    const { plan } = await propose({ ...first, text }, { method })
    assert.equal(plan.method, method)
    assert.deepEqual(plan.pairs, [])
    assert.equal(plan.annotations, 'none')
  }
})

test('no invented pairing, technical replicate independence, significance level or valid paired n', async () => {
  for (const [text, method, counts] of [
    ['有两组数据，怎么比较？', 'welch', [8, 8]],
    ['两组独立样本', 'paired', [8, 8]],
    ['同一只小鼠重复测量', 'student', [8, 8]],
    ['两组配对', 'logPaired', [7, 8]],
    ['两组独立样本，α 设为1%', 'welch', [8, 8]],
    ['独立样本单侧检验', 'welch', [8, 8]],
    ['两组独立实验，每组有三个复孔', 'welch', [3, 3]],
    ['独立样本', 'welch', [1, 8]],
  ]) {
    const result = await propose({ ...two, text, counts }, { method })
    assert.equal(result.plan, null, text)
    assert.equal(result.questions.length, 1, text)
  }
  const q = await propose(first, testPlan, { questions: ['实验单位是什么？'] })
  assert.equal(q.plan, null)
  assert.equal((await propose(first, {})).plan, null)
  const { plan } = await propose({ ...two, text: '直接用 Welch t 检验，α=5%' }, { method: 'welch' })
  assert.equal(plan.method, 'welch')
})

test('prespecified Dunn and repeated-measures comparisons cannot silently switch correction families', async () => {
  const pairs = [
    [0, 1],
    [0, 2],
    [2, 3],
  ]
  for (const [method, correction, design] of [
    ['friedman', 'dunn', '重复测量'],
    ['kruskal', 'dunn', '独立样本'],
    ['rmAnova', 'bonferroni', '同一个体重复测量'],
    ['rmAnova', 'holmSidak', '配对数据'],
    ['anova', 'sidak', '独立实验单位'],
  ]) {
    const text = design + '，比较 Control vs Model、Control vs Low、Low vs High。'
    const { plan } = await propose({ ...first, text }, { method, correction, pairs })
    assert.equal(plan.method, method)
    assert.equal(plan.correction, correction)
    assert.deepEqual(plan.pairs, pairs)
  }
  await assert.rejects(propose(first, { method: 'kruskal', correction: 'dunnett' }))
  await assert.rejects(propose(first, { method: 'anova', correction: 'dunn', pairs }))
})

test('Tukey/Dunnett generate the correct families, over 20 contrasts stay unannotated', async () => {
  for (const correction of ['dunnett', 'tukey']) {
    const { plan } = await propose(
      { ...first, text: '普通单因素 ANOVA，' + correction },
      { method: 'anova', correction },
    )
    assert.equal(plan.pairs.length, correction === 'dunnett' ? 3 : 6)
  }
  const req = {
    ...first,
    names: Array.from('ABCDEFG'),
    counts: Array(7).fill(5),
    text: '普通单因素 ANOVA，Tukey 比较全部组',
  }
  const { plan } = await propose(req, { method: 'anova', correction: 'tukey' })
  assert.equal(plan.pairs.length, 21)
  assert.equal(plan.annotations, 'none')
  await assert.rejects(propose(req, { method: 'anova', correction: 'tukey', annotations: 'stars' }))
})

test('a revision touches only the requested display fields without mutating or exposing the prior analysis', async () => {
  const before = structuredClone(revision)
  const m = mock(answer({ yTitle: '净读数' }))
  const { plan } = await proposeNative(m.services, revision)
  assert.deepEqual(JSON.parse(m.sent[0].messages[0].content[0].text).previous, previous)
  assert.deepEqual(plan, { ...previous, yTitle: '净读数' })
  assert.deepEqual(revision, before)
  assert.notEqual(plan.pairs, previous.pairs)
  for (const wrong of [
    { title: '净读数' },
    { scheme: 'Ocean' },
    { yMax: 80 },
    { chart: 'box' },
    { annotations: 'none' },
    { shown: [[0, 1]] },
    { pairs: [[0, 1]] },
    { method: 'kruskal' },
    { correction: 'sidak' },
    { yTitle: '响应值' },
  ])
    assert.equal((await propose(revision, { yTitle: '净读数', ...wrong })).plan, null)
  const changes = {
    chart: 'bar',
    scheme: 'Colorblind Safe',
    yMin: 0,
    yMax: 36,
    yStep: 6,
    yTitle: '净读数',
    shown: [[2, 3]],
    annotations: 'p',
  }
  const text =
    '改为柱图叠加散点，Colorblind Safe 配色，纵轴 0 到 36，间隔 6，纵轴标题改为“净读数”，只标 Low 与 High 的精确 P 值。'
  const bar = await propose({ ...revision, text }, changes)
  assert.deepEqual(bar.plan, { ...previous, ...changes })
  const box = await propose(
    { ...revision, previous: bar.plan, text: '改箱线图和 Viridis，恢复所有比较，标星号。' },
    { chart: 'box', scheme: 'Viridis', shown: null, annotations: 'stars' },
  )
  assert.deepEqual(box.plan, {
    ...bar.plan,
    chart: 'box',
    scheme: 'Viridis',
    shown: null,
    annotations: 'stars',
  })
})

test('invalid requests fail before any model invocation, including raw observations and nested previous-plan fields', async () => {
  const m = mock(answer(testPlan))
  for (const bad of [
    { op: 'run' },
    { matrix: [[123]] },
    { confirmed: true },
    { groups: [{ values: [42] }] },
    { previous: { ...previous, matrix: [[123]] } },
    { previous: { ...previous, title: 'x\nQuit' } },
    { names: ['A', 'Ａ', 'Low', 'High'] },
    { names: ['one'] },
    { counts: [1, 2] },
    { counts: [6, 6, 6, 1001] },
    { counts: [null, 3, 4, 5] },
    { text: '' },
    { text: 'x'.repeat(1001) },
    { text: 'x\x00' },
  ])
    await assert.rejects(proposeNative(m.services, { ...first, ...bad }))
  await assert.rejects(proposeNative(undefined, first), /DSH/)
  await assert.rejects(proposeNative(m.services, first, AbortSignal.abort()), { name: 'AbortError' })
  assert.equal(m.prepared.length, 0)
})

test('malformed JSON, tool calls, truncated responses and unexpected fields fail closed', async () => {
  for (const m of [
    mock('not JSON'),
    mock(JSON.stringify(answer(testPlan)) + '[]'),
    mock(answer(testPlan), 'length'),
    mock(answer(testPlan), null),
    mock(answer(testPlan), 'stop', [{ type: 'block-end', block: { type: 'tool-call', name: 'run' } }]),
    mock(answer(testPlan, { op: 'run' })),
    mock(answer({ ...testPlan, confirmed: true })),
    mock(answer({ ...testPlan, matrix: [[1, 2, 3]] })),
    mock(answer({ constructor: {} })),
    mock(answer(testPlan, { reply: 'A'.repeat(10001) })),
    mock(answer(testPlan, { warnings: 'warning' })),
    mock(answer(testPlan, { questions: [false] })),
    mock(answer(null)),
  ])
    await assert.rejects(proposeNative(m.services, first), /模型/)
  for (const bad of [
    { method: 'paired' },
    { chart: 'constructor' },
    { correction: 'holm' },
    { scheme: 'Hex' },
    { shown: [[0, 2]] },
    {
      pairs: [
        [0, 1],
        [0, 1],
      ],
    },
    { pairs: [[1, 0]] },
    { yMax: '20' },
    { yStep: 0 },
    { title: 'hello"abc' },
    { yTitle: '响应值\nExit' },
  ])
    await assert.rejects(propose(first, { ...testPlan, ...bad }))
})

test('model style changes are restricted to requested targets and explicit values', async () => {
  const cmd = '将 Low 改为 #34A577，字号 12，图宽 14 cm，横轴标签 45 度。'
  const patch = { colors: [null, null, '#34A577', null], fontSize: 12, widthCm: 14, labelAngle: 45 }
  const result = await propose({ ...revision, text: cmd }, patch)
  assert.deepEqual(result.plan, { ...previous, ...patch })
  const next = { ...revision, text: '只改 High 为 #FF9900', previous: result.plan }
  const sparse = await propose(next, { colors: [null, null, null, '#FF9900'] })
  assert.deepEqual(sparse.plan, { ...result.plan, colors: [null, null, '#34A577', '#FF9900'] })
  await assert.rejects(propose({ ...revision, text: cmd }, { ...patch, widthCm: 16 }))
  await assert.rejects(
    propose({ ...revision, text: cmd }, { ...patch, colors: ['#FF2233', null, '#34A577', null] }),
  )
  await assert.rejects(propose({ ...revision, text: cmd }, { ...patch, font: 'Arial\nExit' }))
  await assert.rejects(
    propose({ ...revision, text: '改字号为 12' }, { fontSize: 12, colors: [null, '#123ABC', null, null] }),
  )
})
test('native model cannot substitute an explicit test, correction, contrast or graphic request', async () => {
  for (const [text, patch] of [
    ['两组独立样本，指定 Student t 检验', { method: 'welch' }],
    ['同一个体配对，Wilcoxon 符号秩检验', { method: 'paired' }],
    ['两组独立，用 Welch t 检验，画箱线图', { method: 'welch', chart: 'bar' }],
    ['两组独立，做 Welch t 检验，图题改为“结果”', { method: 'welch', title: '自拟标题' }],
    ['两组独立，t 检验', { method: 'mannWhitney' }],
    ['不能确定是否独立', { method: 'student' }],
    ['两个个体是同一只小鼠，独立样本', { method: 'welch' }],
  ]) {
    const r = await propose({ ...two, text }, patch)
    assert.equal(r.plan, null, text)
  }
  for (const patch of [
    { ...testPlan, correction: 'sidak' },
    {
      ...testPlan,
      pairs: [
        [1, 2],
        [1, 3],
        [0, 1],
      ],
    },
  ])
    assert.equal((await propose(first, patch)).plan, null)
  const altered = await propose(
    { ...first, text: '各组独立，仅做全局检验' },
    { method: 'anova', correction: 'sidak', pairs: [[0, 1]] },
  )
  assert.equal(altered.plan, null)
})
test('negative and ambiguous study language stops before the provider', async () => {
  const m = mock(answer({ method: 'student' }))
  for (const text of [
    '配对吗？',
    '两组可能是独立的',
    '独立样本，未汇总技术重复',
    '不要用Welch',
    '独立样本，做协方差分析',
  ]) {
    const r = await proposeNative(m.services, { ...two, text })
    assert.equal(r.plan, null)
  }
  assert.equal(m.sent.length, 0)
})
test('Scope checks keep model suggestions for error bars and significance text separate from axis styles', async () => {
  const req = {
    ...revision,
    text: '误差线用 SEM，改为柱图叠加散点，标注字体 Arial，标注字号 12，只标显著，括号线宽 2 pt。',
  }
  const answer = await propose(req, {
    chart: 'bar',
    onlySignificant: true,
    spread: 'sem',
    annotationFont: 'Arial',
    annotationSize: 12,
  })
  assert.deepEqual(answer.plan, {
    ...previous,
    chart: 'bar',
    onlySignificant: true,
    spread: 'sem',
    annotationFont: 'Arial',
    annotationSize: 12,
    bracketWidth: 2,
  })
  for (const wrong of [
    { spread: 'ci95' },
    { annotationSize: 13 },
    { labelGap: 0 },
    { onlySignificant: false },
  ]) {
    const out = await propose(req, { chart: 'bar', ...wrong })
    assert.equal(out.plan, null)
  }
  const edit = { ...revision, previous: answer.plan, text: '图形换成箱线图，隐藏显著性标注。' }
  const out = await propose(edit, { chart: 'box', annotations: 'none', shown: null })
  assert.deepEqual(out.plan, { ...previous, chart: 'box', annotations: 'none' })
})
test('a title cannot declare the design or request unrelated edits', async () => {
  for (const text of [
    '如何分析？图题为“独立样本”',
    '图标题改为配对实验',
    '纵轴标题改为 Welch',
    '图名设为“重复测量”',
  ]) {
    const r = await propose({ ...two, text }, { method: 'welch' })
    assert.equal(r.plan, null, text)
  }
  const title = '柱图对比'
  const text = '图题改为' + title
  const valid = await propose({ ...revision, text }, { title })
  assert.deepEqual(valid.plan, { ...previous, title })
  assert.equal((await propose({ ...revision, text }, { title, chart: 'bar' })).plan, null)
  for (const text of ['未配对样本', '两组没有进行配对', 'unmatched samples']) {
    assert.equal((await propose({ ...two, text }, { method: 'welch' })).plan?.method, 'welch', text)
    assert.equal((await propose({ ...two, text }, { method: 'paired' })).plan, null, text)
  }
})
test('model conflict includes the specific field and a prompt hint without user titles', async () => {
  const m = mock(answer({ method: 'welch', chart: 'box' }))
  const res = await proposeNative(m.services, {
    ...two,
    text: '两组独立，Welch 检验，柱图叠加散点，图名改为“专用测试图题”。',
  })
  assert.equal(res.plan, null)
  assert.match(res.questions[0], /图型/)
  assert.match(m.sent[0].system, /"chart":"bar"/)
  assert.doesNotMatch(m.sent[0].system, /专用测试图题/)
})
