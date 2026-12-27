// Only local, disposable file fixtures. No successful job in this test suite
// calls runNativeTest, the Windows executable, a browser, or GraphPad.
import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { link, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import {
  compileNativeRequest,
  stageNativeJob,
  resumeNativeJob,
  reserveNativeJob,
} from '../src/native-audit.js'
import { runNativeTest } from '../src/native-host.js'
import { correctionChoices, customCorrection, fillNativePlan, nativeChoices } from '../src/native-plan.js'

const inputs = [
  { name: '对照', values: [11.25, 13, null, 14] },
  { name: '模型', values: [12.5, 15, 18] },
  { name: '低剂量', values: [15, 18, 22] },
  { name: '高剂量', values: [23, 26, 25] },
]
const make = (
  groups = inputs,
  patch = {
    method: 'anova',
    pairs: [
      [0, 1],
      [1, 2],
    ],
  },
  baseId = null,
) => ({ op: 'nativeTest', confirmed: true, groups, plan: fillNativePlan(patch, groups.length), baseId })
const req = make()
const read = (path, name) => readFile(join(path, name), 'utf8')
const readJSON = async (path, name) => JSON.parse(await read(path, name))
const file = (folder, name, body) => writeFile(join(folder, name), body)
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=',
  'base64',
)
// Deliberately a stub signature. ZIP metadata is checked by the native helper,
// not the job store. These fixtures must never be submitted to Prism.
const stub = (n) => Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.alloc(128, n)])
function readback(groups) {
  const labels = groups.map((g) => '"' + g.name.replaceAll('"', '""') + '"').join(',')
  const lines = Array.from({ length: Math.max(...groups.map((g) => g.values.length)) }, (_, i) =>
    groups.map((g) => g.values[i] ?? '').join(','),
  )
  return '\uFEFF' + [labels, ...lines].join('\r\n') + '\r\n'
}

async function temp(t) {
  const base = resolve(tmpdir())
  const dir = await mkdtemp(join(base, 'prismlens-unit-'))
  t.after(async () => {
    assert.equal(dirname(resolve(dir)), base)
    assert.match(basename(dir), /^prismlens-unit-[\w-]{6}$/)
    await rm(dir, { recursive: true, force: true })
  })
  return dir
}

async function simulate(folder, request, overrides = {}) {
  const files = {
    'project.prism': stub(request.baseId ? 2 : 1),
    'graph.png': png,
    'version.txt': 'Prism 10.6.0 (890) Win 2025年8月12日\r\n',
    'results.csv': 'Statistic,Value\r\n检验,1\r\n',
    'readback.csv': readback(request.groups),
    ...(request.groups.length > 2 && request.plan.pairs.length
      ? { 'comparisons.csv': '组对,校正 P\nA-B,0.01\n' }
      : {}),
    ...overrides,
  }
  for (const [name, bytes] of Object.entries(files)) if (bytes !== null) await file(folder, name, bytes)
}

async function submit(home, request = req, overrides = {}) {
  const job = await stageNativeJob(home, request)
  try {
    await simulate(job.folder, request, overrides)
    return await job.finish()
  } finally {
    await job.release()
  }
}

test('permission, job references and request shape are validated before launch', async () => {
  for (const confirmed of [false, 1, 'true', undefined]) {
    await assert.rejects(runNativeTest({ ...req, confirmed }), /确认/)
  }
  for (const baseId of [
    '',
    false,
    3,
    ['a'.repeat(32)],
    '../project.prism',
    'C:\\Users\\x',
    'f'.repeat(33),
    'A'.repeat(32),
    'a'.repeat(32) + '\n',
    'a'.repeat(31) + '/',
  ]) {
    assert.throws(() => compileNativeRequest({ ...req, baseId }), /任务编号/)
  }
  for (const groups of [
    [],
    inputs.slice(0, 1),
    Array(13).fill(inputs[0]),
    [{ name: 'a', values: Array(1001).fill(1) }, inputs[1]],
    [{ name: 'a', values: [1, Infinity] }, inputs[1]],
    [{ name: 'a', values: [1, '2'] }, inputs[1]],
  ]) {
    assert.throws(() => compileNativeRequest({ ...req, groups }))
  }
  assert.throws(() => compileNativeRequest({ ...req, plan: { ...req.plan, program: 'open' } }))
  assert.throws(() => compileNativeRequest({ ...req, plan: { ...req.plan, title: 'x\nClose' } }))
  assert.throws(() => compileNativeRequest({ ...req, plan: { ...req.plan, pairs: [[1, 0]] } }))
  assert.throws(() => compileNativeRequest(make(inputs.slice(0, 2), { method: 'paired' })))
})

test('Chinese labels and null holes survive PZFX and exact CSV verification', async (t) => {
  const home = await temp(t)
  const groups = [
    { name: '模型 & 对照', values: [1, 2, null, 4] },
    { name: '空白', values: [4.75, 6, 9] },
  ]
  const result = await submit(home, make(groups, { method: 'welch' }))
  assert.equal(result.observations, 6)
  assert.equal(result.comparisons, '')
  assert.equal(result.reused, false)
  assert.match(result.results, /检验/)
  assert.equal(result.png, png.toString('base64'))
  assert.match(result.jobId, /^[a-f0-9]{32}$/)
  const xml = await read(result.folder, 'sim.pzfx')
  assert.match(xml, /模型 &amp; 对照/)
  assert.match(xml, /<d>1<\/d><d>2<\/d><d\/><d>4<\/d>/)
  assert.equal((await readJSON(result.folder, 'plans.json')).length, 1)
  assert.ok(!(await readdir(result.folder)).includes('base.prism'))
  const receipt = await read(result.folder, 'receipt.json')
  assert.ok(!receipt.includes('空白') && !receipt.includes('4.75'))
  const gbk = Buffer.from([0xb2, 0xe2, 0xca, 0xd4, 0x2c, 0x31])
  const second = await submit(home, make(groups, { method: 'student' }), { 'results.csv': gbk })
  assert.equal(second.results, '测试,1')
})

test('supports maximum 12 × 1000 table and all validated method families', async (t) => {
  const home = await temp(t)
  const groups = Array.from({ length: 12 }, (_, i) => ({
    name: '组' + i,
    values: Array.from({ length: 1000 }, (_, r) => 1 + r + i / 10),
  }))
  const table = await submit(home, make(groups, { method: 'descriptive' }))
  assert.equal(table.observations, 12000)
  for (const n of [2, 4]) {
    for (const method of nativeChoices(n)) {
      const result = await submit(home, make(groups.slice(0, n), { method }))
      assert.equal(result.observations, n * 1000)
      assert.equal(result.comparisons, '')
    }
  }
  for (const method of ['anova', 'rmAnova', 'kruskal', 'friedman']) {
    for (const correction of correctionChoices(method).filter((c) => c !== 'none')) {
      const pairs = customCorrection(correction)
        ? {
            pairs: [
              [0, 2],
              [1, 3],
            ],
          }
        : {}
      const result = await submit(home, make(groups, { method, correction, ...pairs }))
      assert.match(result.comparisons, /校正/)
    }
  }
})

test('every edit uses a new job, a trusted copy, and only the previous and new plans', async (t) => {
  const home = await temp(t)
  const first = await submit(home)
  const secondReq = { ...req, plan: { ...req.plan, chart: 'box', yTitle: '净读数' }, baseId: first.jobId }
  const second = await submit(home, secondReq)
  const thirdReq = { ...secondReq, plan: { ...secondReq.plan, scheme: 'Viridis' }, baseId: second.jobId }
  const third = await submit(home, thirdReq)
  assert.equal(new Set([first.jobId, second.jobId, third.jobId]).size, 3)
  assert.ok(second.reused && third.reused)
  assert.deepEqual(await readFile(join(first.folder, 'project.prism')), stub(1))
  assert.deepEqual(await readFile(join(second.folder, 'base.prism')), stub(1))
  assert.deepEqual(await readFile(join(third.folder, 'base.prism')), stub(2))
  assert.deepEqual(await readJSON(second.folder, 'plans.json'), [req.plan, secondReq.plan])
  assert.deepEqual(await readJSON(third.folder, 'plans.json'), [secondReq.plan, thirdReq.plan])
  assert.equal(await read(first.folder, 'sim.pzfx'), await read(third.folder, 'sim.pzfx'))
  assert.equal((await readJSON(third.folder, 'receipt.json')).record.baseId, second.jobId)
})

test('refuses changed input, changed comparisons, untrusted receipts and replaced projects', async (t) => {
  const home = await temp(t)
  const first = await submit(home)
  const baseId = first.jobId
  const change = { ...req, plan: { ...req.plan, title: '新标题' }, baseId }
  for (const groups of [
    [{ ...inputs[0], name: '对照二' }, ...inputs.slice(1)],
    [{ ...inputs[0], values: [11.25, null, 13, 14] }, ...inputs.slice(1)],
    [{ ...inputs[0], values: [11.25, 12.999, null, 14] }, ...inputs.slice(1)],
  ])
    await assert.rejects(stageNativeJob(home, { ...change, groups }), /新建分析/)
  for (const patch of [
    { method: 'kruskal' },
    { method: 'anova', pairs: [[0, 1]] },
    { method: 'anova', pairs: req.plan.pairs, correction: 'sidak' },
  ]) {
    await assert.rejects(stageNativeJob(home, make(inputs, patch, baseId)), /新建分析/)
  }
  await assert.rejects(stageNativeJob(home, { ...change, baseId: '0'.repeat(32) }), /旧工程/)
  const receipt = await readJSON(first.folder, 'receipt.json')
  await file(
    first.folder,
    'receipt.json',
    JSON.stringify({ ...receipt, record: { ...receipt.record, projectHash: 'f'.repeat(64) } }),
  )
  await assert.rejects(stageNativeJob(home, change), /旧工程/)
  await file(first.folder, 'receipt.json', JSON.stringify(receipt))
  await file(first.folder, 'project.prism', stub(9))
  await assert.rejects(stageNativeJob(home, change), /旧工程/)
  assert.deepEqual(await readFile(join(first.folder, 'project.prism')), stub(9))
})

test('a copied job cannot be trusted in a different host store', async (t) => {
  const original = await temp(t)
  const first = await submit(original)
  const copy = await temp(t)
  await submit(copy)
  const folder = join(copy, 'PrismLens', 'lab-' + first.jobId)
  await mkdir(folder)
  for (const name of ['project.prism', 'receipt.json']) {
    await file(folder, name, await readFile(join(first.folder, name)))
  }
  const change = { ...req, baseId: first.jobId, plan: { ...req.plan, scheme: 'Ocean' } }
  await assert.rejects(stageNativeJob(copy, change), /旧工程/)
  const sameHost = await submit(original, change)
  assert.equal(sameHost.reused, true)
})

test('only verified outputs receive a signed receipt; no data or logs in failure messages', async (t) => {
  const home = await temp(t)
  const sensitive = '私有信息不应出现在报错中'
  for (const files of [
    { 'results.csv': ',,\n,,' },
    { 'comparisons.csv': null },
    { 'version.txt': sensitive },
    { 'graph.png': png.subarray(0, 48) },
    { 'project.prism': Buffer.alloc(300) },
    { 'readback.csv': readback(inputs).replace('对照', sensitive) },
    { 'readback.csv': readback(inputs).replace('11.25', '11.2501') },
    { 'readback.csv': readback(inputs).replace('13,15', ',15') },
  ]) {
    const job = await stageNativeJob(home, req)
    try {
      await simulate(job.folder, req, { ...files, 'error.txt': sensitive })
      await assert.rejects(job.finish(), (e) => !e.message.includes(sensitive))
      assert.ok(!(await readdir(job.folder)).includes('receipt.json'))
    } finally {
      await job.release()
    }
    const id = basename(job.folder).slice(4)
    await assert.rejects(stageNativeJob(home, { ...req, baseId: id }), /旧工程/)
  }
})

test('shared lock prevents overlap and hard-linked projects are refused', async (t) => {
  const home = await temp(t)
  const live = await stageNativeJob(home, req)
  await assert.rejects(stageNativeJob(home, req), /已有 Prism 任务/)
  await live.release()
  const first = await submit(home)
  const root = dirname(first.folder)
  const change = { ...req, baseId: first.jobId, plan: { ...req.plan, title: '复测' } }
  await link(join(first.folder, 'project.prism'), join(root, 'copy.prism'))
  await assert.rejects(stageNativeJob(home, change), /链接/)
})

test('rejects directory links at the job and root levels', async (t) => {
  const home = await temp(t)
  const first = await submit(home)
  const root = dirname(first.folder)
  const change = { ...req, baseId: first.jobId, plan: { ...req.plan, title: '复测' } }
  const moved = join(root, 'other')
  await rename(first.folder, moved)
  try {
    await symlink(moved, first.folder, 'junction')
  } catch (err) {
    if (err.code === 'EPERM') return t.skip('This sandbox does not support creating junctions.')
    throw err
  }
  await assert.rejects(stageNativeJob(home, change), /链接/)
  const newHome = join(home, 'second-home')
  await mkdir(newHome)
  await symlink(root, join(newHome, 'PrismLens'), 'junction')
  await assert.rejects(stageNativeJob(newHome, req), /链接/)
})
test('resume trusts only a requested same-table signed local job with unaltered PNG and statistics', async (t) => {
  const home = await temp(t)
  const first = await submit(home)
  const ask = { op: 'nativeResume', confirmed: true, groups: inputs, baseId: first.jobId }
  const before = await readdir(dirname(first.folder))
  const restored = await resumeNativeJob(home, ask)
  assert.equal(restored.index, 1)
  assert.deepEqual(restored.plan, req.plan)
  assert.deepEqual(restored.receipt, { ...first, resumed: true })
  assert.deepEqual(await readdir(dirname(first.folder)), before)
  for (const patch of [
    { baseId: '..' },
    { baseId: 'a'.repeat(32) },
    { confirmed: false },
    { confirmed: 1 },
    { op: 'run' },
    { path: home },
    { plan: req.plan },
    { factor: {} },
    { groups: inputs.slice(0, 2) },
    { groups: [...inputs].reverse() },
  ])
    await assert.rejects(resumeNativeJob(home, { ...ask, ...patch }))
  const second = await submit(home, { ...req, baseId: first.jobId, plan: { ...req.plan, title: '续改' } })
  const next = await resumeNativeJob(home, { ...ask, baseId: second.jobId })
  assert.equal(next.index, 2)
  assert.equal(next.receipt.reused, true)
  for (const name of ['results.csv', 'comparisons.csv', 'graph.png', 'project.prism', 'receipt.json']) {
    const target = join(first.folder, name)
    const bytes = await readFile(target)
    await writeFile(target, Buffer.concat([bytes, Buffer.from('tamper')]))
    await assert.rejects(resumeNativeJob(home, ask))
    await writeFile(target, bytes)
  }
})

const issue = (kind = 'column') => reserveNativeJob({ op: 'nativeReserve', confirmed: true, kind }).jobId

test('only the host assigns opaque single-use IDs. Reservations do not create a folder or grant permission', async (t) => {
  const home = await temp(t)
  for (const change of [
    { confirmed: false },
    { kind: 'folder' },
    { op: 'nativeTest' },
    { path: home },
    { id: 'a'.repeat(32) },
  ])
    assert.throws(
      () => reserveNativeJob({ op: 'nativeReserve', confirmed: true, kind: 'column', ...change }),
      /核对/,
    )
  const a = issue()
  const b = issue('grouped')
  assert.notEqual(a, b)
  assert.match(a, /^[a-f0-9]{32}$/)
  assert.deepEqual(await readdir(home), [])
  for (const id of ['', './', null, 'b'.repeat(32), b, a + ' ', [a], 32, {}])
    await assert.rejects(stageNativeJob(home, { ...req, reservation: id }), /编号/)
  await assert.rejects(stageNativeJob(home, { ...req, confirmed: false, reservation: a }), /确认/)
  assert.deepEqual(await readdir(home), [])
  const first = await submit(home, { ...req, reservation: a })
  assert.equal(first.jobId, a)
  assert.equal(basename(first.folder), 'lab-' + a)
  await assert.rejects(stageNativeJob(home, { ...req, reservation: a }), /编号/)
  const readback = await resumeNativeJob(home, {
    op: 'nativeResume',
    confirmed: true,
    groups: inputs,
    baseId: a,
  })
  assert.equal(readback.receipt.jobId, a)
})

test('expired IDs cannot start a task or interfere with a later reservation', async (t) => {
  const home = await temp(t)
  const id = issue()
  const now = Date.now
  try {
    Date.now = () => now() + 121000
    await assert.rejects(stageNativeJob(home, { ...req, reservation: id }), /失效/)
    const newer = issue()
    assert.notEqual(newer, id)
    assert.deepEqual(await readdir(home), [])
  } finally {
    Date.now = now
  }
  await assert.rejects(stageNativeJob(home, { ...req, reservation: id }), /失效/)
})
test('edits revalidate signed exports before creating a copy and reject statistical drift after the edit', async (t) => {
  const home = await temp(t)
  const job = await submit(home)
  const change = { ...req, baseId: job.jobId, plan: { ...req.plan, chart: 'box' } }
  for (const name of ['results.csv', 'comparisons.csv', 'graph.png', 'readback.csv', 'version.txt']) {
    const old = await readFile(join(job.folder, name))
    const changed = name === 'graph.png' ? Buffer.from(old) : Buffer.concat([old, Buffer.from('changed')])
    if (name === 'graph.png') changed[30] ^= 1
    await file(job.folder, name, changed)
    await assert.rejects(stageNativeJob(home, change))
    await file(job.folder, name, old)
  }
  assert.equal((await readdir(dirname(job.folder))).filter((f) => f.startsWith('lab-')).length, 1)
  await assert.rejects(submit(home, change, { 'results.csv': 'Statistic,Value\r\n检验,2\r\n' }), /改图时/)
  const next = await submit(home, change)
  assert.equal(next.reused, true)
})

test('recovery distinguishes a running job from an unfinished directory, but accepts only sealed results', async (t) => {
  const home = await temp(t)
  const id = issue()
  const job = await stageNativeJob(home, { ...req, reservation: id })
  const lookup = { op: 'nativeResume', confirmed: true, groups: inputs, baseId: id }
  try {
    await assert.rejects(resumeNativeJob(home, lookup), /仍在运行.*勿重复运行/)
    await simulate(job.folder, req)
    await assert.rejects(resumeNativeJob(home, lookup), /等待完成/)
    const done = await job.finish()
    assert.equal((await resumeNativeJob(home, lookup)).receipt.jobId, done.jobId)
  } finally {
    await job.release()
  }
  const later = issue()
  const abandoned = await stageNativeJob(home, { ...req, reservation: later })
  await abandoned.release()
  await assert.rejects(resumeNativeJob(home, { ...lookup, baseId: later }), /尚无成功回执/)
  assert.equal((await resumeNativeJob(home, lookup)).receipt.jobId, id)
})
