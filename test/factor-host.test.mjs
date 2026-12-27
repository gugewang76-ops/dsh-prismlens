// Disposable fixtures only. No GUI, model, process or user store is involved.
import test from 'node:test'
import assert from 'node:assert/strict'
import { join, resolve, dirname, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import {
  parseFactor,
  validateFactor,
  validateFactorMeta,
  proposeFactorLocal,
  fillFactorPlan,
  validateFactorPlan,
  factorChoices,
} from '../src/factor-plan.js'
import { buildFactorPzfx, verifyFactorReadback } from '../src/factor-prism.js'
import { compileNativeRequest, stageNativeJob } from '../src/native-audit.js'

const data = {
  rowTitle: '时间',
  colTitle: '处理',
  yTitle: '响应',
  rows: ['第一阶段', '第二阶段'],
  cols: ['对照组', '低剂量组', '高剂量组'],
  cells: [
    [
      [1, 2, 3],
      [2, 3, 5],
      [4, 5, 6],
    ],
    [
      [4, 6, 5],
      [5, 7, 9],
      [11, 12, 9],
    ],
  ],
}
const csv = [
  ',对照组,对照组,对照组,低剂量组,低剂量组,低剂量组,高剂量组,高剂量组,高剂量组',
  '第一阶段,1,2,3,2,3,5,4,5,6',
  '第二阶段,4,6,5,5,7,9,11,12,9',
  '',
].join('\r\n')
const longTable = (f, sep = '\t') =>
  [
    [f.rowTitle, f.colTitle, f.yTitle].join(sep),
    ...f.cells.flatMap((row, i) =>
      row.flatMap((xs, j) => xs.map((x) => [f.rows[i], f.cols[j], x].join(sep))),
    ),
  ].join('\n')
const groups = (n, m, reps = 3) => ({
  ...data,
  rows: Array.from({ length: n }, (_, i) => '行' + i),
  cols: Array.from({ length: m }, (_, i) => '列' + i),
  cells: Array.from({ length: n }, (_, i) =>
    Array.from({ length: m }, (_, j) => Array.from({ length: reps }, (_, k) => i + j + 0.01 * k)),
  ),
})
const plan = fillFactorPlan({ simple: 'columns' }, data)
const req = { op: 'nativeTest', confirmed: true, factor: data, plan }

test('long table preserves order, Unicode names and unequal independent replicates', () => {
  for (const sep of ['\t', ',', ';'])
    assert.deepEqual(parseFactor('\ufeff' + longTable(data, sep) + '\r\n'), data)
  const long = longTable(data, ',')
    .replaceAll('第一阶段', '"早期, ""A"""')
    .replace('低剂量组,2', '低剂量组,−1.5e-2')
  const parsed = parseFactor(long + '\n第二阶段,高剂量组,14')
  assert.deepEqual(parsed.rows, ['早期, "A"', '第二阶段'])
  assert.deepEqual(parsed.cells[0][1], [-0.015, 3, 5])
  assert.deepEqual(parsed.cells[1][2], [11, 12, 9, 14])
  const xml = buildFactorPzfx({ ...parsed, rows: ['A&B', '上<下'] })
  assert.match(xml, /TableType="TwoWay" Replicates="4"/)
  assert.match(xml, /<RowTitlesColumn[^>]+><Subcolumn><d>A&amp;B<\/d><d>上&lt;下<\/d>/)
  assert.match(xml, /Decimals="3" Subcolumns="4"><Title>低剂量组<\/Title><Subcolumn><d>-0.015<\/d><d>5<\/d>/)
  assert.match(xml, /<Subcolumn><d\/><d>14<\/d><\/Subcolumn>/)
  const max = groups(8, 8, 100)
  assert.deepEqual(parseFactor(longTable(max)), max)
})

test('invalid labels, dimensions, non-finite data and missing cells fail before launch', () => {
  for (const invalid of [
    { ...data, rows: ['一', '一'] },
    { ...data, rows: ['Ａ', 'a'] },
    { ...data, rowTitle: '处理' },
    { ...data, yTitle: '值\nquit' },
    { ...data, cols: ['@a', 'b', 'c'] },
    { ...data, extra: 1 },
    groups(9, 2),
    groups(1, 2),
    groups(2, 9),
    groups(2, 2, 1),
    groups(2, 2, 101),
    { ...data, cells: [data.cells[0], Array(3)] },
  ])
    assert.throws(() => validateFactor(invalid))
  for (const x of [NaN, -Infinity, '2', 1e105, null]) {
    const invalid = structuredClone(data)
    invalid.cells[0][1][0] = x
    assert.throws(() => validateFactor(invalid))
  }
  const raw = longTable(data)
  for (const s of [
    raw.replace('\t1\n', '\t\n'),
    raw.replace('\t1\n', '\t1e-500\n'),
    raw.replace('\t1\n', '\t0xff\n'),
    raw.replace('\t1\n', '\t1\tb\n'),
    raw.replaceAll(/第一阶段\t高剂量组\t.\n/g, ''),
    raw.replace('处理', '"处理'),
  ])
    assert.throws(() => parseFactor(s))
})

test('model metadata excludes values and validates counts without allocating oversized matrices', () => {
  const { cells, ...labels } = data
  const meta = { ...labels, counts: cells.map((row) => row.map((xs) => xs.length)) }
  assert.deepEqual(validateFactorMeta(meta).cells[0][0], [0, 0, 0])
  assert.throws(() => validateFactorMeta({ ...meta, cells }))
  for (const n of [0, 1, 1.1, 100000, null]) {
    const bad = structuredClone(meta)
    bad.counts[0][0] = n
    assert.throws(() => validateFactorMeta(bad))
  }
})

test('Prism CSV repeats each heading, preserves padding, and binds all observation positions', () => {
  assert.equal(verifyFactorReadback('\ufeff' + csv, data), 18)
  for (const wrong of [
    csv.replace('1,2,3', '1,3,2'),
    csv.replace('对照组,', '漏,'),
    csv.replace('第一阶段', '第二阶段'),
    csv.replace('11,12', '11.00002,12'),
    csv + 'extra\n',
    csv.replace('4,6,5', '4,,5'),
    csv.replace('1,2,3', '1,2,3,'),
  ])
    assert.throws(() => verifyFactorReadback(wrong, data))
  const smaller = structuredClone(data)
  smaller.cells[0][0].pop()
  const padded = csv.replace('1,2,3,', '1,2,,')
  assert.equal(verifyFactorReadback(padded, smaller), 17)
  assert.throws(() => verifyFactorReadback(padded.replace('1,2,,', '1,2,0,'), smaller))
})

test('simple-effect direction determines available corrections and is locked on revision', () => {
  assert.deepEqual(factorChoices('columns', data), ['tukey', 'sidak', 'bonferroni', 'holmSidak'])
  assert.deepEqual(factorChoices('rows', data), ['sidak', 'bonferroni', 'holmSidak'])
  for (const simple of ['none', 'rows', 'columns']) {
    for (const correction of factorChoices(simple, data)) {
      const candidate = fillFactorPlan({ simple, correction }, data)
      assert.deepEqual(validateFactorPlan(candidate, data), candidate)
    }
  }
  for (const bad of [
    { simple: 'rows', correction: 'tukey' },
    { simple: 'none', correction: 'sidak' },
    { simple: 'rows', correction: 'none' },
    { simple: 'rows', correction: 'dunn' },
    { pairs: [[0, 1]] },
    { shown: [] },
    { annotations: 'invalid' },
    { title: '"Stop"' },
    { yTitle: 'one\nClose' },
    { yMin: 2 },
    { yMin: 0, yMax: 5, yStep: 0 },
    { chart: 'bar' },
    { method: 'anova' },
    { op: 'run' },
    { colors: ['bogus'] },
  ])
    assert.throws(() => validateFactorPlan({ ...plan, ...bad }, data))
  assert.throws(() => validateFactorPlan({ ...plan, correction: 'sidak' }, data, plan))
  const revised = fillFactorPlan({ scheme: 'Flames', title: '图题' }, data, plan)
  assert.deepEqual(validateFactorPlan(revised, data, plan), revised)
})

test('Chinese rule plans require design, resolve row/column comparisons and preserve statistics on edits', () => {
  const source = groups(3, 2)
  const ask = (text) => proposeFactorLocal(text, source)
  const start = '各组合相互独立，做双因素 ANOVA，检验交互作用，'
  const first = ask(start + '每行内比较各列，Šídák 校正。').plan
  assert.equal(first.simple, 'columns')
  assert.equal(first.correction, 'sidak')
  assert.equal(ask(start + '每列内比较各行，Tukey 校正。').plan.correction, 'tukey')
  assert.equal(ask(start + '在每个时间点比较各处理，Holm–Šídák 校正').plan.correction, 'holmSidak')
  assert.equal(ask(start + '在各处理组内比较不同时间').plan.simple, 'rows')
  assert.equal(ask(start + '不做事后比较').plan.simple, 'none')
  for (const text of [
    '双因素检验',
    '同一对象配对，做双因素',
    '独立技术重复，双因素',
    start + '指定简单效应',
    start + '每行内比较各列，Tukey',
    start + '每行内比较各列，每列内比较各行',
    start + '每行内比较各列，Dunnett',
    start + 'alpha=0.10',
    start + '每列内比较各行，热图',
    start + '每列内比较各行，箱线图，用 SEM 表示误差线',
  ]) {
    assert.equal(ask(text).plan, null, text)
    assert.ok(ask(text).questions.length)
  }
  assert.equal(ask(start + '每列内比较各行，箱线图').plan.chart, 'groupedBox')
  const edit = proposeFactorLocal('配色改为 Viridis，图题改为“分组响应”。', source, first).plan
  assert.deepEqual(edit, { ...first, title: '分组响应', scheme: 'Viridis' })
  assert.equal(proposeFactorLocal('改为每列内比较各行，Tukey', source, edit).plan, null)
  const style = proposeFactorLocal(
    '纵轴 -4 到 12，间隔 2，第一列 #CC3333，第二列 #118833。',
    source,
    edit,
  ).plan
  assert.deepEqual([style.yMin, style.yMax, style.yStep], [-4, 12, 2])
  assert.deepEqual(style.colors, ['#CC3333', '#118833'])
})

test('signed Grouped revisions bind factor names, all input values and the chosen simple effects', async (t) => {
  const temp = resolve(tmpdir())
  const home = await mkdtemp(join(temp, 'prismlens-factor-test-'))
  t.after(async () => {
    assert.equal(dirname(resolve(home)), temp)
    assert.match(basename(home), /^prismlens-factor-test-[a-zA-Z0-9_-]{6}$/)
    await rm(home, { recursive: true, force: true })
  })
  assert.throws(() => compileNativeRequest({ ...req, groups: [] }))
  assert.throws(() => compileNativeRequest({ ...req, confirmed: false }))
  const project = Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.alloc(128, 9)])
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=',
    'base64',
  )
  async function run(request, omit = false) {
    const job = await stageNativeJob(home, request)
    try {
      if (request.baseId) assert.ok((await readFile(join(job.folder, 'base.prism'))).equals(project))
      const files = {
        'project.prism': project,
        'version.txt': 'Prism 10.6 Win',
        'graph.png': png,
        'results.csv': 'Interaction,F',
        'readback.csv': csv,
        ...(request.plan.simple !== 'none' && !omit ? { 'comparisons.csv': 'Adjusted P,0.05' } : {}),
      }
      for (const [name, bytes] of Object.entries(files)) await writeFile(join(job.folder, name), bytes)
      return await job.finish()
    } finally {
      await job.release()
    }
  }
  await assert.rejects(run(req, true), /comparisons/)
  assert.equal((await run({ ...req, plan: fillFactorPlan({}, data) })).comparisons, '')
  const first = await run(req)
  assert.deepEqual(JSON.parse(await readFile(join(first.folder, 'factor.json'), 'utf8')), {
    rowTitle: data.rowTitle,
    colTitle: data.colTitle,
    yTitle: data.yTitle,
  })
  assert.equal(first.observations, 18)
  assert.equal(first.comparisons, 'Adjusted P,0.05')
  const second = { ...req, baseId: first.jobId, plan: { ...plan, scheme: 'Ocean' } }
  const result = await run(second)
  assert.ok(result.reused)
  assert.ok((await readdir(result.folder)).includes('receipt.json'))
  assert.deepEqual(JSON.parse(await readFile(join(result.folder, 'plans.json'), 'utf8')), [plan, second.plan])
  await assert.rejects(stageNativeJob(home, { ...second, factor: { ...data, rowTitle: '温度' } }), /变化/)
  await assert.rejects(
    stageNativeJob(home, { ...second, plan: fillFactorPlan({ simple: 'rows' }, data) }),
    /变化/,
  )
  const modified = structuredClone(data)
  modified.cells[1][2][0] = 1.234
  await assert.rejects(stageNativeJob(home, { ...second, factor: modified }), /变化/)
})
