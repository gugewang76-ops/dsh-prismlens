// Both pasted labels and CSV exported by Prism may contain quoted commas.
// No labels in this workflow are allowed to span physical lines.
export function splitFactorLine(line, sep = ',', limit = 801) {
  const cells = []
  let quote = false,
    closed = false,
    value = ''
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quote) {
      if (c !== '"') {
        value += c
        continue
      }
      if (line[i + 1] === '"') {
        value += '"'
        i++
        continue
      }
      quote = false
      closed = true
    } else if (c === sep) {
      cells.push(value.trim())
      value = ''
      closed = false
      if (cells.length >= limit) throw Error('列数超过上限。')
    } else if (c === '"' && !closed && !value.trim()) {
      value = ''
      quote = true
    } else if (c === '"' || (closed && c.trim())) throw Error('请检查该行的引号和分隔符。')
    else value += c
  }
  if (quote) throw Error('未闭合引号。')
  cells.push(value.trim())
  return cells
}

// Serialize the validated long table as a Prism Grouped data sheet. A subcolumn
// is a replicate position. Padding only goes on the right of a shorter cell.
const xml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const decimals = (x) => {
  const [base, exp = '0'] = String(x).split('e')
  return Math.max(0, Math.min(15, (base.split('.')[1]?.length ?? 0) - Number(exp)))
}

export function buildFactorPzfx(factor) {
  const { rows, cols, cells } = factor
  const width = Math.max(...cells.flat().map((xs) => xs.length))
  const data = cols.map((name, c) => {
    const groups = cells.map((row) => row[c])
    // Subject identity is positional in Prism. Never serialize ID strings
    // or shift later observations left to fill an internal missing value.
    const places = Math.max(...groups.flat().filter(Number.isFinite).map(decimals))
    const sub = Array.from(
      { length: width },
      (_, k) =>
        '<Subcolumn>' +
        groups.map((xs) => (k >= xs.length || xs[k] === null ? '<d/>' : '<d>' + xs[k] + '</d>')).join('') +
        '</Subcolumn>',
    )
    return (
      '<YColumn Width="110" Decimals="' +
      places +
      '" Subcolumns="' +
      width +
      '"><Title>' +
      xml(name) +
      '</Title>' +
      sub.join('') +
      '</YColumn>'
    )
  })
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<GraphPadPrismFile xmlns="http://graphpad.com/prism/Prism.htm" PrismXMLVersion="5.00">',
    '<TableSequence Selected="1"><Ref ID="Table0" /></TableSequence>',
    '<Table ID="Table0" XFormat="none" YFormat="replicates" TableType="TwoWay" Replicates="' +
      width +
      '"><Title>PrismLens</Title>',
    '<RowTitlesColumn Width="110"><Subcolumn>' +
      rows.map((row) => '<d>' + xml(row) + '</d>').join('') +
      '</Subcolumn></RowTitlesColumn>',
    ...data,
    '</Table>',
    '</GraphPadPrismFile>',
    '',
  ].join('\r\n')
}

// Prism 10.6 exports each column heading once for every replicate, preceded
// by a blank corner cell. Verify the rectangular padding and order exactly.
export function verifyFactorReadback(csv, factor) {
  const { rows, cols, cells } = factor
  const width = Math.max(...cells.flat().map((xs) => xs.length))
  const lines = csv
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n+$/, '')
    .split('\n')
  if (lines.length !== rows.length + 1) throw Error('Prism 回读行数不符。')
  const titles = splitFactorLine(lines[0])
  const expected = ['', ...cols.flatMap((name) => Array(width).fill(name))]
  if (titles.length !== expected.length || titles.some((name, i) => name !== expected[i]))
    throw Error('Prism 回读列水平名、顺序或子列数量不符。')
  let n = 0
  for (let r = 0; r < rows.length; r++) {
    const fields = splitFactorLine(lines[r + 1])
    if (fields.length !== expected.length || fields[0] !== rows[r]) throw Error('Prism 回读行名或列数不符。')
    for (let c = 0; c < cols.length; c++) {
      const xs = cells[r][c]
      for (let k = 0; k < width; k++) {
        const raw = fields[1 + c * width + k]
        const missing = k >= xs.length || xs[k] === null
        if (missing && raw === '') continue
        if (
          missing ||
          !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/u.test(raw) ||
          Number(raw) !== xs[k] ||
          (xs[k] === 0 && /[1-9]/.test(raw.split(/[eE]/)[0]))
        )
          throw Error('Prism 回读值、精度或空格位置不符。')
        n++
      }
    }
  }
  return n
}
