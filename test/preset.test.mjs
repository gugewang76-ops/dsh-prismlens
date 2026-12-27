import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, checkPatch, validateDesign, table, read } from '../src/model.js'
import { interpret } from '../src/intent.js'
test('Dunnett prescription requires explicit distinct scope', () => {
  const base = initial()
  const settings = { ...base, groups: read(base.matrix) }
  const after = {
    ...settings,
    ...checkPatch(base, interpret('四组独立样本，第一组为对照，Dunnett', settings).patch),
  }
  assert.equal(after.correction, 'dunnett')
  assert.deepEqual(after.pairs, [
    [0, 1],
    [0, 2],
    [0, 3],
  ])
  validateDesign(after)
  assert.throws(() => validateDesign({ ...after, alpha: 0.01 }))
  assert.throws(() => validateDesign({ ...after, pairs: [[1, 2]] }))
  assert.ok(interpret('Dunnett', { ...settings, design: 'unknown' }).questions.length)
})
test('a partly numeric first row cannot be silently discarded', () => {
  assert.throws(() => table('1,abc\n2,3'))
  assert.deepEqual(table('1,abc\n2,3', true), [
    ['1', 'abc'],
    ['2', '3'],
  ])
})
