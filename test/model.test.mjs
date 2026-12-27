import test from 'node:test'
import assert from 'node:assert/strict'
import {
  table,
  read,
  initial,
  checkPatch,
  restore,
  validateDesign,
  summaryCSV,
  allPairs,
  toggle,
} from '../src/model.js'
import { analyze } from '../src/stats.js'
import { apply, handle, propose, planTool } from '../index.js'
import { key, pkg } from '../src/wire.js'

const data = (text, ...args) => read(table(text, ...args))
const persist = (state) => JSON.stringify({ format: 'prismlens/1', data: state })
const load = (state) => restore(persist(state))

test('paste quoted CSV, tabs, numeric first row and nulls without reordering', () => {
  assert.deepEqual(data('\uFEFF"对照,低","药 ""A"""\r\n0,−2.1e-3\r\n,+3.\r\n.4\r\n,\r\n'), [
    { name: '对照,低', values: [0, null, 0.4] },
    { name: '药 "A"', values: [-0.0021, 3, null] },
  ])
  assert.deepEqual(data('-3\t2\r\n.75\t0'), [
    { name: '组 1', values: [-3, 0.75] },
    { name: '组 2', values: [2, 0] },
  ])
  assert.deepEqual(
    data('10;20\n1;4', true).map((g) => g.name),
    ['10', '20'],
  )
  assert.deepEqual(
    data('10;20\n1;4', false).map((g) => g.values),
    [
      [10, 1],
      [20, 4],
    ],
  )
  assert.deepEqual(
    data('A,B\n3,4\n\n2,5').map((g) => g.values),
    [
      [3, null, 2],
      [4, null, 5],
    ],
  )
})

test('reject bad labels, non-numeric observations, underflow and excessive dimensions', () => {
  for (const text of [
    'A,a\n1,2',
    'A, \n1,2',
    'A\n1',
    '"A,B\n1,2',
    'A\u0000,B\n1,2',
    'A'.repeat(41) + ',B\n1,2',
    'a'.repeat(250001),
    'A,B\n' + '1,2\n'.repeat(1001),
    '1,2\n'.repeat(1001),
    Array.from({ length: 13 }, (_, i) => 'G' + i).join(','),
  ])
    assert.throws(() => data(text))
  for (const cell of ['-', '2x', '5%', '1e-999', '1e200', '0x10', 'NaN', 'Infinity', '=1+1', '<4', 'NA']) {
    assert.throws(() => data('A,B\n1,2\n3,' + cell), /B.*2/)
  }
  assert.throws(() =>
    read([
      ['A', 'B'],
      [1, 2],
    ]),
  )
  assert.throws(() => read([['A', 'B'], ['2']]))
  assert.equal(data('A,B\n' + '1,2\n'.repeat(1000))[1].values.length, 1000)
})

test('paired tests require explicit design and complete linked observations', () => {
  const matrix = table('A,B\n2,3\n,4\n4,8')
  const state = { ...initial(matrix, false), groups: read(matrix) }
  assert.equal(state.design, 'unknown')
  assert.doesNotThrow(() => validateDesign(state))
  assert.throws(() => validateDesign({ ...state, method: 'student' }), /确认/)
  assert.throws(() => validateDesign({ ...state, design: 'independent', method: 'paired' }), /配对/)
  assert.throws(() => validateDesign({ ...state, design: 'paired', method: 'welch' }), /配对/)
  const paired = { ...state, design: 'paired', method: 'paired', chart: 'paired' }
  assert.throws(() => validateDesign(paired), /完整/)
  assert.throws(() => analyze({ ...paired, chart: 'dot' }), /配对/)
  const complete = { ...paired, groups: data('A,B\n2,3\n3,4\n4,8') }
  validateDesign(complete)
  assert.equal(analyze(complete).overall.df1, 2)
  const welch = { ...state, design: 'independent', method: 'welch' }
  validateDesign(welch)
  assert.deepEqual(
    analyze(welch).summary.map((g) => g.n),
    [2, 3],
  )
})

test('comparison display stays distinct from the corrected family; plans round-trip', () => {
  const state = initial(),
    before = structuredClone(state)
  assert.deepEqual(load(state), state)
  assert.deepEqual(load(initial(table('a,b\n3,4'), false)), initial(table('a,b\n3,4'), false))
  assert.deepEqual(checkPatch(state, { shown: [[3, 1]] }), { shown: [[3, 1]] })
  assert.throws(() => checkPatch(state, { shown: [[0, 2]] }), /只能显示/)
  assert.deepEqual(checkPatch({ ...state, shown: [[1, 3]] }, { pairs: [[1, 0]] }), {
    pairs: [[1, 0]],
    shown: null,
  })
  assert.deepEqual(
    toggle(
      [
        [0, 1],
        [1, 2],
      ],
      [1, 0],
    ),
    [[1, 2]],
  )
  assert.deepEqual(checkPatch(state, { pairs: allPairs(4) }).pairs.length, 6)
  assert.deepEqual(state, before)
})

test('plan restoration and patch allowlists discard no unknown operations silently', () => {
  const base = initial()
  for (const bad of [
    { run: true },
    { op: 'run' },
    { confirmed: true },
    { reviewed: true },
    { template: 'path' },
    { constructor: { field: 1 } },
    JSON.parse('{"__proto__":{"flag":true}}'),
    { chart: 'constructor' },
    { design: '__proto__' },
    { method: 'toString' },
    { title: 'ok\nQuit' },
    { colors: ['#ffffff'] },
    { colors: ['url(x)', ...base.colors.slice(1)] },
    { alpha: 0 },
    { alpha: 0.201 },
    { alpha: '0.05' },
    { yMax: '3' },
    { shown: [[0, 0]] },
    {
      pairs: [
        [0, 1],
        [1, 0],
      ],
    },
    { pairs: [[1, 4]] },
    { pairs: [[0, -1]] },
    { pairs: [[0.2, 1]] },
  ]) {
    assert.throws(() => checkPatch(base, bad))
    assert.throws(() => load({ ...base, ...bad }))
  }
  assert.throws(() => checkPatch(base, { matrix: base.matrix }))
  assert.throws(() =>
    load({
      ...base,
      matrix: [
        ['x', 'x'],
        ['1', '2'],
      ],
    }),
  )
  assert.throws(() => restore('{"format":"other","data":{"demo":false}}'))
  assert.throws(() => restore('not json'))
  assert.equal({}.flag, undefined)
})

test('export protects formula-like group names and identifies preview source', () => {
  const matrix = table('=2+2,@label\n2,5\n3,8')
  const spec = {
    ...initial(matrix, false),
    groups: read(matrix),
    method: 'welch',
    design: 'independent',
    pairs: [[0, 1]],
  }
  const csv = summaryCSV(spec, analyze(spec))
  assert.ok(csv.startsWith('\uFEFF"PrismLens 插件计算"'))
  assert.ok(csv.includes('"\'=2+2","\'@label",-4,'))
  assert.ok(csv.includes('校正后 P'))
})

test('header detection retains initial Unicode minus observation', () => {
  assert.deepEqual(
    data('−1,2\n3,4').map((g) => g.values),
    [
      [-1, 3],
      [2, 4],
    ],
  )
})
test('CSV rejects a misplaced quote within a numeric field', () => {
  assert.throws(() => data('A,B\n1""2,3'))
})
test('restored demo pairs must match the actual matrix dimensions', () => {
  assert.throws(() => load({ demo: true, matrix: table('A,B\n1,2') }))
})

const request = {
  names: ['Control', 'High'],
  counts: [2, 3],
  text: '画柱状图，纵轴显示相对响应值',
  settings: { chart: 'dot', design: 'independent', method: 'welch', pairs: [[0, 1]], yTitle: '响应' },
  matrix: [
    ['Control', 'High'],
    ['765432.109', '-876543.21'],
  ],
  spec: { groups: [{ name: 'Control', values: [765432.109] }] },
  template: 'unused-template',
  confirmed: true,
  reviewed: true,
  op: 'propose',
}
const response = {
  reply: '请预览样式。',
  questions: [],
  warnings: [],
  patch: { chart: 'bar', yTitle: '相对响应值' },
}

function mockModel(body, reason = 'stop') {
  const sent = []
  const route = { provider: 'fixture', model: 'mock-only' }
  const services = {
    agentDefaultModel: { currentSelection: () => route },
    llm: {
      async prepareCall(config, signal) {
        assert.equal(config.model, route.model)
        assert.equal(signal.aborted, false)
        return {
          config: { tools: ['run'], toolChoice: 'required' },
          async *stream(message) {
            sent.push(message)
            for (const text of [body.slice(0, 17), body.slice(17)]) {
              yield { type: 'block-end', block: { type: 'text', text } }
            }
            yield { type: 'finish', reason: { kind: reason } }
          },
        }
      },
    },
  }
  return { services, sent }
}

test('mock streamed proposal includes only permitted fields, no raw measurements or run grant', async () => {
  const { names, counts, text, settings } = request
  const before = structuredClone(request)
  const body =
    '~~~json\n' + JSON.stringify({ ...response, op: 'run', confirmed: true, reviewed: true }) + '\n~~~'
  const { services, sent } = mockModel(body.replaceAll('~', '\x60'))
  assert.deepEqual(await handle(request, services), response)
  assert.deepEqual(request, before)
  assert.equal(sent.length, 1)
  const [call] = sent
  assert.equal(call.messages.length, 1)
  assert.equal(call.messages[0].role, 'user')
  assert.equal(call.messages[0].content.length, 1)
  assert.deepEqual(JSON.parse(call.messages[0].content[0].text), { names, counts, text, settings })
  assert.doesNotMatch(JSON.stringify(call), /765432\.109|-876543\.21|unused-template|confirmed|reviewed/)
  assert.ok(!call.tools?.length)
  assert.equal(call.toolChoice, undefined)
})

test('unsafe or incomplete model answers never become patches', async () => {
  for (const [body, reason] of [
    ['not JSON'],
    [JSON.stringify(response), 'length'],
    ...[
      { patch: { op: 'run' } },
      { patch: { confirmed: true } },
      { patch: { matrix: request.matrix } },
      { patch: { pairs: [[0, 2]] } },
      { patch: { run: true } },
      { reply: 1 },
      { warnings: 'warning' },
      { questions: [true] },
      { reply: 'X'.repeat(8100) },
    ].map((p) => [JSON.stringify({ ...response, ...p })]),
  ]) {
    const { services } = mockModel(body, reason)
    await assert.rejects(propose(services, request), /模型|校验/)
  }
  const { services, sent } = mockModel('')
  for (const bad of [
    { settings: { matrix: request.matrix } },
    { counts: [1] },
    { counts: [1, 1001] },
    { names: ['A'] },
    { text: '  ' },
    { text: 'x'.repeat(1001) },
  ])
    await assert.rejects(propose(services, { ...request, ...bad }))
  assert.equal(sent.length, 0)
  await assert.rejects(propose(undefined, request), /模型/)
})

test('native RPC plans and edits through the DSH model without granting permission to execute', async () => {
  const req = {
    op: 'nativePropose',
    names: ['Before', 'After'],
    counts: [6, 6],
    text: '两列按行配对，比较平均差，用配对 t 检验。',
    previous: null,
  }
  const { services, sent } = mockModel(JSON.stringify({ ...response, patch: { method: 'paired' } }))
  const first = await handle(req, services)
  assert.equal(first.plan.method, 'paired')
  assert.deepEqual(first.plan.pairs, [[0, 1]])
  const edit = mockModel(JSON.stringify({ ...response, patch: { scheme: 'Ocean' } }))
  const changed = await handle({ ...req, text: '只换成 Ocean 配色。', previous: first.plan }, edit.services)
  assert.deepEqual(changed.plan, { ...first.plan, scheme: 'Ocean' })
  const unsafe = { ...req, confirmed: true, groups: [{ name: 'Before', values: [765432.109] }] }
  await assert.rejects(handle(unsafe, services))
  await assert.rejects(handle(req, services, AbortSignal.abort()), { name: 'AbortError' })
  assert.equal(sent.length, 1)
  assert.equal(edit.sent.length, 1)
  assert.doesNotMatch(JSON.stringify([sent, edit.sent, first, changed]), /765432\.109|confirmed|baseId/)
})

test('reading the native input keeps gaps and late rows even when a preview design is invalid', () => {
  const matrix = [['A', 'B'], ...Array.from({ length: 1000 }, () => ['', ''])]
  matrix[1] = ['1.5', '3']
  matrix[500] = ['', '4']
  matrix[1000] = ['2.5', '5']
  const groups = read(matrix)
  assert.equal(groups[0].values.length, 1000)
  assert.equal(groups[0].values[499], null)
  assert.equal(groups[1].values[499], 4)
  assert.equal(groups[0].values[999], 2.5)
  assert.throws(() => validateDesign({ ...initial(matrix, false), groups, method: 'anova' }))
  assert.throws(() => read([...matrix, ['5', '6']]))
})

test('status is minimal, cancellation and missing explicit confirmations block execution', async () => {
  const expected = { windows: process.platform === 'win32', model: false, version: '0.7.3' }
  for (const services of [
    undefined,
    {},
    { agentDefaultModel: { currentSelection: () => null } },
    { agentDefaultModel: { currentSelection: () => ({ model: 'incomplete' }) } },
  ]) {
    assert.deepEqual(await handle({ op: 'status' }, services), expected)
  }
  const { services, sent } = mockModel('')
  assert.deepEqual(await handle({ op: 'status' }, services), { ...expected, model: true })
  for (const req of [
    {},
    { op: 'run' },
    { op: 'run', confirmed: false },
    { op: 'run', confirmed: 'true' },
    { op: 'run', confirmed: true, spec: { reuse: true } },
    { op: 'run', confirmed: true, spec: { reuse: true }, reviewed: 1 },
    { op: 'nativeTest' },
    { op: 'nativeTest', confirmed: false },
    { op: 'nativeTest', confirmed: 'true' },
  ])
    await assert.rejects(handle(req, services), /核对/)
  const cancelled = AbortSignal.abort()
  await assert.rejects(handle(request, services, cancelled), { name: 'AbortError' })
  assert.equal(sent.length, 0)
})

test('DSH registration exposes only a planning tool and validates host RPC', async () => {
  let tool, provider, host, registration
  apply({
    tools: {
      register(t) {
        tool = t
      },
    },
    skills: {
      registerProvider(factory) {
        provider = factory()
      },
    },
    inject(keys, fn) {
      if (keys.includes('typert'))
        fn({
          provide(k, s) {
            assert.equal(k, key)
            host = s
          },
          typert: {
            register(desc) {
              registration = desc
            },
          },
        })
    },
  })
  assert.equal(registration.package, pkg)
  assert.equal(tool, planTool)
  assert.equal(tool.name, 'prism_plan')
  assert.deepEqual(Object.keys(tool.parameters.properties).sort(), ['names', 'text'])
  assert.equal(tool.parameters.additionalProperties, false)
  const plan = JSON.parse(await tool.execute({ names: request.names, text: '两组独立，比较差异' }))
  assert.equal(plan.patch.method, 'welch')
  assert.doesNotMatch(JSON.stringify(plan), /"(op|run|confirmed|reviewed|template)":/)
  await assert.rejects(tool.execute({ names: [''], text: '分析' }))
  const { candidates } = await provider.list()
  assert.match((await provider.get(candidates[0])).content, /prism_plan/)
  const rpc = async (req) => JSON.parse(await host.run(JSON.stringify(req)))
  assert.equal((await rpc({ op: 'status' })).value.model, false)
  assert.match((await rpc({ op: 'run' })).error, /核对/)
  assert.ok(JSON.parse(await host.run('not json')).error)
})
