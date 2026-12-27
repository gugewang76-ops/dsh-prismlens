import test from 'node:test'
import assert from 'node:assert/strict'
import { factorOmnibus } from '../src/factor-omnibus.js'
import { fillFactorPlan } from '../src/factor-plan.js'

function evaluate(cells, simple = 'columns', changes = {}) {
  const data = {
    rowTitle: '时间',
    colTitle: '组别',
    yTitle: '响应',
    rows: cells.map((_, i) => 'R' + i),
    cols: cells[0].map((_, i) => 'C' + i),
    cells,
  }
  return factorOmnibus(data, fillFactorPlan({ simple, ...changes }, data))
}
function close(actual, expected) {
  assert.ok(
    Math.abs(actual - expected) <= Math.max(1e-15, Math.abs(expected) * 1e-10),
    actual + ' vs ' + expected,
  )
}
function verify(result, ref) {
  assert.equal(result.source, 'local')
  assert.equal(result.correction, 'holm')
  assert.equal(result.tests.length, ref.length)
  result.tests.forEach((t, i) => {
    assert.equal(t.df2, result.dfError)
    close(t.f, ref[i][0])
    close(t.p, ref[i][1])
    close(t.adjusted, ref[i][2])
  })
}

// F survival probabilities independently generated with scipy.stats.f.sf.
// A hand calculation for these four cells gives SSE=8 and dfE=4.
const basic = [
  [
    [0, 2],
    [1, 3],
  ],
  [
    [2, 4],
    [5, 7],
  ],
]
test('two-level simple effects use full-model pooled residual and Holm across strata', () => {
  const result = evaluate(basic)
  assert.equal(result.dfError, 4)
  assert.equal(result.mse, 2)
  assert.equal(result.by, '时间')
  assert.equal(result.compared, '组别')
  assert.deepEqual(
    result.tests.map((t) => t.level),
    ['R0', 'R1'],
  )
  assert.ok(result.tests.every((t) => t.df1 === 1))
  verify(result, [
    [0.5, 0.5185185185185183, 0.5185185185185183],
    [4.5, 0.10119150721829545, 0.2023830144365909],
  ])
  const shifted = basic.map((row) => row.map((xs) => xs.map((x) => x + 1e12)))
  assert.deepEqual(evaluate(shifted), result)
})

test('actual 2 x 3 simulation, both directions, independent of pairwise correction', () => {
  const cells = [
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
  ]
  const across = evaluate(cells)
  assert.equal(across.dfError, 12)
  close(across.mse, 35 / 18)
  assert.equal(across.tests[0].df1, 2)
  verify(across, [
    [3.4857142857142853, 0.0640453002760014, 0.0640453002760014],
    [12.74285714285714, 0.0010761993667094715, 0.002152398733418943],
  ])
  assert.deepEqual(evaluate(cells, 'columns', { correction: 'bonferroni' }), across)
  const down = evaluate(cells, 'rows')
  assert.equal(down.by, '组别')
  assert.deepEqual(
    down.tests.map((t) => t.level),
    ['C0', 'C1', 'C2'],
  )
  verify(down, [
    [6.942857142857143, 0.02177660906026774, 0.02177660906026774],
    [10.37142857142857, 0.007348067615291915, 0.01469613523058383],
    [24.771428571428565, 0.0003214188949260242, 0.0009642566847780726],
  ])
})

test('unequal replicates are weighted, optional padding omitted, Holm P is monotone in ranked order', () => {
  const cells = [
    [
      [1, 2, null],
      [4, 5, 6],
      [6, 7, 9, 10],
    ],
    [
      [1, 2, 6],
      [1, null, 2],
      [6, 8],
    ],
  ]
  const r = evaluate(cells)
  assert.equal(r.dfError, 10)
  close(r.mse, 2.9)
  verify(r, [
    [9.952107279693486, 0.004181556793429732, 0.008363113586859464],
    [5.677339901477833, 0.02251825228649092, 0.02251825228649092],
  ])
  verify(evaluate(cells, 'rows'), [
    [0.9310344827586208, 0.35734828774066296, 0.7146965754813259],
    [5.068965517241379, 0.04806232094770734, 0.14418696284312202],
    [0.4597701149425288, 0.5131148506357852, 0.7146965754813259],
  ])
})

test('no implicit tests, no invented residual, no unsupported model', () => {
  assert.equal(evaluate(basic, 'none'), null)
  assert.throws(() => evaluate(basic, 'columns', { method: 'anova' }))
  assert.throws(() => evaluate(basic, 'columns', { correction: 'tukey' }))
  assert.throws(() =>
    evaluate([
      [
        [1, 2],
        [null, null],
      ],
      [
        [2, 4],
        [5, 7],
      ],
    ]),
  )
  const zero = evaluate([
    [
      [1, 1],
      [2, 2],
    ],
    [
      [3, 3],
      [4, 4],
    ],
  ])
  assert.deepEqual(zero.tests, [])
  assert.match(zero.warning, /残差/)
  const equal = evaluate([
    [
      [1, 3],
      [2, 2],
    ],
    [
      [1, 2],
      [2, 3],
    ],
  ])
  assert.equal(equal.tests[0].f, 0)
  assert.equal(equal.tests[0].adjusted, 1)
})
