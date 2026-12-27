// Local supplement only. Prism computes the full two-way ANOVA and native
// pairwise comparisons. These extra tests compare *all* means within a
// stratum, using the error term of the full interaction model.
import { fTail } from './stats.js'
import { validateFactor, validateFactorPlan } from './factor-plan.js'

const sum = (values) => values.reduce((a, b) => a + b, 0)

function moments(xs) {
  // Center each cell before summing to avoid subtracting large squared totals.
  const origin = xs[0]
  const offsets = xs.map((x) => x - origin)
  const delta = sum(offsets) / xs.length
  return { n: xs.length, origin, delta, ss: sum(offsets.map((x) => (x - delta) ** 2)) }
}

export function factorOmnibus(input, plan) {
  // The pooled independent-cell error term is invalid for matched data.
  if (input?.subjects || (plan?.design ?? 'ordinary') !== 'ordinary') return null
  // A padded replicate slot is missing, never zero. A whole missing cell
  // cannot be analyzed in this full model and is rejected by validation.
  const factor = validateFactor({
    ...input,
    cells: input.cells.map((row) => row.map((xs) => Array.from(xs).filter((x) => x !== null))),
  })
  const { simple } = validateFactorPlan(plan, factor)
  if (simple === 'none') return null
  const byRow = simple === 'columns'
  const by = byRow ? factor.rowTitle : factor.colTitle
  const compared = byRow ? factor.colTitle : factor.rowTitle
  const labels = byRow ? factor.rows : factor.cols
  const model = factor.cells.map((row) => row.map(moments))
  const dfError = sum(model.flat().map((x) => x.n - 1))
  const mse = sum(model.flat().map((x) => x.ss)) / dfError
  const summary = { source: 'local', correction: 'holm', simple, by, compared, mse, dfError, tests: [] }
  if (!(mse > 0) || !Number.isFinite(mse))
    return { ...summary, warning: '模型残差均方为零或无效，无法计算层内总体检验。' }
  const tests = labels.map((level, i) => {
    const layer = byRow ? model[i] : model.map((row) => row[i])
    const offset = layer[0].origin
    const means = layer.map((cell) => cell.origin - offset + cell.delta)
    const average = sum(layer.map((cell, j) => cell.n * means[j])) / sum(layer.map((cell) => cell.n))
    const between = sum(layer.map((cell, j) => cell.n * (means[j] - average) ** 2))
    const df1 = layer.length - 1
    const f = between / df1 / mse
    const p = fTail(f, df1, dfError)
    return { level, f, df1, df2: dfError, p }
  })
  // Sort a copy to leave the first-seen stratum ordering intact in the panel.
  let previous = 0
  const ordered = [...tests].sort((a, b) => a.p - b.p)
  ordered.forEach((t, rank) => {
    previous = Math.min(1, Math.max(previous, (ordered.length - rank) * t.p))
    t.adjusted = previous
  })
  return { ...summary, tests }
}
