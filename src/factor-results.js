import { splitFactorLine } from './factor-prism.js'

// Extract only explicitly labeled Prism cells. Never infer P from stars or
// transpose the factors to accommodate an unfamiliar export.
const csvRows = (csv) =>
  csv
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => splitFactorLine(line))
const probability = (s) => {
  if (typeof s !== 'string') return false
  const m = /^[<>≤≥=]?\s*((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)$/i.exec(s)
  return !!m && Number(m[1]) >= 0 && Number(m[1]) <= 1
}
export function terms(csv, f) {
  try {
    const rows = csvRows(csv)
    const i = rows.findIndex((r) => /^(?:source of variation|fixed effects \(type III\))$/i.test(r[0]))
    if (i < 0) return []
    const col = rows[i].findIndex((s) => /^p\s*value$/i.test(s))
    if (col < 1) return []
    const interaction = f.rowTitle + ' x ' + f.colTitle
    const labels = [
      [
        rows.slice(i + 1, i + 4).some((row) => row[0] === interaction) ? interaction : 'Interaction',
        '交互作用',
      ],
      [f.rowTitle, f.rowTitle + ' 主效应'],
      [f.colTitle, f.colTitle + ' 主效应'],
    ]
    if (new Set(labels.map(([field]) => field.toLowerCase())).size !== 3) return []
    const result = []
    for (const [field, label] of labels) {
      const found = rows.slice(i + 1, i + 4).find((r) => r[0].toLowerCase() === field.toLowerCase())
      if (!found || !probability(found[col])) return []
      result.push([label, found[col]])
    }
    return result
  } catch {
    return []
  }
}
export function comparisonRows(csv, f, p) {
  if (!csv || p.simple === 'none') return []
  try {
    const rows = csvRows(csv)
    const i = rows.findIndex((row) => row.some((s) => /^adjusted p value$/i.test(s)))
    if (i < 0) return []
    const pCol = rows[i].findIndex((s) => /^adjusted p value$/i.test(s))
    const diffCol = rows[i].findIndex((s) => /^((?:predicted )?\(ls\) )?mean diff\.?$/i.test(s))
    if (pCol < 1 || diffCol < 1) return []
    const output = []
    let header = ''
    for (const row of rows.slice(i + 1)) {
      if (!row[0]) continue
      if (/^test details$/i.test(row[0])) break
      if (!row.slice(1).some(Boolean)) {
        header = row[0]
        continue
      }
      if (!probability(row[pCol])) return []
      output.push([[header, row[0]].filter(Boolean).join(' · '), row[diffCol], row[pCol]])
    }
    const strata = p.simple === 'columns' ? f.rows.length : f.cols.length
    const levels = p.simple === 'columns' ? f.cols.length : f.rows.length
    const n = p.pairs.length || (levels * (levels - 1)) / 2
    return output.length === strata * n ? output : []
  } catch {
    return []
  }
}
// Prism can emit an unquoted comma between DFn and DFd. Match the F
// expression as printed instead of assuming all fields remain at fixed
// CSV indices. Keep the P cells in the verified order used by terms().
export function termDetails(csv, f) {
  const summary = terms(csv, f)
  if (!summary.length) return []
  try {
    const rows = csvRows(csv)
    const labels = [f.rowTitle + ' x ' + f.colTitle, f.rowTitle, f.colTitle]
    const start = rows.findIndex(
      (r) =>
        /^(?:anova table|fixed effects \(type III\))$/i.test(r[0]) && /F\s*\(DFn,\s*DFd\)/i.test(r.join(',')),
    )
    const p = rows.findIndex((r) => /^(?:source of variation|fixed effects \(type III\))$/i.test(r[0]))
    if (start < 0 || p < 0) return []
    const s = rows.slice(p + 1, p + 4)
    if (!s.some((r) => r[0] === labels[0])) labels[0] = 'Interaction'
    const eps = /epsilon/i.test(rows[p].at(-1))
    const tests = rows.slice(start + 1, start + 4)
    return summary.map(([label, value], i) => {
      const row = tests.find((r) => r[0] === labels[i])
      const stat = row
        ?.slice(1)
        .join(',')
        .match(
          /(?:^|,)F\s*\(\s*\d+(?:\.\d+)?\s*,\s*\d+(?:\.\d+)?\s*\)\s*=\s*(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?(?=,|$)/i,
        )
      const epsilon = eps ? s.find((r) => r[0] === labels[i])?.at(-1) : ''
      if (!stat || (epsilon && !probability(epsilon))) throw Error('unrecognized term layout')
      return {
        label,
        value,
        statistic: stat[0].replace(/^,/, '').replace(/,\s*/, ', '),
        epsilon: epsilon ?? '',
      }
    })
  } catch {
    return []
  }
}

export function comparisonDetails(csv, f, p) {
  const summary = comparisonRows(csv, f, p)
  if (!summary.length) return []
  try {
    const rows = csvRows(csv)
    const start = rows.findIndex((row) => row.some((v) => /^adjusted p value$/i.test(v)))
    const header = rows[start]
    const ci = header.findIndex((s) => /^95(?:\.0+)?%\s+CI of (?:.* )?diff\.?$/i.test(s))
    const stars = header.findIndex((s) => /^summary$/i.test(s))
    const prob = header.findIndex((s) => /^adjusted p value$/i.test(s))
    if (start < 0 || prob < 0 || (ci < 0 && stars < 0)) return []
    const output = []
    for (const row of rows.slice(start + 1)) {
      if (/^test details$/i.test(row[0])) break
      if (!row[0] || !row.slice(1).some(Boolean)) continue
      const [label, diff, value] = summary[output.length] ?? []
      if (!value || row[prob] !== value) return []
      const tag = stars >= 0 ? row[stars] : ''
      if (tag && !/^(?:ns|\*{1,4})$/i.test(tag)) return []
      output.push({ label, diff, value, interval: ci >= 0 ? row[ci] : '', tag })
    }
    return output.length === summary.length ? output : []
  } catch {
    return []
  }
}

export function varianceNotes(csv) {
  try {
    const rows = csvRows(csv)
    const i = rows.findIndex((row) => /^random effects$/i.test(row[0]))
    if (i < 0) return []
    const col = rows[i].findIndex((x) => /^variance$/i.test(x))
    if (col < 1) return []
    const effects = []
    for (const r of rows.slice(i + 1)) {
      if (!r[0] || !/^(subject(?:\s+x\s+.+)?|residual)$/i.test(r[0])) break
      if (/^0(?:\.0+)?$/.test(r[col])) effects.push(r[0])
    }
    return effects
  } catch {
    return []
  }
}
