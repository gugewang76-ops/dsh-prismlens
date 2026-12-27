import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../src/stats.js'

const groups = (...cols) => cols.map((values, i) => ({ name: 'G' + i, values }))
const sample = groups(
  [12, 14, 11, 13, 10, 15],
  [24, 23, 27, 22, 26, 25],
  [19, 23, 17, 22, 20, 21],
  [15, 18, 14, 16, 17, 19],
)
const pairs = [
  [0, 1],
  [1, 2],
  [1, 3],
  [2, 3],
]
const run = (args = {}) => analyze({ groups: sample, pairs, method: 'anova', ...args })
const close = (x, y) => assert.ok(Math.abs(x - y) <= 2e-11 * Math.abs(y), x + ' vs ' + y)

// Reference values from scipy.stats f_oneway, ttest_ind, ttest_rel and
// 2*t.sf(abs(mean1-mean2)/sqrt(MSE*(1/n1+1/n2)), N-k), independent of Prism.
test('planned four comparisons only, pooled errors and Bonferroni', () => {
  const { overall, comparisons, summary } = run()
  assert.equal(overall.stat, 'F')
  assert.deepEqual([overall.df1, overall.df2], [3, 20])
  close(overall.value, 41.85714285714282)
  close(overall.p, 8.294233446389015e-9)
  assert.deepEqual(
    comparisons.map((c) => [c.a, c.b]),
    pairs,
  )
  const diffs = [-12, 25 / 6, 8, 23 / 6]
  const adj = [4.17986031157316e-9, 0.0055870011282914255, 2.7088970221259466e-6, 0.011112773174640551]
  comparisons.forEach((c, i) => {
    close(c.diff, diffs[i])
    close(c.p, adj[i] / 4)
    close(c.adjusted, adj[i])
    assert.equal(c.significant, true)
  })
  assert.deepEqual(
    summary.map((s) => s.mean),
    [12.5, 24.5, 122 / 6, 16.5],
  )
  close(summary[0].sd, Math.sqrt(3.5))
  close(summary[0].sem, Math.sqrt(3.5 / 6))
  assert.deepEqual([summary[0].q1, summary[0].median, summary[0].q3], [11.25, 12.5, 13.75])
})

test('Holm restores selection order. Changing family or alpha affects only intended fields', () => {
  const res = run({ correction: 'holm', alpha: 0.002 })
  const cs = res.comparisons
  assert.deepEqual(
    cs.map((c) => [c.a, c.b]),
    pairs,
  )
  ;[4, 2, 3].forEach((k, i) => close(cs[i].adjusted, cs[i].p * k))
  close(cs[3].adjusted, cs[1].p * 2) // Holm cumulative maximum
  assert.deepEqual(
    cs.map((c) => c.significant),
    [true, false, true, false],
  )
  const sub = run({ pairs: [[2, 1]] })
  assert.deepEqual(sub.overall, res.overall)
  close(sub.comparisons[0].diff, -25 / 6)
  close(sub.comparisons[0].adjusted, cs[1].p)
  assert.equal(run({ pairs: [] }).comparisons.length, 0)
})

const e = [0, 1, 3, 8, 15],
  f = [4, 7, 12],
  g = [2, 4, 5, 8]
test('independent unequal sizes and explicit blanks', () => {
  const opts = {
    groups: groups(e, [...f, null], g),
    pairs: [
      [0, 1],
      [1, 2],
      [2, 0],
    ],
  }
  const { overall, comparisons, warnings } = run({ ...opts, correction: 'none' })
  close(overall.value, 0.3438136352529119)
  close(overall.p, 0.7179809108415689)
  assert.equal(warnings.length, 2)
  ;[0.5313528357163789, 0.4438168947259329, 0.8434864194901128].forEach((p, i) =>
    close(comparisons[i].adjusted, p),
  )
  assert.ok(run({ ...opts, correction: 'holm' }).comparisons.every((c) => c.adjusted === 1))
})

test('two-sided Welch, pooled Student and row-matched tests', () => {
  for (const [method, cols, t, df, p] of [
    ['welch', [e, f], -0.626149951077636, 5.823232228298054, 0.554948482504251],
    ['student', [e, f], -0.5576518714718867, 6, 0.597257074623688],
    ['paired', [e.slice(0, 4), g], -2.781517949836592, 3, 0.06890350891195707],
  ]) {
    const { overall, comparisons } = analyze({ method, groups: groups(...cols) })
    assert.equal(overall.stat, 't')
    close(overall.value, t)
    close(overall.df1, df)
    assert.equal(overall.df2, null)
    close(overall.p, p)
    close(comparisons[0].adjusted, p)
  }
  assert.equal(analyze({ method: 'welch', groups: groups(e, e) }).overall.p, 1)
})

test('descriptive mode permits singletons, never infers differences', () => {
  const out = run({ method: 'descriptive', groups: groups([null, 2]) })
  assert.equal(out.summary[0].sd, null)
  assert.equal(out.summary[0].median, 2)
  assert.deepEqual(out.comparisons, [])
  assert.equal(out.overall, null)
})

test('unsafe requests are rejected', () => {
  for (const group of [groups(e, f), groups([1, 2, null], [4, null, 6]), groups([1, 2], [4, 5])]) {
    assert.throws(() => analyze({ method: 'paired', groups: group }), /配对|标准误/)
  }
  for (const bad of [
    [
      [1, 0],
      [0, 1],
    ],
    [[3, 3]],
    [[1, 4]],
    [[NaN, 1]],
    [[1.1, 2]],
  ]) {
    assert.throws(() => run({ pairs: bad }), /比较|自身/)
  }
  for (const opts of [
    { groups: groups(e, f) },
    { groups: groups(e, f, [null]) },
    { groups: groups(e, f, [NaN, 1]) },
    { groups: groups([1, 1], [2, 2], [3, 3]) },
    { groups: [sample[0], ...sample] },
    { alpha: 0 },
    { alpha: 1 },
    { alpha: '0.05' },
    { method: 'unknown' },
    { correction: 'unknown' },
  ])
    assert.throws(() => run(opts))
})
