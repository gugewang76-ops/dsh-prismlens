// The check runs on a second, local Prism project with the *same* subjects
// and numeric slots. Never choose a result based on the size of its P value.
import { validateFactor, fillFactorPlan, validateFactorPlan, comparisonCounts } from './factor-plan.js'
import { comparisonDetails, termDetails } from './factor-results.js'

export function needsOrderCheck(data, plan) {
  return !!(
    plan?.design === 'mixedBoth' &&
    data?.matching === 'both' &&
    data.cells.some((row) => row.some((cell) => cell.includes(null)))
  )
}

export function swapStudy(data, plan) {
  const f = validateFactor(data)
  const p = validateFactorPlan(plan, f)
  if (!needsOrderCheck(f, p)) throw Error('仅含缺测的行列双向重复混合效应模型需要此复核。')
  const factor = validateFactor({
    rowTitle: f.colTitle,
    colTitle: f.rowTitle,
    yTitle: f.yTitle,
    rows: [...f.cols],
    cols: [...f.rows],
    matching: 'both',
    subjects: f.subjects.map((group) => [...group]),
    cells: f.cols.map((_, j) => f.rows.map((_, i) => [...f.cells[i][j]])),
  })
  const options = {
    design: 'mixedBoth',
    simple: p.simple === 'none' ? 'none' : p.simple === 'rows' ? 'columns' : 'rows',
    correction: p.correction,
    pairs: p.pairs.map((pair) => [...pair]),
    chart: 'groupedBar',
    annotations: 'none',
    title: '行列互换复核',
  }
  return { factor, plan: validateFactorPlan(fillFactorPlan(options, factor), factor) }
}

const missingOrderCheck = () => ({ status: 'unavailable', terms: [], comparisons: 'unknown', count: 0 })
export function assessOrder(data, plan, primary, swapped, reverse) {
  // Compare only fields actually exported by Prism. Present conclusions at
  // export precision, never treating "<0.0001" as an exact numeric value.
  const a = termDetails(primary.results, data)
  const b = termDetails(reverse.results, swapped.factor)
  const tested = comparisonCounts(data, plan).tested
  if (
    !needsOrderCheck(data, plan) ||
    a.length !== 3 ||
    b.length !== 3 ||
    primary.observations !== reverse.observations ||
    primary.version !== reverse.version ||
    ![primary, reverse].every((x) => /^Mixed-effects model \(REML\),/im.test(x.results))
  )
    return missingOrderCheck()
  const terms = a.map((left, i) => {
    const right = b[[0, 2, 1][i]]
    if (left.label !== right.label) return null
    const diff = []
    if (left.value !== right.value) diff.push('P 值')
    if (left.statistic !== right.statistic) diff.push('F 或自由度')
    if (left.epsilon !== right.epsilon) diff.push('ε')
    return { left, right, diff }
  })
  if (terms.includes(null)) return missingOrderCheck()
  let comparisons = 'none'
  if (tested) {
    const before = comparisonDetails(primary.comparisons, data, plan)
    const after = comparisonDetails(reverse.comparisons, swapped.factor, swapped.plan)
    const canonical = (rows) =>
      rows.map((t) => JSON.stringify([t.label, t.diff, t.value, t.interval, t.tag])).sort()
    const complete = (rows) =>
      rows.length === tested &&
      rows.every((t) => t.label && t.diff && t.value && t.interval && t.tag) &&
      new Set(rows.map((t) => t.label)).size === rows.length
    comparisons =
      !complete(before) || !complete(after)
        ? 'unknown'
        : JSON.stringify(canonical(before)) === JSON.stringify(canonical(after))
          ? 'same'
          : 'different'
  }
  const discrepancy = terms.some((t) => t.diff.length > 0) || comparisons === 'different'
  return {
    status: discrepancy ? 'different' : comparisons === 'unknown' ? 'unavailable' : 'same',
    terms,
    comparisons,
    count: tested,
  }
}

// The Prism 10.6 host uses the earlier denominator degrees-of-freedom
// approximation. Matching the transposed export cannot validate that method.
// https://www.graphpad.com/updates/prism-11-2-0-release-notes
export function needsLegacyDfWarning(data, plan) {
  if (!data?.subjects || !['mixedRows', 'mixedCols', 'mixedBoth'].includes(plan?.design)) return false
  return (
    data.subjects.some((group) => group.length !== data.subjects[0].length) ||
    data.cells.some((row) => row.some((values) => values.includes(null)))
  )
}
