// Shared by the offline UI and the DSH host. The host regenerates all commands.
const line = '\r\n'
const xml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const script = (value) => '"' + value.replaceAll('%', '%%') + '"'

function label(value, field, inScript = false) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 120 ||
    /[\u0000-\u001f\u007f-\u009f\u2028\u2029\ud800-\udfff\ufffe\uffff]/u.test(value)
  ) {
    throw new Error(field + '须为 1–120 个字符的单行文字。')
  }
  if (inScript && /["\\“”]/u.test(value)) throw new Error(field + '请勿使用双引号或反斜杠。')
  return value.trim()
}

function column(group) {
  let decimals = 0
  const rows = group.values.map((value) => {
    if (value === null) return '<d/>'
    const [mantissa, exponent = '0'] = String(value).split('e')
    const places = (mantissa.split('.')[1]?.length ?? 0) - Number(exponent)
    decimals = Math.max(decimals, Math.min(places, 15))
    return '<d>' + value + '</d>'
  })
  return (
    '<YColumn Width="110" Decimals="' +
    decimals +
    '" Subcolumns="1"><Title>' +
    xml(group.name) +
    '</Title><Subcolumn>' +
    rows.join('') +
    '</Subcolumn></YColumn>'
  )
}

export function buildFiles(spec) {
  const { groups, method, correction, alpha, pairs = [], yMax = null } = spec ?? {}
  const preset = spec?.preset === true
  const reuse = spec?.reuse === true
  if (
    preset &&
    (reuse ||
      method !== 'anova' ||
      spec.design !== 'independent' ||
      alpha !== 0.05 ||
      groups?.length !== 4 ||
      correction !== 'dunnett' ||
      JSON.stringify(pairs) !== '[[0,1],[0,2],[0,3]]')
  )
    throw Error('本机示例仅支持四组普通 ANOVA、第一组对照的三对 Dunnett，α = 0.05。')
  if (!Array.isArray(groups) || !groups.length || groups.length > 64)
    throw new Error('Prism 导出支持 1–64 组数据。')
  const names = new Set()
  let height = 0
  for (const group of groups) {
    const name = label(group?.name, '组名')
    if (name !== group.name || names.has(name) || /^[=+@-]/.test(name))
      throw new Error('请检查重复组名、两端空格或以 =、+、-、@ 开头的组名。')
    names.add(name)
    if (!Array.isArray(group.values) || group.values.length * groups.length > 100000)
      throw new Error('请检查数据格式，矩形表格最多 10 万个单元格。')
    let n = 0
    for (const value of group.values) {
      if (value === null) continue
      if (!Number.isFinite(value)) throw new Error('每个数据格只能是有限数值或空值。')
      n++
    }
    if (!n) throw new Error('每组至少需要一个数值。')
    height = Math.max(height, group.values.length)
  }
  if (
    preset &&
    groups.some(
      (g) =>
        g.values.filter((x) => x !== null).length < 2 || !Number.isNaN(Number(g.name)) || /[",]/.test(g.name),
    )
  )
    throw Error('内置示例每组至少 2 个数值，组名请勿使用纯数字、双引号或逗号。')
  const title = label(spec.title || 'PrismLens', '图题', reuse || preset)
  const yTitle = spec.yTitle ? label(spec.yTitle, 'Y 轴标题', reuse || preset) : ''
  if (yMax !== null && !Number.isFinite(yMax)) throw new Error('Y 轴上限必须为数值。')
  if (
    !Array.isArray(pairs) ||
    pairs.length > 2016 ||
    !pairs.every(
      (pair) =>
        Array.isArray(pair) &&
        pair.length === 2 &&
        pair[0] !== pair[1] &&
        pair.every((i) => Number.isInteger(i) && i >= 0 && i < groups.length),
    )
  )
    throw new Error('请重新核对比较组。')
  const data = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<GraphPadPrismFile xmlns="http://graphpad.com/prism/Prism.htm" PrismXMLVersion="5.00">',
    '<TableSequence Selected="1"><Ref ID="Table0" /></TableSequence>',
    '<Table ID="Table0" XFormat="none" YFormat="replicates" TableType="OneWay" Replicates="1"><Title>' +
      xml(title) +
      '</Title>',
    ...groups.map(column),
    '</Table>',
    '</GraphPadPrismFile>',
    '',
  ].join(line)
  const requested = {
    mode: preset ? 'dunnett' : reuse ? 'reuse' : 'data',
    columns: [...names],
    title,
    yTitle,
    yMax,
    method,
    correction,
    alpha,
    pairs: pairs.map(([a, b]) => [groups[a].name, groups[b].name]),
    notice: preset
      ? 'Prism 本机自带示例，三对 Dunnett，断轴和标注由原图决定。请核对两张结果页。'
      : reuse
        ? '按原工程已有方法、比较和图型重算。请在 Prism 核对 R1、G1 与本计划，results.csv 仅导出 R1 当前标签。'
        : '本计划供核对。新工程仅含数据，需在 Prism 中首次创建分析和图。',
  }
  // Preserve headings for uploaded projects. For the verified built-in example,
  // replace all headings together with the measurements.
  const commands = preset
    ? [
        'Open "example.pzt"',
        'GoTo D 1',
        'ClearTable',
        'Import "values.txt", 1, 1',
        'RecalcAll',
        'GoTo R, 1, V1',
        'ExportTable "results.csv"',
        'GoTo R, 1, V2',
        'ExportTable "comparisons.csv"',
        'GoTo G 1',
        ...(yTitle ? ['SetAxisTitle Y ' + script(yTitle)] : []),
        'ExportPNG "graph.png"',
      ]
    : reuse
      ? [
          'Open "template.prism"',
          'GoTo D 1',
          'ClearTable 1, 1, 1',
          'Import "values.txt", 1, 1',
          'RecalcAll',
          'GoTo R 1',
          'ExportTable "results.csv"',
          'GoTo G 1',
          'SetGraphTitle ' + script(title),
          ...(yTitle ? ['SetAxisTitle Y ' + script(yTitle)] : []),
          ...(yMax === null ? [] : ['SetAxisLimits Y Top ' + yMax]),
          'ExportPNG "graph.png"',
        ]
      : ['Open "input.pzfx"', 'GoTo D 1']
  commands.push(
    'Save "project.prism"',
    'Close',
    'Open "project.prism"',
    'GoTo D 1',
    'ExportTable "readback.csv"',
    'Close',
    'OpenOutput "version.txt"',
    'WVersion',
    'CloseOutput',
    'CloseScriptDialog',
    '',
  )
  const files = {
    'input.pzfx': data,
    'run.pzc': (/[^\x00-\x7f]/.test(commands.join(line)) ? '\uFEFF' : '') + commands.join(line),
    'plan.json': JSON.stringify(requested, null, 2),
  }
  if (reuse || preset) {
    files['values.txt'] =
      (preset
        ? (/[^\x00-\x7f]/.test([...names].join('')) ? '\uFEFF' : '') + [...names].join('\t') + line
        : '') +
      Array.from({ length: height }, (_, row) =>
        groups.map((group) => group.values[row] ?? '').join('\t'),
      ).join(line) +
      line
  }
  return files
}
