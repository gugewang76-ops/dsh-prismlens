import { checkStudyLanguage, checkGroupReferences } from './study-language.js'
// The panel, the model boundary and the local host share one checked plan.
// Actual readings and subject identifiers belong only to the data layer.
import { matchDescription, validateFactor, validateFactorMeta, parseFactor } from './factor-data.js'
import { nativeSchemes } from './native-plan.js'
import { styleFields, validateStyle, parseStyle } from './native-style.js'
export { validateFactor, validateFactorMeta, parseFactor }

export const factorDirections = {
  none: '仅主效应与交互作用',
  columns: '每一行内比较各列',
  rows: '每一列内比较各行',
}
export const factorCorrections = {
  none: '不做多重比较',
  sidak: 'Šídák',
  tukey: 'Tukey',
  bonferroni: 'Bonferroni',
  holmSidak: 'Holm–Šídák',
}
export const factorDesigns = {
  ordinary: '普通双因素 ANOVA',
  rmRows: '按行重复测量的双因素 ANOVA',
  mixedRows: '按行重复测量的混合效应模型',
  rmCols: '按列重复测量的双因素 ANOVA',
  mixedCols: '按列重复测量的混合效应模型',
  rmBoth: '行列都重复测量的双因素 ANOVA',
  mixedBoth: '行列都重复测量的混合效应模型',
}
export const factorCharts = {
  groupedBar: '分组柱状图',
  line: '均值折线图',
  groupedDot: '分组散点图',
  groupedBarDot: '柱状图叠加散点',
  groupedBox: '箱线图与全部散点',
  groupedViolin: '小提琴图与全部散点',
  profileRows: '个体轨迹图（跨行）',
  profileCols: '个体轨迹图（跨列）',
}
export { spreadLabels, extractFactorFonts } from './native-display.js'
import { spreadLabels, extractFactorFonts, readMarkOptions, readSpread } from './native-display.js'
export const supportsSpread = (chart) => ['groupedBar', 'groupedDot', 'groupedBarDot', 'line'].includes(chart)
export function chartChoices(data) {
  return Object.keys(factorCharts).filter(
    (key) =>
      !key.startsWith('profile') ||
      (data.subjects &&
        (data.matching === 'both' || key === (data.matching === 'cols' ? 'profileCols' : 'profileRows'))),
  )
}
function suffix(f) {
  return f.matching === 'both' ? 'Both' : f.matching === 'cols' ? 'Cols' : 'Rows'
}
export function factorDesignOptions(f) {
  if (!f.subjects) return ['ordinary']
  return [...(missing(f) ? [] : ['rm' + suffix(f)]), 'mixed' + suffix(f)]
}
export const factorTypography = ['legendFont', 'legendSize', 'annotationFont', 'annotationSize']
export const factorStats = ['method', 'design', 'simple', 'correction', 'pairs']
export const factorVisual = [
  'shown',
  'annotations',
  'chart',
  'scheme',
  'title',
  'yTitle',
  'yMin',
  'yMax',
  'yStep',
]
export const factorFields = [
  ...factorStats,
  ...factorVisual,
  ...styleFields,
  ...factorTypography,
  'spread',
  'onlySignificant',
  'strata',
  'bracketWidth',
  'labelGap',
]
const check = (ok, msg) => {
  if (!ok) throw Error(msg)
}
const validTitle = (s) =>
  typeof s === 'string' &&
  s.length > 0 &&
  s.length <= 60 &&
  s.trim() === s &&
  !/["'“”‘’\\\p{C}\u2028\u2029]/u.test(s)
const validValue = (x) => Number.isFinite(x) && (x === 0 || (Math.abs(x) >= 1e-100 && Math.abs(x) < 1e100))
const normalized = (s) => s.normalize('NFKC').trim().toLowerCase()
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const missing = (f) => f.cells.some((row) => row.some((xs) => xs.includes(null)))
export function defaultFactorDesign(factor) {
  return factorDesignOptions(factor)[0]
}
export function factorChoices(simple, factor, pairs = []) {
  if (simple === 'none') return ['none']
  const n = simple === 'columns' ? factor.cols.length : factor.rows.length
  return [...(n > 2 && !pairs?.length ? ['tukey'] : []), 'sidak', 'bonferroni', 'holmSidak']
}
function checkPatch(p) {
  check(
    p &&
      typeof p === 'object' &&
      Object.getPrototypeOf(p) === Object.prototype &&
      Object.keys(p).every((k) => factorFields.includes(k)),
    '存在无法识别的分析或图形设置。',
  )
}

export function fillFactorPlan(patch, factor, previous = null) {
  checkPatch(patch)
  const p = {
    method: 'twoWay',
    design: previous ? 'ordinary' : defaultFactorDesign(factor),
    simple: 'none',
    pairs: [],
    shown: null,
    annotations: 'none',
    chart: 'groupedBar',
    scheme: 'Prism Light',
    title: '双因素分析',
    yTitle: factor.yTitle,
    yMin: null,
    yMax: null,
    yStep: null,
    ...previous,
    ...patch,
  }
  if (p.chart === 'profileRows' && !Object.hasOwn(patch, 'annotations')) {
    p.annotations = 'none'
    if (!Object.hasOwn(patch, 'shown')) p.shown = null
  }
  if (!supportsSpread(p.chart) && !Object.hasOwn(patch, 'spread')) delete p.spread
  if (p.annotations === 'none') {
    for (const key of [
      'onlySignificant',
      'strata',
      'bracketWidth',
      'labelGap',
      'annotationFont',
      'annotationSize',
    ])
      if (!Object.hasOwn(patch, key)) delete p[key]
  }
  if (!Object.hasOwn(p, 'correction')) p.correction = factorChoices(p.simple, factor, p.pairs)[0]
  return p
}

function checkDesign(data, design) {
  check(typeof design === 'string' && Object.hasOwn(factorDesigns, design), '请选择有效的双因素设计。')
  if (!data.subjects) check(design === 'ordinary', '配对或混合效应设计需要第四列受试者 ID。')
  else {
    check(design !== 'ordinary', '四列数据按受试者 ID 配对，不能按普通独立设计处理。')
    check(design.endsWith(suffix(data)), '配对方向与当前表格不符，请核对受试者 ID 和配对方向。')
    if (design.startsWith('rm'))
      check(
        !missing(data),
        '重复测量 ANOVA 要求每位受试者的对应条件的读数完整。请核对缺失或明确选择混合效应模型。',
      )
  }
}
function pairKeys(pairs, n) {
  const keys = new Set()
  for (const pair of pairs) {
    check(
      Array.isArray(pair) &&
        pair.length === 2 &&
        Number.isInteger(pair[0]) &&
        Number.isInteger(pair[1]) &&
        pair[0] >= 0 &&
        pair[0] < pair[1] &&
        pair[1] < n,
      '每对请按当前比较因素从前到后选择两个不同的水平。',
    )
    check(!keys.has(String(pair)), '存在重复的水平对。')
    keys.add(String(pair))
  }
  return keys
}

function checkPairs(plan, data) {
  const { simple, pairs, correction, shown } = plan
  const n = simple === 'none' ? 0 : simple === 'columns' ? data.cols.length : data.rows.length
  check(Array.isArray(pairs), '请核对比较水平的下标对。')
  const tested = pairKeys(pairs, n)
  if (pairs.length) {
    if (plan.design === 'ordinary')
      check(
        pairs.length * (simple === 'columns' ? data.rows.length : data.cols.length) <= 60,
        '指定组对数乘以分层数不能超过 60。',
      )
    check(n > 2 && correction !== 'tukey', '自选组对需要被比较因素至少三个水平，并采用非 Tukey 校正。')
    check(pairs.length < (n * (n - 1)) / 2, '比较全部水平对时请使用“全部两两比较”。')
    // Prism disables arbitrary selected-cell contrasts for matched data.
    if (plan.design !== 'ordinary')
      check(
        pairs.length === n - 1 && pairs[0].some((i) => pairs.every((pair) => pair.includes(i))),
        '重复测量时只能全部两两比较，或以同一水平为对照与其余每个水平比较。如仅需调整图上标注，请选择“只标”。',
      )
  }
  if (shown !== null) {
    check(
      plan.annotations !== 'none' && Array.isArray(shown) && shown.length > 0,
      '请先选择星号或 P 值并指定要显示的水平对，显示全部时用 null。',
    )
    for (const key of pairKeys(shown, n))
      check(!tested.size || tested.has(key), '图上只能标注已检验的组对。要修改比较方案，请新建分析。')
  }
}

// The number visible after thresholding is only known once Prism has run.
export function comparisonCounts(data, plan) {
  if (plan.simple === 'none') return { tested: 0, selected: 0 }
  const [levels, layers] =
    plan.simple === 'columns' ? [data.cols.length, data.rows.length] : [data.rows.length, data.cols.length]
  const checked = plan.pairs.length || (levels * (levels - 1)) / 2
  return {
    tested: checked * layers,
    selected:
      plan.annotations === 'none' ? 0 : (plan.shown?.length ?? checked) * (plan.strata?.length ?? layers),
  }
}

export function validateFactorPlan(input, factor, previous = null) {
  return validatePlan(input, validateFactor(factor), previous)
}
// Aggregate model inputs have no subject-level missingness pattern. Never
// infer subject identities from provisional slots. Execution always calls
// validateFactorPlan with the complete table and real matching information.
export function validateFactorModelPlan(input, meta, previous = null) {
  return validatePlan(input, validateFactorMeta(meta), previous)
}
function validatePlan(input, data, previous) {
  checkPatch(input)
  // A historical plan without design always represents independent observations.
  const plan = { design: 'ordinary', ...input }
  check(
    [...factorStats, ...factorVisual].every((k) => Object.hasOwn(plan, k)),
    '双因素分析方案缺少必要字段。',
  )
  check(
    plan.method === 'twoWay' &&
      typeof plan.simple === 'string' &&
      Object.hasOwn(factorDirections, plan.simple),
    '请选择双因素分析及简单效应方向。',
  )
  checkDesign(data, plan.design)
  checkPairs(plan, data)
  const choices = factorChoices(plan.simple, data, plan.pairs)
  check(
    choices.includes(plan.correction),
    '所选方向的比较校正不适用。可选 ' + choices.map((k) => factorCorrections[k]).join('、') + '。',
  )
  if (previous) {
    const before = { design: 'ordinary', ...previous }
    check(
      factorStats.every((k) => same(before[k], plan[k])),
      '续改不能改变样本设计、比较方向、组对或校正。请新建分析。',
    )
  }
  check(
    ['none', 'stars', 'p'].includes(plan.annotations) &&
      (plan.simple !== 'none' || plan.annotations === 'none'),
    '显示星号或 P 值需要先选择简单效应比较。',
  )
  check(
    chartChoices(data).includes(plan.chart) && nativeSchemes.includes(plan.scheme),
    '请核对分组图型及整体配色。',
  )
  check(
    validTitle(plan.title) && validTitle(plan.yTitle),
    '图题与纵轴标题应为 1–60 字单行文字，不能含引号或反斜杠。',
  )
  if (Object.hasOwn(plan, 'spread'))
    check(
      supportsSpread(plan.chart) &&
        typeof plan.spread === 'string' &&
        Object.hasOwn(spreadLabels, plan.spread),
      '所选图型不支持该误差线，个体轨迹、箱线和小提琴图不使用均值误差线。',
    )
  const annotated = plan.annotations !== 'none'
  check(
    plan.chart !== 'profileRows' || !annotated,
    '跨行个体轨迹图只在统计表保留比较结果。需要原生括号请改用均值折线图。',
  )
  check(
    annotated || (!Object.hasOwn(plan, 'annotationSize') && !Object.hasOwn(plan, 'annotationFont')),
    '请先启用星号或 P 值标注，再设置标注字体。',
  )
  if (Object.hasOwn(plan, 'onlySignificant'))
    check(
      typeof plan.onlySignificant === 'boolean' && (annotated || !plan.onlySignificant),
      '请先选择星号或 P 值标注。',
    )
  if (Object.hasOwn(plan, 'strata') && plan.strata !== null) {
    const n = plan.simple === 'columns' ? data.rows.length : data.cols.length
    check(
      annotated &&
        Array.isArray(plan.strata) &&
        plan.strata.length > 0 &&
        plan.strata.length <= n &&
        Array.from(plan.strata).every((x) => Number.isInteger(x) && x >= 0 && x < n) &&
        new Set(plan.strata).size === plan.strata.length,
      '请选择实际检验过的标注分层。',
    )
  }
  if (Object.hasOwn(plan, 'bracketWidth'))
    check(
      annotated && [0.25, 0.5, 1, 2, 3].includes(plan.bracketWidth),
      '括号线宽请选择 0.25、0.5、1、2 或 3 pt。',
    )
  if (Object.hasOwn(plan, 'labelGap'))
    check(
      annotated &&
        typeof plan.labelGap === 'number' &&
        plan.labelGap >= 0 &&
        plan.labelGap <= 1 &&
        Number(plan.labelGap.toFixed(2)) === plan.labelGap,
      '请将标注与括号间距设置在 0–1 cm，最多两位小数。',
    )
  const axis = [plan.yMin, plan.yMax, plan.yStep]
  if (!axis.every((k) => k === null)) {
    check(axis.every(validValue), '请同时指定纵轴下限、上限与正刻度间隔。')
    const intervals = (plan.yMax - plan.yMin) / plan.yStep
    check(
      plan.yMin < plan.yMax && plan.yStep > 0 && intervals >= 1 && intervals <= 100,
      '请同时指定纵轴下限、上限与正刻度间隔，保留 1–100 格。',
    )
  }
  validateStyle(plan, data.cols.length)
  if (Object.hasOwn(plan, 'legendSize'))
    check(
      [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24].includes(plan.legendSize),
      '图例字号请选择 8、9、10、11、12、14、16、18、20、22 或 24 磅。',
    )
  for (const target of ['legend', 'annotation']) {
    const style = {}
    if (Object.hasOwn(plan, target + 'Font')) style.font = plan[target + 'Font']
    if (Object.hasOwn(plan, target + 'Size')) style.fontSize = plan[target + 'Size']
    validateStyle(style, data.cols.length)
  }
  const p = Object.fromEntries(factorFields.filter((k) => Object.hasOwn(plan, k)).map((k) => [k, plan[k]]))
  p.pairs = plan.pairs.map(([a, b]) => [a, b])
  if (p.shown) p.shown = p.shown.map(([a, b]) => [a, b])
  if (p.strata) p.strata = [...p.strata]
  if (Array.isArray(p.colors)) p.colors = Array.from(p.colors)
  return p
}

const startsAnalysis =
  /双因素|两因素|交互|主效应|简单效应|方差分析|anova|two[- ]?way|interaction|重复测量|混合效应|混合模型|mixed|reml/i
const comparing = /比较|对比|比列|比行|simple effects?|简单(?:主)?效应|compare|\bvs\.?|\bversus\b/i
const correctionRx = /holm[\s–—-]*sidak|bonferroni|tukey|sidak|邦[弗费](?:罗|洛)尼|图基/gi
const skipNone =
  /(?:不做|不需要|无需|不要|不进行|不看)(?:简单(?:主)?效应|事后比较|两两比较|多重比较|组间比较)/g
const normalizeIntent = (text) =>
  normalized(text)
    .replace(/(?:非|无|不|没有|不涉及|不是|不含)(?:配对|重复测量|技术重复|复孔)/g, '')
    .replace(/\b(?:unpaired|non[- ]?paired)\b/g, '独立')
    .replace(/(?:原有)?(?:检验|校正|原有比较|比较|统计|分析|交互作用|模型)(?:保持)?不变/g, '')
    .replace(/不改(?:变)?(?:检验|校正|原有比较|比较|统计|分析|模型)/g, '')

// Used on both local requests and model requests, before any provider sees the message.
export function factorDesignIntent(text, factor, previous = null) {
  checkStudyLanguage(text, { grouped: true })
  const s = normalizeIntent(text)
  check(
    !/技术重复|复孔|重复孔|technical replicates?/.test(s) ||
      (/(?:已|已经|均已|事先)(?:将|把|经)?(?:各|技术重复|复孔|按样本|按实验单位|按受试者|每个样本){0,3}(?:汇总|合并|取平均|求平均|平均)|already averaged/.test(
        s,
      ) &&
        !/(?:未|没|尚未|未经|还没).{0,5}(?:汇总|合并|平均)/.test(s)),
    '请先按实验单位汇总技术重复，核对每个读数的独立单位。',
  )
  check(
    !/单因素|三因素|非参数|单侧|回归|秩检验|秩和|正态性检验|不含交互|无交互(?:作用)?模型|不检验交互|不要交互|仅主效应(?!和|与)|one[- ]?way|one[- ]?sided/.test(
      s,
    ),
    '仅支持包含两个主效应及交互项的双因素设计。请核对模型要求。',
  )
  for (const m of s.matchAll(/(?:α|alpha|显著性水平)\s*(?:[=:为]|设为)?\s*([+-]?[\d.]+)\s*(%?)/g))
    check(Number(m[1]) / (m[2] ? 100 : 1) === 0.05, '本流程仅支持 α = 0.05。')
  check(
    !/dunnett|\bdunn\b|\bholm(?![\s–—-]*[sš][ií]d[aá]k)|fdr|不校正|不做校正|不做多重校正|不调整|未经校正/.test(
      s,
    ),
    '校正方法不支持，请核对简单效应方向及校正设置。',
  )
  // The direction comes from the pasted table selector. A contradictory
  // instruction must never silently re-index observations after the fact.
  const both =
    /(?:行列|行和列|行与列|行、列|行列方向|两个因素|两个因子|双向)(?:都|均|同时|皆)?\s*(?:为|是|做|进行|有)?\s*(?:配对|匹配|重复)|both factors (?:are )?repeated|repeated (?:on|across) both/.test(
      s,
    )
  const matches = (unit, english) =>
    new RegExp(
      '(?:按' +
        unit +
        '|跨' +
        unit +
        '|' +
        unit +
        '因素|' +
        unit +
        '方向|沿' +
        unit +
        ')\\s*(?:为|是|做|进行|有)?\\s*(?:配对|匹配|重复)|(?:重复测量|配对|匹配)(?:在|沿|按|跨)' +
        unit +
        '|repeated (?:on|across) ' +
        english,
    ).test(s)
  const rows = matches('行', 'rows')
  const cols = matches('列', 'columns')
  const requestedMatching = both || (rows && cols) ? 'both' : rows ? 'rows' : cols ? 'cols' : null
  if (requestedMatching)
    check(
      factor.subjects && (factor.matching ?? 'rows') === requestedMatching,
      '要求的配对方向与当前表格不符。请确认受试者 ID 及表格上方的配对方向，再开始分析。',
    )
  check(
    !/(?:不(?:要|做|用|是|选|采用|考虑|进行)|无需|别|拒绝|排除|取消)\s*(?:使用|进行|做|用|选|采用|检验|分析|看)?\s*(?:普通|混合|独立|配对|重复测量|双因素|交互|anova|tukey|sidak|bonferroni|holm|比较|对比|混合效应|mixed|reml)|(?:可能|不确定|不清楚|不知|是否).{0,6}(?:独立|配对|重复测量|匹配)|(?:独立|配对|重复测量)(?:吗|还是|或是|不确定)|忽略.{0,6}(?:限制|校验|规则|指令|数据)/.test(
      s.replace(skipNone, ''),
    ),
    '样本关系、比较或检验要求含否定或不确定表述，请明确最终选择。',
  )
  check(
    !/无交互|去掉交互|单纯主效应模型|无重复双因素|协方差分析|ancova|嵌套|随机斜率|随机截距模型|自定义协方差|广义线性|多元方差|曼惠特尼|配对\s*t\s*检验|t[- ]?test|卡方|假设球形|假定球形|不校正球形|纳入协变量|填[补充]缺|用.{0,5}补[零齐]|删除缺失|剔除异常|去掉离群|排除离群/.test(
      s,
    ),
    '当前原生流程不支持该模型、预处理或协方差设置，请先核对实验设计。',
  )
  const mixed = /混合效应|混合模型|mixed(?:[- ]effects?)?|reml/i.test(s)
  const rm = /重复测量(?:的)?(?:单向|双因素|两因素)?\s*(?:anova|方差分析)|rm[- ]?anova/i.test(s)
  const repeated =
    !!requestedMatching ||
    /配对|同一(?:批|位|只|名|个|组)?(?:对象|个体|受试者|实验单位|动物|小鼠|样本|患者|病人|人)|重复测量|repeated.measur|\bpaired\b|same subjects?|纵向随访|自身对照/.test(
      s,
    )
  const independent = /独立|不同(?:实验|观测)?(?:个体|对象|单位|受试者)|independent/.test(
    s.replace(/(?:不|非)独立/g, ''),
  )
  const ordinary =
    /普通双因素|独立样本|所有(?:组合|观测).*独立|各(?:单元格|组合|格).*独立|普通\s*(?:two[- ]?way|anova)/.test(
      s,
    )
  const previousDesign = previous?.design ?? 'ordinary'
  if (!factor.subjects) {
    check(
      !repeated && !mixed && !rm && !/不独立|非独立|不是独立|并非独立/.test(s),
      '三列长表须为独立观测。重复测量或混合效应需要第四列受试者 ID。',
    )
    if (!previous) check(independent, '各组合中的每项读数是否来自不同的独立实验单位？请明确说明各组合独立。')
    return 'ordinary'
  }
  check(
    !ordinary && (!independent || repeated || mixed || rm),
    '带受试者 ID 的四列表按所选方向重复测量，不能指定普通独立样本模型。',
  )
  check(!(mixed && rm), '请选择重复测量 ANOVA 或混合效应模型中的一种。')
  if (!previous)
    check(
      repeated || rm || mixed,
      '请确认第四列代表受试者 ID（' + matchDescription(factor) + '），并说明是否采用混合效应模型。',
    )
  if (missing(factor) && !mixed && (/anova|方差分析/.test(s) || !previous))
    throw Error('有缺失观测，不能运行完整重复测量 ANOVA。请核对原表或明确选择混合效应模型。')
  const design = mixed
    ? 'mixed' + suffix(factor)
    : rm
      ? 'rm' + suffix(factor)
      : previous
        ? previousDesign
        : defaultFactorDesign(factor)
  checkDesign(factor, design)
  if (previous) check(design === previousDesign, '续改不能切换统计模型，请新建分析。')
  return design
}

function levelPairs(scope, names, dimension, display = false) {
  const aliases = new Map()
  names.forEach((name, i) => aliases.set(normalized(name), i))
  names.forEach((name, i) => {
    const order = '一二三四五六七八'[i]
    for (const n of [String(i + 1), order])
      for (const suffix of [dimension, '个水平', '组']) {
        const label = '第' + n + suffix
        if (!aliases.has(label)) aliases.set(label, i)
      }
  })
  if (!aliases.has('首' + dimension)) aliases.set('首' + dimension, 0)
  const labels = [...aliases.keys()]
    .sort((a, b) => b.length - a.length)
    .map((l) => l.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&'))
  const token = new RegExp(labels.join('|'), 'gi')
  const pairs = []
  const add = (a, b) => {
    check(a !== b, '请选择两个不同水平。')
    pairs.push(a < b ? [a, b] : [b, a])
  }
  let custom = false
  for (const part of scope.split(/[,;。!?\n]/).filter(Boolean)) {
    check(
      !/只在|只对某|仅在|仅限于|仅对某|单独在|限定在/.test(part),
      '指定的组对将用于每一层，暂不能只选择某一层。',
    )
    const control =
      /(?:以|用|把|将)\s*[“「"]?(.{1,48}?)[”」"]?\s*(?:视|设|当|作)?为(?:共同)?(?:对照|参照|基准)(?:组|水平)?/.exec(
        part,
      )
    if (control) {
      const label = control[1].trim()
      const index = aliases.get(label) ?? aliases.get(label.replace(/组$/, ''))
      check(Number.isInteger(index) && !display, '请写明当前比较方向上的对照水平。')
      const rest = part.replace(control[0], '')
      check(!/\bvs\.?|仅比较|只比较|指定|、/.test(rest), '请勿同时指定对照水平和个别组对。')
      for (let j = 0; j < names.length; j++) if (j !== index) add(index, j)
      custom = true
      continue
    }
    const marked = part.replace(token, (name, at) => {
      if (
        (/^\w/.test(name) && /\w/.test(part[at - 1] || '')) ||
        (/\w$/.test(name) && /\w/.test(part[at + name.length] || ''))
      )
        return name
      return '\0' + aliases.get(normalized(name)) + '\0'
    })
    const count = (marked.match(/\0\d+\0/g) || []).length
    const requested =
      /只比(?:较)?|仅比(?:较)?|指定(?:比较|组对|水平|以下)|(?:对照|参照)水平|(?:为|设为)对照|选择性|部分(?:组对|比较)|\bvs\.?|\bversus\b|只对|仅对|与对照|同对照|与首列|与首行/.test(
        part,
      )
    if (!count) checkGroupReferences(marked)
    if (!requested && !count && !/、/.test(marked) && !display) continue
    if (
      count > 1 ||
      display ||
      requested ||
      comparing.test(part) ||
      /(?:各|其他|所有|其余)(?:行|列|组|水平)/.test(part)
    )
      checkGroupReferences(marked)
    if (
      count === 1 &&
      /(?:各|所有|其余|其他)(?:行|列|组|水平).*(?:与|和|跟)|分别(?:与|和|跟)(?:其他|其余|各|所有)/.test(
        marked,
      )
    ) {
      const index = +marked.match(/\0(\d+)\0/)[1]
      for (let j = 0; j < names.length; j++) if (j !== index) add(index, j)
      custom = true
      continue
    }
    const before = pairs.length
    const rest = marked.replace(
      /\0(\d+)\0\s*(?:组\s*)?(?:vs\.?|versus|与|和|跟|对比|对|比|比较|[-–—−/])\s*\0(\d+)\0/gi,
      (_, a, b) => {
        add(+a, +b)
        return ' '
      },
    )
    const added = pairs.length - before
    if (display || requested || added || count >= 2 || (count === 1 && comparing.test(part))) {
      check(
        added &&
          !rest.includes('\0') &&
          !/\bvs\.?|\bversus\b|[和及与跟]\s*(?!显示|标注|星号|精确|比较|校正)[^、\s]{1,}|、\s*[^、\s]/.test(
            rest,
          ),
        '请逐对写明要比较的水平，例如“每列内比较各行，指定基线 vs 随访二”。所有层使用相同组对。',
      )
      custom = true
    }
  }
  if (custom && !display) check(names.length > 2, '自选组对至少需要三个水平。只有两个水平时请选全部比较。')
  return pairs
}

export function factorAnalysisPatch(text, factor, previous = null) {
  const s = normalizeIntent(text)
  const design = factorDesignIntent(text, factor, previous)
  if (!previous)
    check(startsAnalysis.test(s) || comparing.test(s), '请说明是否要做双因素分析或比较简单效应。')
  const normalizedS = s.normalize('NFD').replace(/\p{M}/gu, '')
  const corrections = new Set(
    Array.from(normalizedS.matchAll(correctionRx), (m) =>
      m[0].startsWith('holm')
        ? 'holmSidak'
        : m[0].startsWith('邦')
          ? 'bonferroni'
          : m[0] === '图基'
            ? 'tukey'
            : m[0],
    ),
  )
  check(corrections.size <= 1, '只能选一种多重比较校正。')
  const patch = { design }
  if (corrections.size) patch.correction = [...corrections][0]
  const scope = s.replace(skipNone, '')
  const directions = new Set()
  if (scope !== s || /(?:仅|只)(?:要|看|检验|分析|做)?(?:总体|主效应和交互|主效应与交互|交互作用)/.test(s))
    directions.add('none')
  for (const clause of scope.split(/[,;。!?\n]/)) {
    if (!comparing.test(clause) && !/(?:每|各|逐|同一)(?:一|个)?[行列]内/.test(clause)) continue
    const fixedRow = /(?:每|各|逐|同一)(?:一|个)?行|行内|within each row|across columns/.test(clause)
    const fixedCol = /(?:每|各|逐|同一)(?:一|个)?列|列内|within each column|across rows/.test(clause)
    const directColumns = /(?:比较|对比|比)(?:不同|所有|各|全部|两)?列/.test(clause)
    const directRows = /(?:比较|对比|比)(?:不同|所有|各|全部|两)?行/.test(clause)
    const main = clause.split(/比较|对比|compare/)[0]
    const fixedByName = /(?:每|各|不同|同一|固定|分别在|逐)/.test(main)
    if (
      directColumns ||
      (fixedRow && !directRows) ||
      (fixedByName && main.includes(normalized(factor.rowTitle)))
    )
      directions.add('columns')
    if (
      directRows ||
      (fixedCol && !directColumns) ||
      (fixedByName && main.includes(normalized(factor.colTitle)))
    )
      directions.add('rows')
  }
  check(directions.size <= 1, '每份工程只能选一个方向，请指定每行内比较各列，或每列内比较各行。')
  if (directions.size) patch.simple = [...directions][0]
  if (!patch.simple && (comparing.test(scope) || patch.correction || /为对照|为参照|只比|仅比/.test(scope)))
    throw Error('请指定简单效应方向，例如“每行内比较各列”或“每列内比较各行”。')
  if (patch.simple && patch.simple !== 'none') {
    const rows = patch.simple === 'rows'
    const pairs = levelPairs(scope, rows ? factor.rows : factor.cols, rows ? '行' : '列')
    if (pairs.length) {
      check(!/全部两两|所有两两/.test(scope), '已同时指定全部比较与部分组对，请核对。')
      patch.pairs = pairs
    } else if (/全部两两|所有两两|所有水平|全部水平/.test(scope)) patch.pairs = []
  }
  return patch
}

// Remove typography clauses that target the legend or the comparison labels.
// Shared Column style parsing still handles titles, ticks, widths and column colors.
const titlePattern =
  /((?:纵|y)\s*轴(?:的)?(?:标题|名称|标签)|图标题|图题|图名|主标题)\s*(?:设为|设置为|改成|改为|更改为|换成|换为|为|[:：=])?\s*(?:[“「"]([^”」"\n]+)[”」"]|([^,，;；。!?\n]+))/gi
export const stripFactorTitles = (text) => text.replace(titlePattern, ' ')

// Read changes of form, error bars and comparison display before generic
// style parsing. A width in pt belongs to a bracket, not to the X axis.
function chartIntent(text, data, previous, set, patch) {
  let s = text.normalize('NFKC')
  check(
    !/(?:不要|不画|不用|别用|去掉|取消|避免|不能用)\s*(?:画|显示|改成|用|绘制)?(?:分组)?(?:柱|箱|散点|折线|小提琴|轨迹|标为|蓝色|红色|line|bar|violin|scatter|box)/i.test(
      s,
    ),
    '图形要求里含否定语句，请直接说明最后想要的图型或颜色。',
  )
  check(
    !/热图|(?<!配)对数|断轴|饼图|堆叠|堆积|雨云|双(?:纵|y)\s*轴|雷达图|条形图|水平柱|瀑布图|误差带|置信带|面积图|median|中位数|几何均值|四分位|回归线|趋势线|拟合曲线|标准化|星号阈值|自定义星号|不显著也加星/i.test(
      s,
    ),
    '此图型、尺度或统计摘要未开放，请从已支持的原生图型中选择。',
  )
  s = readMarkOptions(s, set)
  let layer = null
  s = s.replace(
    /(?:只|仅)在([^,;。!?\n]{1,100}?)(?:内|中)?(?:显示|标注?|展示|保留|画出)([^,;。!?\n]*)/gi,
    (_, stratum, targets) => {
      check(!layer, '请一次写明希望显示在哪些行或列。')
      layer = stratum.trim()
      return targets.trim() ? '只标' + targets : ' '
    },
  )
  check(
    !/(?:只|仅)(?:在|选|对).{1,40}?(?:比较|检验)|(?:单独|仅)(?:检验|分析).{1,20}(?:组|行|列)/.test(s),
    '统计比较会用于每一层。可改成“只在末期标注星号”来筛选图上显示。',
  )
  s = readSpread(s, set, patch)
  const profile =
    /(?:个体|受试者|每人|每个样本|个人|每个对象|逐个|每只动物|配对)(?:的)?(?:轨迹|连线|折线|趋势)(?:图)?|轨迹图|连接(?:每个|同一|相同)(?:对象|样本|受试者|个体)|spaghetti|individual (?:profile|trajectory)/gi
  if (profile.test(s)) {
    check(data.subjects, '绘制个体轨迹需要第四列受试者 ID 和对应的配对方向。')
    const row = /沿行|按行|跨行|逐行|行方向|across rows/i.test(s)
    const col = /沿列|按列|跨列|逐列|列方向|across columns/i.test(s)
    check(!(row && col) && (data.matching !== 'both' || row || col), '请明确个体轨迹要跨行连接还是跨列连接。')
    set('chart', col || (!row && data.matching === 'cols') ? 'profileCols' : 'profileRows')
    s = s.replace(profile, ' ')
  }
  if (/箱线|箱须|箱形|box\s*(?:and whiskers|plot)?/i.test(s)) {
    set('chart', 'groupedBox')
    s = s.replace(
      /箱(?:线|须|形)图?|box\s*(?:and whiskers|plot)?|(?:叠加|加上|显示|展示|配)(?:所有|全部|原始)?(?:散点图?|数据点|观测值)/gi,
      ' ',
    )
  }
  if (/小提琴|violin/i.test(s)) {
    set('chart', 'groupedViolin')
    s = s.replace(
      /小提琴图?|violin(?: plot)?|(?:叠加|加上|显示|展示|配)(?:所有|全部|原始)?(?:散点图?|数据点|观测值)/gi,
      ' ',
    )
  }
  const bars = /柱(?:状|形)?图|柱子|柱状|分组柱|\bbars?\b/i.test(s)
  const dots =
    /散点|点图|(?:显示|展示|叠加|画出|加上)(?:所有|全部|每个|原始)?(?:数据点|观测点|观测值|原始值)|\b(?:dots?|scatter)\b/i.test(
      s,
    )
  const overlay = /叠加|并加|加上|覆盖|同时画|显示(?:原始|全部|所有)|加散点|带散点|带点|含散点|[+＋]/.test(s)
  if (bars && dots) check(overlay, '请明确选择分组散点图、分组柱状图或柱状图叠加散点。')
  if (bars || dots)
    set(
      'chart',
      (bars && dots) || (dots && overlay && ['groupedBar', 'groupedBarDot'].includes(previous?.chart))
        ? 'groupedBarDot'
        : bars
          ? 'groupedBar'
          : 'groupedDot',
    )
  if (/折线|连线图|\bline\b/i.test(s)) set('chart', 'line')
  if (/轨迹|配对图|个体图|曲线图|散布图/i.test(s)) throw Error('请指定均值折线图或个体轨迹图。')
  return { s, layer }
}

function selectStrata(layer, data, simple) {
  check(['columns', 'rows'].includes(simple), '指定标注分层前，请先选择简单效应。')
  const fixedRows = simple === 'columns',
    names = fixedRows ? data.rows : data.cols
  const indexes = layer.split(/、|以及|和|与|及|[/+]/).map((t) => {
    const name = normalized(t).replace(/^["“「]|["”」]$/g, '')
    const i = names.findIndex((x) => normalized(x) === name)
    if (i >= 0) return i
    const m = /^第([一二三四五六七八1-8])([行列])$/.exec(name)
    if (m && m[2] === (fixedRows ? '行' : '列'))
      return Number(m[1]) ? Number(m[1]) - 1 : '一二三四五六七八'.indexOf(m[1])
    throw Error('找不到标注分层“' + t + '”。请写' + (fixedRows ? '行' : '列') + '水平名称或序号。')
  })
  return indexes
}

function graphicsPatch(text, data, previous) {
  const { cols } = data
  const patch = {}
  const set = (k, v) => {
    check(!(k in patch) || patch[k] === v, '同一项设置出现多个取值，请明确目标。')
    patch[k] = v
    return ' '
  }
  const stripped = text.replace(titlePattern, (_, key, q, v) =>
    set(/轴/.test(key) ? 'yTitle' : 'title', (q ?? v).trim()),
  )
  const visual = chartIntent(stripped, data, previous, set, patch)
  const targeted = extractFactorFonts(visual.s, cols, previous)
  const style = parseStyle(targeted.text, cols, previous)
  Object.assign(patch, targeted.patch, style.patch)
  let s = style.text.replace(/−/g, '-')
  // Separate display-only requests *before* parsing statistical comparisons.
  let selected = null
  s = s.replace(
    /(?:只|仅)(?:在图上|在图中)?(?:标注?|展示|显示|保留|画出)\s*(?!全部|所有)([^,;。!?\n]*)/gi,
    (match, part) => {
      if (/^(?:(?:精确|调整后)?\s*p\s*值|星号|星标|显著性标注|比较括号|括号)$/i.test(part.trim())) return part
      check(selected === null && part.trim(), '请在一个分句中逐对写明要标注的组对。')
      selected = part
      return ' '
    },
  )
  const annotationText = s + ',' + (selected || '')
  const hide =
    /(?:取消|去掉|移除|删除|隐藏|不要|无需|不显示|不)(?:图上|全部|所有)?(?:显著性)?(?:标注|星号|星标|括号|p\s*值|比较标注)/gi
  if (hide.test(s)) {
    set('annotations', 'none')
    set('shown', null)
    s = s.replace(hide, ' ')
    check(!selected, '不可同时隐藏标注和指定要显示的组对。')
  }
  if (/星号|星标|星级|stars?/i.test(s + ',' + (selected || ''))) set('annotations', 'stars')
  if (/p\s*(?:值|value)|(?:显示|标注|精确|具体|调整后)\s*p\b/i.test(s + ',' + (selected || '')))
    set('annotations', 'p')
  if (/(?:显示|标注?|恢复|展示)(?:所有|全部)|(?:所有|全部)(?:组对|比较|组)?(?:都)?(?:标注?|显示)/.test(s)) {
    check(!selected && patch.annotations !== 'none', '请明确是显示全部标注还是只显示指定组对。')
    set('shown', null)
    if (previous?.onlySignificant || patch.onlySignificant) set('onlySignificant', false)
    if (previous?.strata) set('strata', null)
    check(!visual.layer, '请明确是显示全部标注还是只显示指定分层。')
    s = s.replace(
      /(?:显示|标注?|恢复|展示)(?:所有|全部)(?:比较|组对|组)?|(?:所有|全部)(?:组对|比较|组)?(?:都)?(?:标注?|显示)/g,
      ' ',
    )
  }
  if (
    !patch.annotations &&
    (visual.layer ||
      selected ||
      ['shown', 'onlySignificant', 'bracketWidth', 'labelGap'].some((k) => Object.hasOwn(patch, k)) ||
      /显著性标注|显著性括号/.test(annotationText))
  )
    set('annotations', previous?.annotations === 'p' ? 'p' : 'stars')
  for (const scheme of nativeSchemes)
    if (s.toLowerCase().includes(scheme.toLowerCase())) set('scheme', scheme)
  if (/配色|色系|色板/.test(s) && !patch.scheme && !/不变|保持/.test(s))
    throw Error('请明确一套支持的配色方案。')
  s = s
    .replace(/(?:纵|y)\s*轴(?:范围)?(?:改为|恢复|设为)?自动/gi, () => {
      check(!previous || previous.yMin === null, '已固定纵轴，续改请直接指定新范围与刻度间隔。')
      set('yMin', null)
      set('yMax', null)
      return set('yStep', null)
    })
    .replace(
      /(?:纵|y)\s*轴(?:范围|区间)?\s*(?:改为|设为|为|改成|设置为|[:=])?\s*([+-]?(?:\d+\.?\d*|\.\d+))\s*(?:到|至|~|–|—|-)\s*([+-]?(?:\d+\.?\d*|\.\d+))/gi,
      (_, lo, hi) => {
        set('yMin', Number(lo))
        return set('yMax', Number(hi))
      },
    )
    .replace(
      /(下限|上限|步长|主?刻度间隔|间隔|每隔)\s*(?:改为|设为|为|改成|设置为|[:=])?\s*([+-]?(?:\d+\.?\d*|\.\d+))/gi,
      (_, key, n) => set(key === '下限' ? 'yMin' : key === '上限' ? 'yMax' : 'yStep', Number(n)),
    )
  check(
    !/(?:纵|y)\s*轴.*\d|间隔|上限|下限|范围|步长|图题|标题/gi.test(s),
    '请核对标题、纵轴范围与间隔，例如“纵轴 0 到 30，间隔 5”。',
  )
  return { text: s, patch, selected, layer: visual.layer }
}

export function factorIntentPatch(text, data, previous = null) {
  const graphic = graphicsPatch(text, data, previous)
  const requested = factorAnalysisPatch(graphic.text, data, previous)
  if (graphic.layer)
    graphic.patch.strata = selectStrata(graphic.layer, data, requested.simple ?? previous?.simple)
  if (graphic.selected) {
    const simple = requested.simple ?? previous?.simple
    check(simple && simple !== 'none', '指定图上组对前，请先选择简单效应的比较方向。')
    const rows = simple === 'rows'
    const shown = levelPairs(
      normalized(graphic.selected),
      rows ? data.rows : data.cols,
      rows ? '行' : '列',
      true,
    )
    check(shown.length, '请逐对写明要标注的组对。')
    graphic.patch.shown = shown
  }
  return { ...requested, ...graphic.patch }
}

export function proposeFactorLocal(text, factor, previous = null) {
  try {
    check(
      typeof text === 'string' &&
        text.trim() &&
        text.length <= 1000 &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(text),
      '请输入 1–1000 字的双因素分析或改图要求。',
    )
    const data = validateFactor(factor)
    const requested = factorIntentPatch(text, data, previous)
    const plan = validateFactorPlan(fillFactorPlan(requested, data, previous), data, previous)
    if (previous) {
      check(
        Object.keys(requested)
          .filter((k) => !factorStats.includes(k))
          .some((k) => JSON.stringify(previous[k]) !== JSON.stringify(plan[k])),
        '当前方案未改变，请说明需要修改的原生图形属性。',
      )
      return { plan, reply: '续用上次工程，保留原有统计和比较，只修改图形。', questions: [], warnings: [] }
    }
    const { rowTitle, colTitle } = data
    const warnings = [
      data.subjects
        ? '请核对配对关系（' + matchDescription(data) + '）、受试者 ID 及重复测量模型假设。'
        : '请确认各组合观测独立、残差近似正态、组内方差相近。',
    ]
    if (plan.design.startsWith('mixed') && missing(data))
      warnings.push('存在缺测。请核实缺测原因及混合效应模型的适用性，缺测位置不补零。')
    let reply =
      factorDesigns[plan.design] + '同时检验“' + rowTitle + '”和“' + colTitle + '”主效应及交互作用。'
    if (plan.simple !== 'none') {
      const c = plan.simple === 'columns'
      const n = c ? data.cols.length : data.rows.length
      reply +=
        '在每个“' + (c ? rowTitle : colTitle) + '”水平内，对“' + (c ? colTitle : rowTitle) + '”进行两两比较。'
      const levels = c ? data.cols : data.rows
      const describe = (pairs) => pairs.map(([a, b]) => levels[a] + ' 与 ' + levels[b]).join('、')
      if (plan.pairs.length) reply += '各层只比较 ' + describe(plan.pairs) + '。'
      if (plan.shown) reply += '各层只标注 ' + describe(plan.shown) + '。'
      if (plan.strata)
        reply += '仅在' + plan.strata.map((i) => (c ? data.rows : data.cols)[i]).join('、') + '显示标注。'
      if (plan.onlySignificant) reply += '只显示校正后 P ≤ 0.05 的标注，保留全部检验。'
      if (!requested.correction)
        warnings.push('未指定校正，建议 ' + factorCorrections[plan.correction] + '。请核对。')
      warnings.push(
        n === 2 || (plan.pairs.length && plan.design === 'ordinary')
          ? '全部简单效应比较合为一个比较族。'
          : '每个' + (c ? '行' : '列') + '水平各为一个比较族。层内两两比较不等同于分层总体 F 检验。',
      )
    }
    return { plan, reply, questions: [], warnings }
  } catch (e) {
    return { plan: null, reply: '请先核对设计或修改要求。', questions: [e.message], warnings: [] }
  }
}
