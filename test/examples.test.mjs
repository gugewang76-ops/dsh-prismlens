import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseFactor, proposeFactorLocal, comparisonCounts } from '../src/factor-plan.js'
const read = (relative) =>
  readFileSync(new URL('../' + relative, import.meta.url), 'utf8').replaceAll('\r', '')
const guide = read('docs/EXAMPLES.md')
const blocks = guide.split(/^## /m).slice(1)
test('All seven documented examples are packaged, and each version states its scope', () => {
  assert.equal(blocks.length, 7)
  assert.equal((guide.match(/^> /gm) || []).length, 16)
  assert.ok(JSON.parse(read('package.json')).files.includes('examples/*.tsv'))
})
for (const block of blocks) {
  const [file, count] = block.match(/\(\.\.\/examples\/([\w-]+\.tsv)\).*?(\d+) 个有效读数/).slice(1)
  test('Reproduce guide from source, including pair counts and pairing direction: ' + file, () => {
    const mode = file.startsWith('both') ? 'both' : file.startsWith('columns') ? 'cols' : 'rows'
    const data = parseFactor(read('examples/' + file), mode)
    assert.equal(data.cells.flat(2).filter(Number.isFinite).length, +count)
    let p = null
    for (const item of block.matchAll(/^> ([^\n]+)\n\n第 (\d+) 版检验 (\d+) 对，(.+)$/gm)) {
      const out = proposeFactorLocal(item[1], data, p)
      assert.ok(out.plan, out.questions.join(' '))
      if (p)
        for (const k of ['method', 'design', 'simple', 'correction', 'pairs'])
          assert.deepEqual(out.plan[k], p[k])
      p = out.plan
      const display = item[4].match(/标注 (\d+) 对/)
      assert.deepEqual(comparisonCounts(data, p), {
        tested: Number(item[3]),
        selected: display ? Number(display[1]) : 0,
      })
    }
    assert.equal(
      p.design,
      file === 'independent.tsv'
        ? 'ordinary'
        : (file.includes('missing') ? 'mixed' : 'rm') + { both: 'Both', rows: 'Rows', cols: 'Cols' }[mode],
    )
  })
}
import { read as groupsFrom, initial } from '../src/model.js'
import { proposeNativeLocal } from '../src/native-intent.mjs'
test('README instructions preserve all planned contrasts on graph edits', () => {
  const texts = [...read('README.md').matchAll(/^\s*> ([^\n]+)/gm)].map((m) => m[1].trim())
  assert.equal(texts.length, 4)
  const rows =
    '时间\t处理\t响应\t受试者ID\n' +
    ['基线', '随访一', '随访二']
      .flatMap((r, i) =>
        ['条件甲', '条件乙'].flatMap((c, j) =>
          [1, 2, 3, 4, 5].map((k) => [r, c, 10 + i * j + k + ((k * i) % 3), j + 's' + k].join('\t')),
        ),
      )
      .join('\n')
  const factor = parseFactor(rows, 'rows')

  const proposal = proposeFactorLocal(texts[0], factor)
  const update = proposeFactorLocal(texts[1], factor, proposal.plan)
  for (const { plan: p } of [proposal, update]) {
    assert.equal(p.design, 'rmRows')
    assert.deepEqual(comparisonCounts(factor, p), { tested: 4, selected: 2 })
    assert.deepEqual(p.shown, [[0, 2]])
  }
  assert.deepEqual(update.plan.colors, ['#2878B5', '#D43F3A'])
  const groups = groupsFrom(initial().matrix)
  const a = proposeNativeLocal(texts[2], groups).plan
  const b = proposeNativeLocal(texts[3], groups, a).plan
  assert.equal(a.pairs.length, 4)
  assert.equal(a.correction, 'bonferroni')
  assert.deepEqual(b.pairs, a.pairs)
  assert.deepEqual(b.shown, [[2, 3]])
  assert.equal(b.chart, 'bar')
  assert.equal(b.yTitle, '净读数')
})
