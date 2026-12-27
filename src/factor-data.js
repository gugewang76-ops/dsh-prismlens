import { splitFactorLine } from './factor-prism.js'

const check = (ok, message) => {
  if (!ok) throw Error(message)
}
const isRecord = (x) => x != null && typeof x === 'object' && !Array.isArray(x)
const isArray = (a, min, max = min) => Array.isArray(a) && a.length >= min && a.length <= max
const normalized = (s) => s.normalize('NFKC').toLowerCase()
const safe = (s, max = 40) =>
  typeof s === 'string' &&
  s.length > 0 &&
  s.length <= max &&
  s.trim() === s &&
  !/[\p{C}\u2028\u2029]/u.test(s)
const number = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/u
const validValue = (x) => Number.isFinite(x) && (x === 0 || (Math.abs(x) >= 1e-100 && Math.abs(x) < 1e100))
const validLabel = (s) => safe(s) && (!/^[=+@-]/.test(s) || number.test(s))
const validTitle = (s) => safe(s, 60) && !/["'“”‘’\\]/.test(s)
const titleKeys = ['rowTitle', 'colTitle', 'yTitle']
const shapeKeys = [...titleKeys, 'rows', 'cols']

function validateHeaders(titles) {
  check(
    [3, 4].includes(titles.length) && titles.every(validLabel) && validTitle(titles[2]),
    '首行须依次给出行因素、列因素、读数及可选的受试者 ID 名称，各 1–40 字。读数名不能含引号或反斜杠。',
  )
  check(new Set(titles.map(normalized)).size === titles.length, '各列名称须能相互区分。')
}
function validateLevels(levels, axis) {
  check(isArray(levels, 2, 8), axis + '因素需有 2–8 个水平。')
  const names = Array.from(levels)
  check(names.every(validLabel), axis + '水平名需为 1–40 字的单行文字，避免公式开头。')
  check(new Set(names.map(normalized)).size === names.length, axis + '水平重名，请核对大小写和全角字符。')
  return names
}

export const matchNames = { rows: '按行重复', cols: '按列重复', both: '行列都重复' }
export const subjectBlock = (matching, r, c) => (matching === 'both' ? 0 : matching === 'cols' ? r : c)
export function matchDescription(f) {
  if (!f.subjects) return '独立观测'
  if (f.matching === 'both') return '行列都重复 · 同一人跨行、跨列配对'
  if (f.matching === 'cols') return '按列重复测量 · 行组相互独立'
  return '按行重复测量 · 列组相互独立'
}
function readSubjects(source, groups, countsOnly) {
  const key = countsOnly ? 'subjectCounts' : 'subjects'
  if (!Object.hasOwn(source, key)) return null
  check(isArray(source[key], groups.length), '受试者分组数与配对方向不符。')
  const unique = new Set()
  return Array.from(source[key], (group, c) => {
    const n = countsOnly ? group : Array.isArray(group) ? group.length : 0
    check(Number.isInteger(n) && n >= 2 && n <= 100, '每个独立组需有 2–100 个受试者。')
    if (countsOnly) return Array.from({ length: n }, (_, i) => 'S' + c + '-' + i)
    return Array.from(group, (id) => {
      check(safe(id, 100), '受试者 ID 缺失或格式无效。')
      const key = normalized(id)
      check(!unique.has(key), '受试者 ID 重复，不能跨组。')
      unique.add(key)
      return id
    })
  })
}

function readFactor(source, countsOnly) {
  const key = countsOnly ? 'counts' : 'cells'
  const subjectKey = countsOnly ? 'subjectCounts' : 'subjects'
  check(
    isRecord(source) &&
      Object.keys(source).every(
        (k) => shapeKeys.includes(k) || k === key || k === subjectKey || k === 'matching',
      ),
    '无法识别双因素数据格式。',
  )
  const { rowTitle, colTitle, yTitle } = source
  validateHeaders([rowTitle, colTitle, yTitle])
  const rows = validateLevels(source.rows, '行'),
    cols = validateLevels(source.cols, '列')
  const matching = Object.hasOwn(source, 'matching') ? source.matching : 'rows'
  check(typeof matching === 'string' && Object.hasOwn(matchNames, matching), '请选择正确的配对方向。')
  const blocks = matching === 'cols' ? rows : matching === 'both' ? ['全部组合'] : cols
  const subjects = readSubjects(source, blocks, countsOnly)
  check(!Object.hasOwn(source, 'matching') || subjects, '配对方向需要第四列受试者 ID。')
  const cursors = blocks.map(() => 0)
  check(isArray(source[key], rows.length), '行因素与数据行数不符。')
  const cells = Array.from(source[key], (row, r) => {
    check(isArray(row, cols.length), '列因素与数据列数不符。')
    return Array.from(row, (cell, c) => {
      const msg = '「' + rows[r] + ' × ' + cols[c] + '」'
      const b = subjectBlock(matching, r, c)
      const width = subjects?.[b].length
      if (subjects && !countsOnly) check(isArray(cell, width), msg + '读数槽位与受试者数不一致。')
      const n = countsOnly ? cell : isArray(cell, 2, 100) ? cell.filter((x) => x !== null).length : 0
      check(
        Number.isInteger(n) && n >= 2 && n <= (width ?? 100),
        msg +
          (subjects
            ? '须有至少 2 个有效读数，且不能超过所在组受试者数。'
            : '需有 2–100 个独立观测。请检查缺失组合或重复数。'),
      )
      if (countsOnly) {
        if (!subjects) return Array(n).fill(0)
        // Rotate synthetic slots so feasible aggregate counts always give
        // each pseudo-subject at least two observations. No actual IDs or
        // subject-level missingness patterns are sent in the metadata.
        const slots = Array(width).fill(null)
        for (let j = 0; j < n; j++) slots[cursors[b]++ % width] = 0
        return slots
      }
      const values = Array.from(cell)
      check(
        values.every((x) => (subjects && x === null) || validValue(x)),
        msg + '存在缺失、非数值或超范围的读数。',
      )
      return values
    })
  })
  if (countsOnly && matching === 'both') {
    const n = subjects[0].length
    check(
      source.counts.every((row) => row.reduce((a, x) => a + x, 0) >= n) &&
        cols.every((_, c) => source.counts.reduce((a, row) => a + row[c], 0) >= n),
      '各行与各列的观测总数必须足以覆盖所有配对对象。',
    )
  }
  subjects?.forEach((group, b) => {
    const vectors =
      matching === 'both' ? cells.flat() : matching === 'cols' ? cells[b] : cells.map((row) => row[b])
    group.forEach((_, k) => {
      check(
        vectors.filter((xs) => xs[k] !== null).length >= 2,
        '「' + blocks[b] + '」每名受试者至少需有 2 次有效读数。',
      )
      if (!countsOnly && matching === 'both') {
        check(
          rows.every((_, r) => cells[r].some((xs) => xs[k] !== null)) &&
            cols.every((_, c) => cells.some((row) => row[c][k] !== null)),
          '行列都重复时，每位受试者在每个因素的每个水平至少要有一个有效值。请复核 ID 或配对方向。',
        )
      }
    })
  })
  return {
    rowTitle,
    colTitle,
    yTitle,
    rows,
    cols,
    cells,
    ...(subjects ? { subjects } : {}),
    ...(matching === 'rows' ? {} : { matching }),
  }
}

export const validateFactor = (factor) => readFactor(factor, false)
export const validateFactorMeta = (meta) => readFactor(meta, true)

export function parseFactor(text, matching = 'rows') {
  check(typeof matching === 'string' && Object.hasOwn(matchNames, matching), '未知的配对方式。')
  check(
    typeof text === 'string' && text.length > 0 && text.length <= 1000000,
    '请粘贴含首行列名的双因素长表，最多 100 万字符。',
  )
  const lines = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n+$/, '')
    .split('\n')
  check(lines.length >= 2 && lines.length <= 6401, '首行写三或四个列名，下面每行一条观测，最多 6400 条。')
  const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(',') ? ',' : ';'
  const read = (line, i, width) => {
    try {
      const data = splitFactorLine(line, sep, 4)
      check(
        width == null || data.length === width,
        '列数与首行不符，依次填写行因素、列因素、读数及可选的受试者 ID。',
      )
      return data
    } catch (e) {
      throw Error('第 ' + (i + 1) + ' 行，' + e.message)
    }
  }
  const titles = read(lines[0], 0)
  validateHeaders(titles)
  const [rowTitle, colTitle, yTitle] = titles,
    rows = [],
    cols = [],
    cells = []
  check(
    titles.length === 4 || matching === 'rows',
    '指定按列或行列重复需要受试者 ID。三列独立数据请选默认格式。',
  )
  const subjects = titles.length === 4 ? [] : null,
    ids = new Map()
  function level(labels, s, axis, index) {
    check(validLabel(s), '第 ' + (index + 1) + ' 行，' + axis + '水平名缺失、过长或不合要求。')
    let id = labels.indexOf(s)
    if (id < 0) {
      check(labels.length < 8, axis + '因素不能超过 8 个水平。')
      id = labels.push(s) - 1
    }
    return id
  }
  for (let i = 1; i < lines.length; i++) {
    const [a, b, value, id] = read(lines[i], i, titles.length)
    const r = level(rows, a, '行', i),
      c = level(cols, b, '列', i)
    const raw = value.replace(/^−/, '-'),
      x = subjects && raw === '' ? null : Number(raw)
    check(
      x === null || (number.test(raw) && validValue(x) && (x !== 0 || !/[1-9]/.test(raw.split(/[eE]/)[0]))),
      '第 ' + (i + 1) + ' 行读数缺失或无效。每条记录只填写一个数。',
    )
    cells[r] ??= []
    const cell = (cells[r][c] ??= [])
    if (subjects) {
      check(safe(id, 100), '第 ' + (i + 1) + ' 行受试者 ID 缺失或格式无效。')
      const key = normalized(id)
      const block = subjectBlock(matching, r, c)
      const group = (subjects[block] ??= [])
      if (!ids.has(key)) {
        check(group.length < 100, '每个独立组最多 100 个受试者。')
        ids.set(key, { col: block, index: group.push(id) - 1 })
      }
      const { col, index } = ids.get(key)
      check(
        col === block,
        '第 ' +
          (i + 1) +
          ' 行受试者 ID 跨组重复。请核实编号是否唯一，若同一人在两个方向都重复测量，请明确选择行列都重复。',
      )
      check(group[index] === id, '第 ' + (i + 1) + ' 行受试者 ID 大小写或全角字符不一致。')
      check(
        !Object.hasOwn(cell, index),
        '第 ' + (i + 1) + ' 行重复观测。每名受试者在同一个组合只能有一条记录。',
      )
      cell[index] = x
      continue
    }
    check(cell.length < 100, '每个组合最多 100 个观测。')
    cell.push(x)
  }
  return validateFactor({
    rowTitle,
    colTitle,
    yTitle,
    rows,
    cols,
    ...(subjects ? { subjects } : {}),
    ...(matching === 'rows' ? {} : { matching }),
    cells: rows.map((_, r) =>
      cols.map((_, c) =>
        subjects
          ? subjects[subjectBlock(matching, r, c)].map((_, k) => cells[r][c]?.[k] ?? null)
          : (cells[r][c] ?? []),
      ),
    ),
  })
}
