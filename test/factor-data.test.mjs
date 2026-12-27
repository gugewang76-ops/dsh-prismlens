// Disposable in-process fixtures. No Prism, model or user data required.
import test from 'node:test'
import assert from 'node:assert/strict'
import { join, resolve, dirname, basename } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { parseFactor, validateFactor, validateFactorMeta } from '../src/factor-data.js'
import { fillFactorPlan } from '../src/factor-plan.js'
import { buildFactorPzfx, verifyFactorReadback } from '../src/factor-prism.js'
import { compileNativeRequest, stageNativeJob, resumeNativeJob } from '../src/native-audit.js'
import { factorOmnibus } from '../src/factor-omnibus.js'

const raw = [
  '时间,组别,响应,受试者ID',
  'T0,A,1,A01',
  'T0,A,0,A02',
  'T0,A,3,A03',
  'T0,B,5,B01',
  'T0,B,6,B02',
  'T1,B,9,B02',
  'T1,A,6,A03',
  'T1,A,,A02',
  'T1,B,8,B01',
  'T1,A,4,A01',
  'T2,A,9,A03',
  'T2,A,8,A02',
  'T2,B,11,B01',
  'T2,B,12,B02',
].join('\n')
const csv = ',A,A,A,B,B,B\nT0,1,0,3,5,6,\nT1,4,,6,8,9,\nT2,,8,9,11,12,\n'
const fullCsv = csv.replace('4,,6', '4,5,6').replace('T2,,8', 'T2,7,8')
const mixed = parseFactor(raw)
const complete = parseFactor(raw.replace('T1,A,,', 'T1,A,5,') + '\nT2,A,7,A01')
const meta = {
  rowTitle: '时间',
  colTitle: '组别',
  yTitle: '响应',
  rows: ['T0', 'T1', 'T2'],
  cols: ['A', 'B'],
  counts: [
    [3, 2],
    [2, 2],
    [2, 2],
  ],
  subjectCounts: [3, 2],
}

test('a fourth column matches subjects by ID regardless of record order, blank or absent visit', () => {
  for (const sep of [',', '\t', ';']) {
    const factor = parseFactor(raw.replaceAll(',', sep))
    assert.deepEqual(factor.subjects, [
      ['A01', 'A02', 'A03'],
      ['B01', 'B02'],
    ])
    assert.deepEqual(factor.cells, [
      [
        [1, 0, 3],
        [5, 6],
      ],
      [
        [4, null, 6],
        [8, 9],
      ],
      [
        [null, 8, 9],
        [11, 12],
      ],
    ])
    assert.deepEqual(validateFactor(factor), mixed)
  }
  assert.deepEqual(parseFactor(raw.replaceAll('A01', '"subject, a"')).cells, mixed.cells)
  assert.deepEqual(complete.cells[2][0], [7, 8, 9])
  const late = parseFactor(raw + '\nT1,A,10,A04\nT2,A,12,A04')
  assert.deepEqual(
    late.cells.map((row) => row[0][3]),
    [null, 10, 12],
  )
})

test('reject duplicate measures, cross-group IDs, incomplete subject counts and malformed records', () => {
  const invalid = [
    raw + '\nT1,A,7,A02', // an explicit blank is a record, too
    raw + '\nT2,B,7,A01',
    raw + '\nT2,B,7,Ａ01',
    raw.replace('T1,A,4,A01', 'T1,A,4,a01'),
    raw.replace('T1,A,4,A01', 'T1,A,4,'),
    raw.replace('T1,A,4,A01', 'T1,A,4'),
    raw.replace('T1,A,4,A01', 'T1,A,NA,A01'),
    raw.replace('T0,A,1,A01', 'T0,A,,A01'),
    raw.replace('T2,B,11,B01', 'T2,B,,B01'),
    raw.replace('时间,组别,响应,受试者ID', '时间,组别,响应,时间'),
  ]
  for (const text of invalid)
    assert.throws(
      () => parseFactor(text),
      (error) => !/[AB]0[1-3]/.test(error.message),
    )
  for (const change of [
    {
      subjects: [
        ['A01', 'A01', 'A03'],
        ['B01', 'B02'],
      ],
    },
    {
      subjects: [
        ['A01', 'A02', 'A03'],
        ['A01', 'B02'],
      ],
    },
    {
      subjects: [
        ['A01', 'A02'],
        ['B01', 'B02'],
      ],
    },
    { subjects: [[], []] },
    { subjects: null },
    { subjectCounts: [3, 2] },
  ])
    assert.throws(() => validateFactor({ ...mixed, ...change }))
  const bad = structuredClone(mixed)
  bad.cells[0][0][0] = null
  assert.throws(() => validateFactor(bad), /每名受试者/)
})

test('aggregate metadata carries no ID, preserves missing counts and rejects infeasible totals', () => {
  const placeholder = validateFactorMeta(meta)
  assert.deepEqual(
    placeholder.subjects.map((group) => group.length),
    [3, 2],
  )
  assert.doesNotMatch(JSON.stringify(placeholder), /[AB]0[1-3]/)
  assert.deepEqual(
    placeholder.cells.map((row) => row.map((cell) => cell.filter((x) => x === 0).length)),
    meta.counts,
  )
  assert.deepEqual(validateFactor(placeholder), placeholder)
  for (const bad of [
    { subjectCounts: [4, 2] }, // 7 visits cannot cover 4 subjects twice
    { subjectCounts: [2, 2] },
    { subjectCounts: [3] },
    { subjectCounts: [3, 2.1] },
    { subjectCounts: [3, 1e9] },
    { subjects: mixed.subjects },
    { cells: mixed.cells },
  ])
    assert.throws(() => validateFactorMeta({ ...meta, ...bad }))
})

test('PZFX and readback preserve subcolumn alignment, structural padding, internal missingness and zero', () => {
  const xml = buildFactorPzfx(mixed)
  assert.doesNotMatch(xml, /null|[AB]0[1-3]/)
  assert.ok(xml.includes('<Subcolumn><d>0</d><d/><d>8</d></Subcolumn>'))
  assert.ok(xml.includes('<Subcolumn><d/><d/><d/></Subcolumn>'))
  assert.equal(verifyFactorReadback(csv, mixed), 13)
  assert.equal(verifyFactorReadback(fullCsv, complete), 15)
  for (const wrong of [
    csv.replace('4,,6', '4,6,'),
    csv.replace('4,,6', '4,0,6'),
    csv.replace('1,0,3', '1,,3'),
    csv.replace('8,9,\n', '8,9,0\n'),
  ])
    assert.throws(() => verifyFactorReadback(wrong, mixed))
})

test('8 by 8 matched table with 100 subjects per column round-trips at the documented limit', () => {
  const lines = ['Visit\tGroup\tResponse\tSubject']
  const headers = ['']
  const readback = []
  for (let r = 0; r < 8; r++) {
    const fields = ['T' + r]
    for (let c = 0; c < 8; c++) {
      for (let j = 0; j < 100; j++) {
        if (!r) headers.push('G' + c)
        const k = r % 2 ? 99 - j : j
        lines.push(['T' + r, 'G' + c, 100 * c + k + r, c + '-' + k].join('\t'))
        fields.push(100 * c + j + r)
      }
    }
    readback.push(fields.join(','))
  }
  const data = parseFactor(lines.join('\n'))
  assert.equal(verifyFactorReadback([headers.join(','), ...readback].join('\n'), data), 6400)
  assert.throws(() => parseFactor([...lines, 'T0\tG0\t1\t0-100'].join('\n')))
})

const request = (factor, design, simple = 'columns') => ({
  op: 'nativeTest',
  confirmed: true,
  factor,
  plan: fillFactorPlan({ design, simple }, factor),
})

test('host gates repeated designs and never computes local independent-cell F for matched data', () => {
  for (const [factor, design] of [
    [mixed, 'mixedRows'],
    [complete, 'rmRows'],
  ]) {
    const req = request(factor, design)
    assert.equal(compileNativeRequest(req).plan.design, design)
    assert.equal(factorOmnibus(factor, req.plan), null)
  }
  for (const design of ['ordinary', 'rmRows', 'unknown'])
    assert.throws(() => compileNativeRequest(request(mixed, design)))
  const { subjects, ...ordinary } = complete
  assert.throws(() => compileNativeRequest(request(ordinary, 'mixedRows')))
  const legacy = request(ordinary, 'ordinary')
  delete legacy.plan.design
  assert.equal(compileNativeRequest(legacy).plan.design ?? 'ordinary', 'ordinary')
})

test('signed revisions bind IDs and design without writing real IDs to any staged artifact', async (t) => {
  const temp = resolve(tmpdir())
  const home = await mkdtemp(join(temp, 'prismlens-subject-'))
  t.after(async () => {
    assert.equal(dirname(resolve(home)), temp)
    assert.match(basename(home), /^prismlens-subject-[a-zA-Z0-9_-]{6}$/)
    await rm(home, { recursive: true, force: true })
  })
  async function run(req, csv) {
    const job = await stageNativeJob(home, req)
    try {
      const files = {
        'project.prism': Buffer.concat([Buffer.from('504b0304', 'hex'), Buffer.alloc(128, 9)]),
        'version.txt': 'Prism 10.6 Win',
        'graph.png': Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=',
          'base64',
        ),
        'results.csv': 'Interaction,F',
        'readback.csv': csv,
        'comparisons.csv': 'Adjusted P,0.05',
      }
      for (const [name, bytes] of Object.entries(files)) await writeFile(join(job.folder, name), bytes)
      const result = await job.finish()
      for (const name of await readdir(job.folder))
        assert.doesNotMatch(await readFile(join(job.folder, name), 'utf8'), /[AB]0[1-3]/)
      return result
    } finally {
      await job.release()
    }
  }
  const req = request(mixed, 'mixedRows')
  const first = await run(req, csv)
  assert.equal(first.observations, 13)
  assert.ok(!Object.hasOwn(first, 'simpleTests'))
  const edit = { ...req, baseId: first.jobId, plan: { ...req.plan, title: '纵向变化' } }
  assert.equal((await run(edit, csv)).reused, true)
  const changed = structuredClone(edit)
  changed.factor.subjects[0][0] = 'renamed'
  await assert.rejects(stageNativeJob(home, changed), /变化/)
  const resume = { op: 'nativeResume', confirmed: true, baseId: first.jobId, factor: mixed }
  assert.equal((await resumeNativeJob(home, resume)).plan.design, 'mixedRows')
  await assert.rejects(resumeNativeJob(home, { ...resume, factor: changed.factor }), /变化/)
  const repeated = await run(request(complete, 'rmRows'), fullCsv)
  assert.equal(repeated.observations, 15)
  assert.ok(!Object.hasOwn(repeated, 'simpleTests'))
  await assert.rejects(
    stageNativeJob(home, {
      ...request(complete, 'mixedRows'),
      baseId: repeated.jobId,
    }),
    /变化|设计|模型/,
  )
})
