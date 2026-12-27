// Optional fields are shared by Column and Grouped plans. This module never receives raw values.
export const styleFields = ['colors', 'font', 'fontSize', 'widthCm', 'labelAngle']
export const styleFonts = ['Arial', 'Times New Roman', 'Calibri', 'Microsoft YaHei', 'SimSun', 'SimHei']
export const styleAngles = [0, 90]
export const styleWidth = [5, 20]
export const styleSize = [6, 24]
const labels = {
  红: '#D43F3A',
  蓝: '#2878B5',
  绿: '#238B64',
  橙: '#F28E2B',
  紫: '#8055A7',
  黄: '#E3B341',
  黑: '#000000',
  白: '#FFFFFF',
  灰: '#808080',
  粉: '#E76F9B',
  青: '#159FAD',
  棕: '#935B35',
  深蓝: '#1F497D',
  浅蓝: '#77B5E8',
  天蓝: '#56B4E9',
  藏蓝: '#243850',
  蓝绿: '#009E73',
  深绿: '#166443',
  浅绿: '#88C985',
  墨绿: '#006D56',
  橘: '#F28E2B',
  橙红: '#ED5D38',
  草绿: '#63A830',
  浅紫: '#C3ABD8',
  浅红: '#F59393',
  橄榄绿: '#829D50',
  宝蓝: '#4169E1',
  珊瑚红: '#E77354',
  金黄: '#F6C445',
  银灰: '#BAC5CF',
  湖蓝: '#479FC7',
  珊瑚: '#FF7F50',
  藏青: '#253851',
  浅灰: '#BBBBBB',
  深灰: '#515151',
  深红: '#A21D36',
  酒红: '#8A1538',
  粉红: '#E76F9B',
}
const english = {
  red: '红',
  blue: '蓝',
  green: '绿',
  orange: '橙',
  purple: '紫',
  yellow: '黄',
  black: '黑',
  white: '白',
  gray: '灰',
  grey: '灰',
  pink: '粉',
  brown: '棕',
}
const aliases = [
  ['control', 'ctrl', '对照', '对照组'],
  ['model', '模型', '模型组'],
  ['low', '低剂量', '低剂量组', '低组'],
  ['high', '高剂量', '高剂量组', '高组'],
]
const fontAliases = { 微软雅黑: 'Microsoft YaHei', 宋体: 'SimSun', 黑体: 'SimHei', 新罗马: 'Times New Roman' }
export const stylePrompt = [
  '可选图形样式写在 patch 顶层，只填本轮明确要求修改的字段。colors 按列顺序，每项为 "#RRGGBB" 或 null。null 表示不覆盖该列的配色。保留其他列原值，不更换整套配色。中文颜色以本机色表为准。点图、箱线图按组设置散点颜色。柱图按列设置柱体填充，叠加散点自动选择对比色。未给定的图宽或角度不要猜测，新图会按标签长度调整。',
  'font 限 ' +
    styleFonts.join('、') +
    '。fontSize 为整数点数 ' +
    styleSize.join('–') +
    '，字体和字号统一作用于图题、坐标轴标题和刻度文字，图例和显著性标注独立。widthCm 为图宽（X 轴长度，厘米）' +
    styleWidth.join('–') +
    '，labelAngle 是横轴刻度标签角度，整数 ' +
    styleAngles.join('–') +
    '，0 为水平，90 为垂直。',
].join('')
const assert = (ok, reason) => {
  if (!ok) throw Error(reason)
}
const norm = (s) => s.normalize('NFKC').trim().toLowerCase()
const isHex = (s) => typeof s === 'string' && /^#[a-f\d]{6}$/i.test(s) && s.length === 7
const between = (v, [lo, hi]) => Number.isFinite(v) && lo <= v && v <= hi

export function validateStyle(plan, n) {
  if (Object.hasOwn(plan, 'colors')) {
    assert(
      Array.isArray(plan.colors) &&
        plan.colors.length === n &&
        Array.from(plan.colors).every((v) => v === null || isHex(v)),
      '请按列填写颜色，每列用 #RRGGBB 或留空。',
    )
  }
  if (Object.hasOwn(plan, 'font'))
    assert(styleFonts.includes(plan.font), '可选字体有 ' + styleFonts.join('、') + '。')
  if (Object.hasOwn(plan, 'fontSize'))
    assert(
      Number.isInteger(plan.fontSize) && between(plan.fontSize, styleSize),
      '字号应为 ' + styleSize.join('–') + ' 的整数。',
    )
  if (Object.hasOwn(plan, 'widthCm'))
    assert(between(plan.widthCm, styleWidth), '图宽应在 ' + styleWidth.join('–') + ' 厘米之间。')
  if (Object.hasOwn(plan, 'labelAngle'))
    assert(
      Number.isInteger(plan.labelAngle) && between(plan.labelAngle, styleAngles),
      '横轴标签角度应为 ' + styleAngles.join('–') + ' 度的整数。',
    )
}

export function mergeStyle(plan, patch, previous = null) {
  const next = { ...plan, ...patch }
  for (const k of styleFields)
    if (Object.hasOwn(next, k) && next[k] === undefined) {
      if (previous && Object.hasOwn(previous, k)) next[k] = previous[k]
      else delete next[k]
    }
  return next
}

export function styleSummary(plan, names) {
  const custom = plan.colors?.some(Boolean)
  return [
    plan.widthCm != null && '图宽（X 轴长度）' + plan.widthCm + ' cm',
    plan.labelAngle != null && '横轴标签 ' + plan.labelAngle + '°',
    plan.font,
    plan.fontSize != null && plan.fontSize + ' pt',
    (plan.font || plan.fontSize != null) && '图题、轴标题及刻度统一应用',
    custom &&
      (plan.chart === 'groupedBarDot'
        ? '柱体、散点与图例'
        : ['groupedBox', 'groupedViolin'].includes(plan.chart)
          ? '填充、散点与图例'
          : ['profileRows', 'profileCols'].includes(plan.chart)
            ? '个体轨迹与符号'
            : plan.chart === 'bar' || plan.chart === 'groupedBar'
              ? '柱体填充'
              : plan.chart === 'line'
                ? '折线、符号和误差线'
                : '各组散点'),
    plan.colors && !custom && '全部跟随整套配色',
    ...(plan.colors || []).map((c, i) => c && names[i] + ' ' + c),
  ]
    .filter(Boolean)
    .join(' · ')
}

function groupIndex(token, names) {
  const keys = names.map(norm)
  const name = norm(token)
    .replace(/^[“"「]|[”"」]$/g, '')
    .replace(/\s+(?=组$)/g, '')
  if (keys.includes(norm(token))) return keys.indexOf(norm(token))
  if (keys.includes(name)) return keys.indexOf(name)
  if (/^(?:首[组列]|第一[组列])$/.test(name)) return 0
  if (/^(?:最后一|末)[组列]$/.test(name)) return names.length - 1
  const index = /^第\s*(\d+|[一二三四五六七八九十]+)\s*(?:组|列)$/.exec(name)
  if (index) {
    const n =
      Number(index[1]) ||
      ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'].indexOf(index[1])
    if (n >= 1 && n <= names.length) return n - 1
  }
  const matches = keys.flatMap((k, i) =>
    k + '组' === name || name + '组' === k || aliases.some((a) => a.includes(k) && a.includes(name))
      ? [i]
      : [],
  )
  assert(matches.length === 1, '颜色对应的列未确定，请写真实列名或第几列。')
  return matches[0]
}
function decodeColor(s) {
  const v = norm(s).replace(/色$/, '')
  if (/^#[a-f\d]{3}$/.test(v))
    return (
      '#' +
      [...v.slice(1)]
        .map((x) => x + x)
        .join('')
        .toUpperCase()
    )
  if (isHex(v)) return v.toUpperCase()
  const key = Object.hasOwn(english, v) ? english[v] : v
  if (Object.hasOwn(labels, key)) return labels[key]
  throw Error('未识别颜色，请用 #RRGGBB 或明确色名。')
}

const assignment = String.raw`\s*(?:统一)?(?:调整为|调成|调整到|调为|调到|设置成|设置为|设定为|设为|设成|改成|改为|改用|改到|变成|换成|换为|更改为|更换为|采用|使用|分别用|是|为|用|选|设|=|:)?\s*`
const relative =
  /^(?:请)?(?:把|将)?\s*(图宽|图形宽度|字号|字体大小)\s*(?:再|继续)?(增加|增大|加宽|增宽|放大|加|减少|缩小|缩窄|减小|减)\s*(\d+(?:\.\d+)?)\s*(毫米|厘米|公分|cm|mm|号|点|磅|pt)?$/i
const width = new RegExp(
  String.raw`(?:(?:图形?|图表|图片)(?:的)?宽(?:度)?|(?:x|横)\s*轴(?:的)?长度|宽度|width)` +
    assignment +
    String.raw`(\d+(?:\.\d+)?)\s*(毫米|厘米|公分|cm|mm)?(?![\w.％%]|\s*(?:像素|英寸|米|英尺|px|inch|mm|cm|pt))`,
  'gi',
)
const size = new RegExp(
  String.raw`(?:字体大小|字号|字体(?=\s*\d)|font\s*size)` +
    assignment +
    String.raw`(\d+(?:\.\d+)?)\s*(?:号|点|磅|pt)?(?![\w.])`,
  'gi',
)
const angle = new RegExp(
  String.raw`(?:(?:横|x)\s*轴(?:的)?(?:刻度值?)?(?:标签|文字|文本|组名)?|组名|横坐标(?:刻度)?(?:标签)?|标签(?=角度|倾斜|旋转))\s*(?:的)?(?:统一)?(?:倾斜角度|旋转角度|角度|倾斜|旋转|斜放)?` +
    assignment +
    String.raw`(?:倾斜|旋转)?\s*(水平|竖直|垂直|\d+)\s*(?:°|度)?(?![\w.])`,
  'gi',
)
const fonts = Object.fromEntries([...styleFonts.map((f) => [norm(f), f]), ...Object.entries(fontAliases)])
const font = new RegExp(
  '(?:字体(?:名称)?|font)' + assignment + '[“「"]?(' + Object.keys(fonts).join('|') + ')[”」"]?(?![a-z])',
  'gi',
)
const colorToken =
  '(?:#[a-f0-9]+|(?:' +
  Object.keys(labels)
    .sort((a, b) => b.length - a.length)
    .join('|') +
  ')色?|' +
  Object.keys(english).join('|') +
  ')'
const single = new RegExp(
  '^(?:请)?(?:附图|图中|图上|在图中)?(?:把|将|给)?\\s*(.{1,64}?)(?:的)?\\s*(?:颜色|填充色|配色|色彩)?' +
    assignment +
    '(' +
    colorToken +
    ')$',
  'i',
)
const colorHead =
  /^(?:请)?(?:把|将|给)?(?:(?:各组|每组|逐组|每列|按列|所有组|按顺序|各列|依次)(?:的)?(?:颜色|配色|填充色)?|(?:柱子|柱图|柱状图|分组柱图)?(?:颜色|配色|填充色)(?=[^、]*[、/]))(?:分别|依次)?\s*(?:改成|改为|设置为|设为|为|用|=|:)?\s*/i
const colorHint = new RegExp(
  '#|(?:' +
    Object.keys(labels).join('|') +
    ')色|(?:成|为|用|=|:)\\s*(?:' +
    Object.keys(labels).join('|') +
    ')$|\\b(?:' +
    Object.keys(english).join('|') +
    ')\\b',
  'i',
)
const styleHint =
  /(?:字号|字体|图(?:形|片|表)?(?:的)?宽|宽度|标签(?:角度|倾斜|旋转)|\bwidth\b|(?:x|横)\s*轴.*(?:刻度|标签|文字|组名|长度|角度|倾斜|旋转|度|°)|横坐标.*(?:度|°|倾斜|旋转)|组名.*(?:度|°|倾斜|旋转)|(?:font|font\s*size)\b)/i

// Extract only complete style clauses. Reject ambiguous edits instead of silently changing a series.
export function parseStyle(text, names, previous = null) {
  const patch = {},
    changed = new Set()
  function set(k, v) {
    assert(!Object.hasOwn(patch, k) || patch[k] === v, '同一图形属性指定了不同取值，请核对。')
    patch[k] = v
    return ' '
  }
  function assign(i, s) {
    const target = s === null ? null : decodeColor(s)
    if (!patch.colors) patch.colors = previous?.colors?.slice() ?? names.map(() => null)
    assert(!changed.has(i) || patch.colors[i] === target, '同一列指定了多种颜色，请核对。')
    patch.colors[i] = target
    changed.add(i)
  }
  const rest = []
  for (let part of text
    .normalize('NFKC')
    .replace(/[ \t]+/g, ' ')
    .split(/[,;。!?\n]/)
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (/(?:不动|不变|原样)$|^(?:请)?(?:不要|不)(?:动|改动|改变|修改|变动|更改)/.test(part)) {
      if (!styleHint.test(part) && !part.includes('#')) rest.push(part)
      continue
    }
    const delta = relative.exec(part)
    if (delta) {
      const k = /图/.test(delta[1]) ? 'widthCm' : 'fontSize'
      assert(Number.isFinite(previous?.[k]), '上次工程未指定这一数值，请直接填写目标图宽或字号。')
      const unit = delta[4] || ''
      assert(
        !unit || (k === 'widthCm') === /^(?:cm|mm|毫米|厘米|公分)$/i.test(unit),
        '请用厘米或毫米表示图宽，字号用磅。',
      )
      const sign = /^(?:减|缩)/.test(delta[2]) ? -1 : 1
      const value = Number(delta[3]) * (/^(?:毫米|mm)$/i.test(unit) ? 0.1 : 1)
      set(k, Number((previous[k] + sign * value).toPrecision(12)))
      continue
    }
    if (/^(?:请)?(?:把|将|给)?(?:字体|字号|字体大小)?\s*(?:改为|设为|换成)?\s*\d+\s*号字$/.test(part)) {
      set('fontSize', +part.match(/\d+/)[0])
      continue
    }
    if (
      /^(?:(?:全部|所有|各|每)组)?(?:清除|取消|移除|还原|恢复)(?:所有|全部|各)?(?:分组|逐组|逐列|自定义|原始|默认)?(?:颜色|配色)$/.test(
        part,
      )
    ) {
      names.forEach((_, i) => assign(i, null))
      continue
    }
    const clear = /^(?:把|将|给)?(.+?)\s*(?:恢复|还原|改回|跟随)\s*(?:默认|原始|整套)?(?:颜色|配色)$/.exec(
      part,
    )
    if (clear) {
      assign(groupIndex(clear[1], names), null)
      continue
    }
    if (!styleHint.test(part) && !colorHint.test(part)) {
      rest.push(part)
      continue
    }
    if (
      !styleHint.test(part) &&
      /比较|检验|vs\b|组间|配对|独立|双因素|简单效应/i.test(part) &&
      !part.includes('#')
    ) {
      rest.push(part)
      continue
    }
    if (
      /(?:仅|单独|只)(?:改|把|调整|将)?(?:图题|图例|横轴|纵轴|坐标轴|标题|刻度|标注).*(?:字体|字号)|(?:图例|显著性标注).*(?:字体|字号)/.test(
        part,
      )
    )
      throw Error(
        '字体和字号会一起应用于图题、坐标轴标题与刻度文字。暂不能单独设置其中一项或修改图例与标注字体。',
      )
    if (/不要|不用|不改|不调|不能|除了|取消|保持/.test(part))
      throw Error('请把需改动的绘图属性和保持不变的属性分开说明。')
    part = part
      .replace(width, (_, n, u) => set('widthCm', /^(?:mm|毫米)$/i.test(u) ? Number(n) / 10 : Number(n)))
      .replace(size, (_, v) => set('fontSize', Number(v)))
      .replace(angle, (_, v) => set('labelAngle', v === '水平' ? 0 : /垂直|竖直/.test(v) ? 90 : Number(v)))
      .replace(font, (_, f) => set('font', fonts[norm(f)]))
      .trim()
      .replace(
        /^(?:请|旋转|倾斜|把|将|统一|图中|所有|整体|全图|全局|设置|换成|设为|改成|改为|把图的|图中所有)+$/,
        '',
      )
    if (styleHint.test(part)) throw Error('请核对图宽、字体、字号和横轴标签角度，建议逐项用逗号隔开。')
    if (!part) continue
    if (!colorHint.test(part) || /\bblack\s*(?:and|&)\s*white\b/i.test(part)) {
      rest.push(part)
      continue
    }
    const ordered =
      /^(?:请)?(?:把|将|给)?(.+?)\s*(?:的)?(?:颜色|配色)?(?:分别|依次)\s*(?:设为|改成|改为|为|用|:)?\s*(.+)$/.exec(
        part,
      )
    if (ordered && /、/.test(ordered[1])) {
      const cols = ordered[1].split('、').map((t) => groupIndex(t, names))
      const colors = ordered[2].split(/[、/]/)
      assert(
        cols.length === colors.length && new Set(cols).size === cols.length,
        '列名与色值的数量应一致，且每列只写一次。',
      )
      cols.forEach((index, i) => assign(index, colors[i]))
      continue
    }
    if (colorHead.test(part)) {
      const list = part
        .replace(colorHead, '')
        .split(/[、/]/)
        .map((c) => c.replace(/^(?:以及|和)/, ''))
      assert(
        list.length === 1 || list.length === names.length,
        '依次配色时，请按列顺序给出所有颜色，用顿号分隔。',
      )
      names.forEach((_, i) => assign(i, list.length === 1 ? list[0] : list[i]))
      continue
    }
    for (const token of part.split('、')) {
      const m = single.exec(token.trim().replace(/^(?:请)?(?:只|仅)?(?:修改|调整|改|设置)\s*/, ''))
      assert(m, '请把列名和颜色写在一起，例如“第一列蓝色，第二列 #D43F3A”。')
      assign(groupIndex(m[1], names), m[2])
    }
  }
  validateStyle(patch, names.length)
  return { text: rest.join(','), patch }
}

// Treat explicit targets as authoritative. A provider may expand a style name differently or
// return a sparse edit, but it may not change an unnamed group, append a script, or reset prior fields.
export function reconcileModelStyle(patch, text, names, previous = null) {
  const clean = text.replace(
    /(?:图标题|图题|图名|主标题|(?:纵|y)\s*轴(?:的)?(?:标题|名称|标签))\s*(?:改成|改为|换成|换为|设为|设置为|为|[:：=])?\s*(?:[“"「][^”"」\n]*[”"」]|[^,，;；。!?\n]+)/gi,
    ' ',
  )
  const requested = parseStyle(clean, names, previous).patch
  validateStyle(patch, names.length)
  for (const field of styleFields)
    if (Object.hasOwn(patch, field)) {
      if (field === 'colors') {
        for (const [i, c] of patch.colors.entries()) {
          if (c === null || previous?.colors?.[i] === c) continue
          assert(
            requested.colors?.[i] && requested.colors[i] !== previous?.colors?.[i],
            '模型改动了未指定列的颜色，请核对。',
          )
        }
      } else
        assert(
          patch[field] === previous?.[field] || patch[field] === requested[field],
          '模型建议中含未要求的样式修改。',
        )
    }
  return {
    ...Object.fromEntries(Object.entries(patch).filter(([k]) => !styleFields.includes(k))),
    ...requested,
  }
}
