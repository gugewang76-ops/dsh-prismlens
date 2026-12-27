// Only synthetic inputs. No Prism, GUI, network or desktop credentials.
import test from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join, dirname, resolve, basename } from 'node:path'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { parseFactor, fillFactorPlan } from '../src/factor-plan.js'
import { assessOrder, needsOrderCheck, swapStudy } from '../src/factor-order.js'
import { stageNativeJob, resumeNativeJob } from '../src/native-audit.js'
import { buildFactorPzfx } from '../src/factor-prism.js'

const data = parseFactor(
  (await readFile(new URL('../examples/both-missing.tsv', import.meta.url), 'utf8')).trim(),
  'both',
)
const plan = fillFactorPlan({ design: 'mixedBoth', simple: 'none' }, data)
const request = { confirmed: true, op: 'nativeTest', factor: data, plan }
const swap = swapStudy(data, plan)
const csv = (reversed = false, prob = '0.0425', eps = '0.4105') => {
  const [r, c] = reversed ? [data.colTitle, data.rowTitle] : [data.rowTitle, data.colTitle]
  const a = [data.rowTitle, '0.0030', '**', 'Yes', 'F (1.8, 9) = 13', '0.9000']
  const b = [data.colTitle, '0.1623', 'ns', 'No', 'F (1.4, 7) = 2.0', '0.7000']
  return [
    ['Mixed-effects model (REML)', 'Matching: Both factors', '', '', '', ''],
    [
      'Fixed effects (type III)',
      'P value',
      'P value summary',
      'Statistically significant (P < 0.05)?',
      'F (DFn, DFd)',
      "Geisser-Greenhouse's epsilon",
    ],
    reversed ? b : a,
    reversed ? a : b,
    [r + ' x ' + c, prob, '*', 'Yes', 'F (1.642, 6.446) = 6.538', eps],
  ]
    .map((a) => a.join(','))
    .join('\n')
}
const fake = (results) => ({ results, comparisons: '', version: 'Prism 10.6.0', observations: 53 })
test('requires original missing crossed data; rejects fabricated independent, complete, and unrelated checks', async () => {
  assert.ok(needsOrderCheck(data, plan))
  const full = parseFactor(
    (await readFile(new URL('../examples/both-complete.tsv', import.meta.url), 'utf8')).trim(),
    'both',
  )
  assert.ok(!needsOrderCheck(full, plan))
  assert.throws(() => swapStudy(full, plan))
  for (const f of ['rows', 'columns']) {
    const separate = parseFactor(
      (await readFile(new URL('../examples/' + f + '-missing.tsv', import.meta.url), 'utf8')).trim(),
      f === 'rows' ? 'rows' : 'cols',
    )
    assert.ok(!needsOrderCheck(separate, fillFactorPlan({}, separate)))
  }
  assert.equal(needsOrderCheck(undefined, { method: 'anova' }), false)
})
test('transpose keeps observed slots, missing positions, IDs, direction, corrections and selected pairs', () => {
  for (const simple of ['none', 'rows', 'columns']) {
    const primary = fillFactorPlan(
      {
        design: 'mixedBoth',
        simple,
        ...(simple !== 'none'
          ? {
              correction: 'sidak',
              pairs: [
                [0, 1],
                [0, 2],
              ],
              shown: [[0, 1]],
              strata: [1],
              annotations: 'stars',
              widthCm: 13,
            }
          : {}),
      },
      data,
    )
    const x = swapStudy(data, primary)
    assert.deepEqual(x.factor.subjects, data.subjects)
    assert.notEqual(x.factor.cells[0][0], data.cells[0][0])
    assert.deepEqual(
      x.factor.cells,
      data.cols.map((_, j) => data.rows.map((_, i) => data.cells[i][j])),
    )
    assert.equal(x.plan.simple, { rows: 'columns', columns: 'rows', none: 'none' }[simple])
    assert.equal(x.plan.correction, primary.correction)
    assert.deepEqual(x.plan.pairs, primary.pairs)
    assert.equal(x.plan.annotations, 'none')
    assert.equal(x.plan.widthCm, undefined)
    assert.deepEqual(swapStudy(x.factor, x.plan).factor, data)
  }
})
test('fixed terms align by factor and are compared at export precision', () => {
  const run = (b) => assessOrder(data, plan, fake(csv()), swap, b)
  assert.equal(run(fake(csv(true))).status, 'same')
  const diff = run(fake(csv(true, '0.0357')))
  assert.equal(diff.status, 'different')
  assert.equal(diff.terms[0].right.value, '0.0357')
  assert.deepEqual(diff.terms[0].diff, ['P 值'])
  assert.deepEqual(diff.terms[1].diff, [])
  assert.equal(run(fake(csv(true, '0.0425', '0.77'))).status, 'different')
  assert.equal(run(fake(csv(true).replace(' = 13', ' = 14'))).status, 'different')
  for (const b of [
    fake('unknown'),
    fake(csv(true).replace('0.0425', 'unknown')),
    { ...fake(csv(true)), version: 'nosuch' },
    { ...fake(csv(true)), observations: 47 },
  ]) {
    assert.equal(run(b).status, 'unavailable')
  }
})
test('pair table checks do not silently accept different, incomplete or duplicate contrasts', () => {
  const p = fillFactorPlan(
    {
      design: 'mixedBoth',
      simple: 'rows',
      correction: 'sidak',
      pairs: [
        [0, 1],
        [0, 2],
      ],
    },
    data,
  )
  const swapped = swapStudy(data, p)
  const lines = [
    'Layer,Mean diff.,95% CI of diff.,Summary,Adjusted P Value',
    ...data.cols.flatMap((g) => [
      g + ',,,,',
      '基线 vs. 中期,1,0.5 to 1.5,*,0.03',
      '基线 vs. 末期,4,2 to 6,**,0.004',
    ]),
  ]
  const e = { ...fake(csv()), comparisons: lines.join('\n') }
  const run = (rows) => assessOrder(data, p, e, swapped, { ...fake(csv(true)), comparisons: rows.join('\n') })
  assert.equal(run(lines).comparisons, 'same')
  assert.equal(run(lines.map((s) => s.replace('0.03', '0.04'))).status, 'different')
  assert.equal(run(lines.map((s) => s.replace('0.5 to 1.5', '0.5 to 1.6'))).status, 'different')
  assert.equal(run(lines.slice(1, 4)).status, 'unavailable')
  assert.equal(run(lines.map((s) => s.replace('末期', '中期'))).status, 'unavailable')
})
const homeFor = async (t) => {
  const base = resolve(tmpdir())
  const home = await mkdtemp(join(base, 'prismlens-review-'))
  t.after(async () => {
    assert.equal(dirname(resolve(home)), base)
    assert.match(basename(home), /^prismlens-review-[a-z0-9]{6}$/i)
    await rm(home, { recursive: true, force: true })
  })
  return home
}
const outputs = async (folder, f, text) => {
  const n = f.cells[0][0].length
  const table =
    [['', ...f.cols.flatMap((c) => Array(n).fill(c))], ...f.rows.map((row, i) => [row, ...f.cells[i].flat()])]
      .map((r) => r.join(','))
      .join('\n') + '\n'
  const files = {
    'project.prism': Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.alloc(128, 9)]),
    'graph.png': Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=',
      'base64',
    ),
    'readback.csv': table,
    'version.txt': 'Prism 10.6.0',
    'results.csv': text,
  }
  for (const [name, bytes] of Object.entries(files)) await writeFile(join(folder, name), bytes)
}
test('creates only one verified check for a fresh incomplete crossover; carries it over on edits and resume', async (t) => {
  const home = await homeFor(t)
  let n = 0
  const run = async (req, text) => {
    const job = await stageNativeJob(home, { ...req, orderCheck: { status: 'same' }, transpose: 'invalid' })
    try {
      await outputs(job.folder, data, text)
      return await job.finish(async (folder) => {
        n++
        assert.equal(folder, join(job.folder, 'transpose'))
        assert.equal(await readFile(join(folder, 'sim.pzfx'), 'utf8'), buildFactorPzfx(swap.factor))
        assert.deepEqual(JSON.parse(await readFile(join(folder, 'plans.json'), 'utf8')), [swap.plan])
        await outputs(folder, swap.factor, csv(true, '0.0357'))
      })
    } finally {
      await job.release()
    }
  }
  const first = await run(request, csv())
  assert.equal(first.orderCheck.status, 'different')
  assert.equal(first.orderCheck.sourceId, first.jobId)
  const edit = { ...request, baseId: first.jobId, plan: { ...plan, scheme: 'Ocean' } }
  const revision = await run(edit, csv())
  assert.deepEqual(revision.orderCheck, first.orderCheck)
  const restored = await resumeNativeJob(home, {
    op: 'nativeResume',
    confirmed: true,
    baseId: revision.jobId,
    factor: data,
  })
  assert.deepEqual(restored.receipt.orderCheck, first.orderCheck)
  await assert.rejects(run(edit, csv(false, '0.123')), /改图/)
  assert.equal(n, 1)
})
test('damaged secondary readback or a changed original cannot receive a normal receipt', async (t) => {
  const home = await homeFor(t)
  for (const failure of ['no helper', 'readback', 'primary', 'launcher']) {
    const job = await stageNativeJob(home, request)
    try {
      await outputs(job.folder, data, csv())
      await assert.rejects(
        job.finish(
          failure === 'no helper'
            ? undefined
            : async (dir) => {
                if (failure === 'launcher') throw Error('must not leak helper logs')
                await outputs(dir, failure === 'readback' ? data : swap.factor, csv(true))
                if (failure === 'primary') await writeFile(join(job.folder, 'results.csv'), 'x')
              },
        ),
        /复核/,
      )
      await assert.rejects(readFile(join(job.folder, 'receipt.json')), { code: 'ENOENT' })
    } finally {
      await job.release()
    }
  }
})

test('show the denominator df caveat for every incomplete or unbalanced mixed model only', async () => {
  const { needsLegacyDfWarning: warn } = await import('../src/factor-order.js')
  for (const [name, mode, design] of [
    ['both', 'both', 'mixedBoth'],
    ['rows', 'rows', 'mixedRows'],
    ['columns', 'cols', 'mixedCols'],
  ]) {
    const get = async (status) =>
      parseFactor(
        (
          await readFile(new URL('../examples/' + name + '-' + status + '.tsv', import.meta.url), 'utf8')
        ).trim(),
        mode,
      )
    const incomplete = await get('missing')
    const full = await get('complete')
    assert.equal(warn(incomplete, { design }), true)
    // The complete by-column example has 6, 5 and 4 independent subjects.
    if (name === 'columns')
      assert.deepEqual(
        full.subjects.map((g) => g.length),
        [6, 5, 4],
      )
    assert.equal(warn(full, { design }), name === 'columns')
    assert.equal(warn(full, { design: 'rmBoth' }), false)
    assert.equal(warn(incomplete, { design: 'ordinary' }), false)
  }
  const differing = parseFactor(
    [
      '阶段\t组别\t结果\t编号',
      '开始\t对照\t1\ta',
      '开始\t对照\t2\tb',
      '开始\t处理\t2\tc',
      '开始\t处理\t3\td',
      '开始\t处理\t4\te',
      '之后\t对照\t1.5\ta',
      '之后\t对照\t3\tb',
      '之后\t处理\t5\tc',
      '之后\t处理\t6\td',
      '之后\t处理\t7\te',
    ].join('\n'),
    'rows',
  )
  assert.equal(warn(differing, { design: 'mixedRows' }), true)
  assert.equal(warn(differing, { design: 'rmRows' }), false)
  assert.equal(warn(undefined, plan), false)
})
