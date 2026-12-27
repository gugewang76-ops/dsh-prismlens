import { parseStyle, validateStyle } from './native-style.js'

// Shared syntax for native Prism Column and Grouped graphs.
const check = (ok, message) => {
  if (!ok) throw Error(message)
}
export const spreadLabels = { sd: '均值 ± SD', sem: '均值 ± SEM', ci95: '均值及 95% CI', none: '仅均值' }
export const markFields = ['onlySignificant', 'bracketWidth', 'labelGap', 'annotationFont', 'annotationSize']
export const displayFields = ['spread', ...markFields]
export function readMarkOptions(s, set) {
  s = s.replace(
    /(?:只|仅|仅仅)(?:在图上|在图中)?(?:标注?|显示|展示|画出|保留|标出)(?:满足)?\s*(?:校正后|调整后|调整后的|校正后的|adjusted)?\s*p\s*(?:值)?\s*(?:<=?|≤|小于等于|小于|不超过|低于)\s*(?:0?\.050*(?![\d.])|5(?:\.0+)?\s*%)(?:的)?(?:比较|结果|标记|组对|标注)?/gi,
    () => set('onlySignificant', true),
  )
  check(
    !/(?:[qp]\s*(?:值)?\s*(?:[<>=≤≥]|小于等于|小于|大于|不超过|低于|高于)\s*[=.0-9+-]|仅不显著|(?:只|仅)(?:显示|标注?|展示|保留|标出)(?:非显著|无显著|不显著))/i.test(
      s,
    ),
    '当前只支持 Prism 的 0.05 原生显著性筛选。可说明“只标显著”，或保留全部结果。',
  )
  s = s
    .replace(
      /(?:分组)?(?:柱状?图|均值折线图|折线图|散点图|箱(?:线|形)图|小提琴图|个体轨迹图|星号|星标|(?:精确)?p\s*值|标准差|标准误|SD|SEM|95%\s*CI)\s*(?:切换|改|换|调)(?:成|为)/gi,
      ' ',
    )
    .replace(
      /(?:图型|图形|图表|标注|星号|显著性标注|配色|统计|比较|误差线|颜色|字体|图例|字号)(?:保持)?不变/g,
      ' ',
    )
    .replace(
      /(?:比较|显著性|标注)?(?:括号|横线)(?:的)?(?:线宽|粗细|宽度|加粗到|线条粗细)\s*(?:改为|设为|为|改成|设置为|[:=])?\s*(\d*\.?\d+)\s*(?:磅|pt)?/gi,
      (_, v) => set('bracketWidth', Number(v)),
    )
    .replace(
      /(?:(?:标注|星号|P\s*值)(?:与|和|到|距))?(?:比较|显著性)?括号(?:与标注|与星号|和标注|和星号|到标注|到星号)?(?:的)?(?:间距|距离)\s*(?:改为|设为|为|改成|设置为|[:=])?\s*(\d*\.?\d+)\s*(厘米|毫米|cm|mm)/gi,
      (_, v, u) => set('labelGap', Number(v) / (/mm|毫米/i.test(u) ? 10 : 1)),
    )
  check(
    !/括号.{0,6}(?:宽|粗|细|高度|距离|间距|抬高|上移|位置|颜色)|图例.{0,6}(?:隐藏|删除|去掉|移至|放在|改到|左侧|右侧|底部|上方|位置)|(?:隐藏|删除|去掉|取消|关闭|移除|不要|移动)图例/.test(
      s,
    ),
    '暂不支持指定绝对位置或隐藏图例。可指定图例字体、括号线宽和括号到标注的距离。',
  )
  s = s
    .replace(
      /仅显著(?:组对|结果|比较)?|(?:只|仅)(?:在图上|在图中)?(?:标注?|展示|显示|保留|画出)(?:有)?(?:统计学)?显著(?:性)?(?:差异|结果|组对|的比较|的组对|的结果|比较|标注|的)?|(?:去掉|取消|不显示|隐藏|过滤|不标注?)(?:非显著|不显著|无显著性|n\.?s\.?\b)(?:的)?(?:组对|比较|标注|结果)?/gi,
      () => set('onlySignificant', true),
    )
    .replace(
      /(?:显示|保留|恢复|也标注?|包含)(?:非显著|不显著|无显著性|n\.?s\.?\b)(?:的)?(?:组对|比较|标注|结果)?/gi,
      () => set('onlySignificant', false),
    )
  return s
}
export function readSpread(s, set, patch) {
  check(
    !/(?:[1-9]\d?(?:\.\d+)?|100)\s*%\s*(?:ci|置信区间|可信区间)/i.test(
      s.replace(/95\s*%\s*(?:ci|置信区间)/gi, ''),
    ),
    '均值置信区间目前支持 95%。',
  )
  s = s
    .replace(
      /(?:不(?:显示|要|用|画|加)|隐藏|取消|无|去掉|移除)(?:均值)?(?:误差线|误差棒|误差条)|(?:仅|只)(?:保留|显示|画)?(?:均值|平均值)|mean only/gi,
      () => set('spread', 'none'),
    )
    .replace(
      /(?:均值|平均值|mean)?\s*(?:±|\+\/-)?\s*(?:标准误(?:差)?|均值标准误|标准误均值|\bsem\b|\bs\.e\.m\.?)/gi,
      () => set('spread', 'sem'),
    )
    .replace(/(?:均值|平均值|mean)?\s*(?:±|\+\/-)?\s*(?:标准差|\bsd\b|\bs\.d\.?)/gi, () =>
      set('spread', 'sd'),
    )
    .replace(/95\s*%\s*(?:ci|置信区间)|(?:均值的?)?置信区间\s*(?:为)?\s*95\s*%/gi, () =>
      set('spread', 'ci95'),
    )
  check(
    !/(?:置信|可信)区间|\bci\b|标准误差带|均值\s*±\s*(?!\s*$)/i.test(s),
    '请明确使用 SD、SEM、95% CI 或只显示均值。',
  )
  if (!patch.spread) check(!/误差线|误差棒|误差条/i.test(s), '请明确误差线类型，例如 SEM、SD 或 95% CI。')
  return s
}
export function extractFactorFonts(text, cols, previous = null) {
  const patch = {},
    remainder = []
  for (const part of text
    .normalize('NFKC')
    .split(/[,;。!?\n]/)
    .map((t) => t.trim())
    .filter(Boolean)) {
    const target =
      /(图例|(?:显著性)?标注|星号|括号|p\s*值|legend|annotations?)\s*(?:的)?\s*(?=字体|字号|font)/i
    const m = target.exec(part)
    if (!m) {
      remainder.push(part)
      continue
    }
    const key = /图例|legend/i.test(m[1]) ? 'legend' : 'annotation'
    const rest = part.replace(target, '').replace(/^(?:请|仅|只|给|单独|修改|设置|把|将|改|调整)+/, '')
    check(!target.test(rest), '请把图例与标注的字体和字号要求分别用逗号隔开。')
    const style = parseStyle(rest, cols, {
      font: previous?.[key + 'Font'],
      fontSize: previous?.[key + 'Size'],
    })
    for (const [attr, v] of Object.entries(style.patch)) {
      check(['font', 'fontSize'].includes(attr), '请将其他属性与字体设置分开描述。')
      const k = key + (attr === 'font' ? 'Font' : 'Size')
      check(!Object.hasOwn(patch, k) || patch[k] === v, '同一项字体或字号出现多个取值。')
      patch[k] = v
    }
    if (style.text) remainder.push(style.text)
  }
  return { text: remainder.join(','), patch }
}

export function columnDisplay(text, names, previous = null) {
  const patch = {}
  const set = (key, v) => {
    check(!Object.hasOwn(patch, key) || patch[key] === v, '同一图形选项包含多个目标值，请只保留一个。')
    patch[key] = v
    return ' '
  }
  let s = text.normalize('NFKC')
  check(!/图例|legend/i.test(s), '列数据图以组名作为横轴标签。独立图例请使用双因素分组图。')
  check(
    !/(?:不要|不画|不用|别用|去掉|取消|避免)\s*(?:画|显示|改成|用|绘制)?(?:柱|箱|散点|折线|小提琴|标为|蓝色|红色|line|bar|violin|scatter|box)/i.test(
      s,
    ),
    '请直接说明要使用的图型或颜色。',
  )
  check(
    !/堆叠|堆积|雷达图|雨云|双(?:纵|y)轴|面积图|误差带|置信带|均值差.{0,5}(?:置信区间|CI)|差值.{0,5}(?:置信区间|CI)|手动加星|自定义星号|拟合曲线|回归线|折线图|配对连线|个体轨迹|不显示散点|隐藏散点/i.test(
      s,
    ),
    '该图形或标注设置未开放，请从支持的列数据原生图中选择。',
  )
  s = s.replace(
    /(?:^|[,;。!?\n])(?:其余|其他)?(?:(?:检验|统计|组对|比较|图型|图表|图形|标注|图例|配色|颜色|误差线|标题|字体|字号|刻度|格式|位置|范围|坐标轴|纵轴|横轴)(?:、|和|及|与|[,])?)+(?:均|都)?(?:保持)?(?:不变|不动|原样)(?=$|[,;。!?\n])/g,
    ',',
  )
  s = readMarkOptions(s, set)
  s = readSpread(s.replace(/几何标准差/g, '几何 GSD '), set, patch)
    .replace(/几何 GSD /g, '几何标准差')
    .replace(/(?:误差线|误差棒|误差条)(?:改为|用|设为|为)?/g, ' ')
  if (
    /(?:标注?|显示|展示|恢复)(?:所有|全部)(?:标注|组对|比较|检验|显著性括号)/.test(s) &&
    previous?.onlySignificant
  )
    set('onlySignificant', false)
  const target = extractFactorFonts(s, names, previous)
  return { text: target.text, patch: { ...patch, ...target.patch } }
}
export function cleanColumnDisplay(plan, patch) {
  if (plan.chart === 'box' && !Object.hasOwn(patch, 'spread')) delete plan.spread
  if (plan.annotations === 'none') for (const k of markFields) if (!Object.hasOwn(patch, k)) delete plan[k]
  return plan
}
export function validateColumnDisplay(plan, n) {
  const has = (k) => Object.hasOwn(plan, k)
  if (has('spread'))
    check(
      ['dot', 'bar'].includes(plan.chart) &&
        typeof plan.spread === 'string' &&
        Object.hasOwn(spreadLabels, plan.spread),
      '均值误差线只适用于散点图或柱图，请选择 SD、SEM、95% CI 或只显示均值。',
    )
  if (markFields.some(has))
    check(plan.annotations !== 'none' && plan.pairs.length, '请先启用星号或 P 值标注。')
  if (has('onlySignificant')) check(typeof plan.onlySignificant === 'boolean', '请核对显著性筛选条件。')
  if (has('bracketWidth'))
    check([0.25, 0.5, 1, 2, 3].includes(plan.bracketWidth), '括号线宽请选择 0.25、0.5、1、2 或 3 pt。')
  if (has('labelGap'))
    check(
      typeof plan.labelGap === 'number' &&
        plan.labelGap >= 0 &&
        plan.labelGap <= 1 &&
        Number(plan.labelGap.toFixed(2)) === plan.labelGap,
      '请将标注与括号间距设置在 0–1 cm，最多两位小数。',
    )
  const style = {}
  if (has('annotationFont')) style.font = plan.annotationFont
  if (has('annotationSize')) style.fontSize = plan.annotationSize
  validateStyle(style, n)
}
export function columnDisplaySummary(p) {
  return [
    p.onlySignificant ? '仅 P ≤ 0.05' : null,
    p.annotationFont,
    p.annotationSize != null ? p.annotationSize + ' 磅' : null,
    p.bracketWidth != null ? '括号 ' + p.bracketWidth + ' pt' : null,
    p.labelGap != null ? '间距 ' + p.labelGap + ' cm' : null,
  ]
    .filter(Boolean)
    .join(' · ')
}
