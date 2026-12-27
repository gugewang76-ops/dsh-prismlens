import { columnDisplay, cleanColumnDisplay } from './native-display.js'
import {
  checkStudyLanguage,
  checkGroupReferences,
  groupReferenceWarning,
  nonNormalHint,
  unequalHint,
} from './study-language.js'
import {
  fillNativePlan,
  validateNativePlan,
  nativeMethods,
  nativeCorrections,
  isMatched,
} from './native-plan.js'
import { parseStyle, validateStyle } from './native-style.js'
// A side-effect-free planner. No Prism commands or defaults are inferred here.
// Treat a warning as a stop condition; review the complete plan before execution.
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const key = ([a, b]) => (a < b ? a + '/' + b : b + '/' + a)
const norm = (s) => s.normalize('NFKC').trim().toLowerCase()
const escape = (s) => s.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')
const aliases = [
  ['control', 'ctrl', '对照', '对照组'],
  ['model', '模型', '模型组'],
  ['low', '低剂量', '低剂量组', '低组'],
  ['high', '高剂量', '高剂量组', '高组'],
]
const reject = (message) => {
  throw new Error(message)
}
const schemes = [
  ['Prism Light', /\bprism[\s-]*light\b|Prism\s*浅色/gi],
  ['Viridis', /\bviridis\b/gi],
  ['Colorblind Safe', /\bcolor[\s-]*blind[\s-]*safe\b|色盲(?:安全|友好)/gi],
  ['Black and White', /\bblack\s*(?:and|&)\s*white\b|黑白/gi],
  ['Ocean', /\bocean\b|海洋(?:色系|蓝)?/gi],
  ['Flames', /\bflames\b|火焰(?:色系)?/gi],
]
const charts = [
  ['dot', /散点图?|点图|\bdot(?:\s*plot)?\b/gi],
  ['bar', /柱状?图|条形图|\bbar(?:\s*chart)?\b/gi],
  ['box', /箱线图?|箱须图?|盒须图?|\bbox(?:\s*plot)?\b/gi],
]
const validTitle = (s) =>
  typeof s === 'string' &&
  s.trim() &&
  s.length <= 100 &&
  !/["“”\\\x00-\x1f\x7f-\x9f\u2028\u2029\ud800-\udfff\ufffe\uffff]/u.test(s)

function makeTokenizer(groups) {
  if (
    !Array.isArray(groups) ||
    groups.length < 2 ||
    groups.length > 64 ||
    groups.some((g) => typeof g !== 'string' || !norm(g) || g.length > 120 || /[\x00-\x1f\x7f]/.test(g))
  )
    reject('请提供 2 至 64 列有效组名。')
  const names = groups.map(norm)
  if (new Set(names).size !== names.length) reject('有组名在忽略大小写或全角差异后重复。')
  const tokens = new Map(names.map((n, i) => [n, i]))
  names.forEach((_, i) => {
    for (const index of [String(i + 1), '一二三四五六七八九十'[i]].filter(Boolean))
      for (const unit of ['组', '列']) {
        const alias = '第' + index + unit
        if (!tokens.has(alias)) tokens.set(alias, i)
      }
  })
  for (const family of aliases) {
    const matches = names.flatMap((name, i) => (family.includes(name) ? [i] : []))
    if (matches.length === 1) for (const name of family) tokens.set(name, matches[0])
  }
  const re = new RegExp(
    [...tokens.keys()]
      .sort((a, b) => b.length - a.length)
      .map(escape)
      .join('|'),
    'ig',
  )
  return (s) =>
    s.replace(re, (name, i) => {
      if (
        (/^\w/.test(name) && /\w/.test(s[i - 1] || '')) ||
        (/\w$/.test(name) && /\w/.test(s[i + name.length] || ''))
      )
        return name
      return '\0' + tokens.get(norm(name)) + '\0'
    })
}

function checkPairs(list, n) {
  if (!Array.isArray(list) || list.length > (n * (n - 1)) / 2)
    reject('请检查比较数量，不能超过不同组对的总数。')
  const used = new Set()
  for (const pair of list) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      pair.some((i) => !Number.isInteger(i) || i < 0 || i >= n) ||
      pair[0] === pair[1]
    )
      reject('组对必须由两列不同的现有组组成。')
    if (used.has(key(pair))) reject('比较列表含重复或反向重复的组对。')
    used.add(key(pair))
  }
  return used
}

function validate(plan, n) {
  validateStyle(plan, n)
  const { method, correction, chart, scheme, annotations, yMin, yMax, yStep, yTitle, pairs, shown } = plan
  if (
    (method != null && !Object.hasOwn(nativeMethods, method)) ||
    (correction != null && !Object.hasOwn(nativeCorrections, correction))
  )
    reject('无法识别方法或校正。')
  if (
    (chart != null && !charts.some(([x]) => x === chart)) ||
    (scheme != null && !schemes.some(([x]) => x === scheme)) ||
    (annotations != null && !['stars', 'p', 'none'].includes(annotations))
  )
    reject('原生图型、配色或标注设置无效。')
  if ((yTitle != null && !validTitle(yTitle)) || (plan.title != null && !validTitle(plan.title)))
    reject('纵轴标题应为 1 至 100 个可打印字符，不能含双引号或反斜杠。')
  if (
    [yMin, yMax, yStep].some((x) => x != null && !Number.isFinite(x)) ||
    (yMin != null && yMax != null && !(yMin < yMax)) ||
    (yStep != null && !(yStep > 0))
  )
    reject('纵轴上限应大于下限，刻度间隔必须为正数。')
  if (yMin != null && yMax != null && yStep != null && ((yMax - yMin) / yStep > 1000 || yStep > yMax - yMin))
    reject('请让刻度间隔落在纵轴范围内，且不超过 1000 段。')
  const inferred = pairs == null && method ? fillNativePlan(plan, n).pairs : []
  const family = checkPairs(pairs ?? inferred, n)
  if (shown != null) {
    checkPairs(shown, n)
    if (!shown.length || shown.some((p) => !family.has(key(p))))
      reject('图上指定的组对必须已包含在当前统计比较中。未新增检验。')
  }
}

const number = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?`
const axis = String.raw`(?:纵|垂直|y)\s*轴(?:的)?\s*`
const assign = String.raw`\s*(?:[:=]|调到|设为|设置为|改到|改为|换为|换成|设成|改成|为|到|从|设)?\s*`
const end = String.raw`(?![\w.%])`
const range = new RegExp(
  axis +
    '(?:范围|区间|刻度范围)?' +
    assign +
    '(' +
    number +
    ')\\s*(?:到|至|~|–|—|-)\\s*(' +
    number +
    ')' +
    end,
  'ig',
)
const limit = new RegExp(
  '(下限|起点|最小值?|上限|终点|最大值?|主?刻度间隔|间隔|步长|每隔|主刻度)' +
    assign +
    '(' +
    number +
    ')' +
    end,
  'ig',
)
const title = new RegExp(
  axis +
    String.raw`(?:标题|名称|标签)\s*(?:从[^,，;；。!?\n]*?(?=改为|改成|换为|换成))?(?:改为|改成|换为|换成|设置为|设为|设成|写成|为|[:：=])?\s*(?:[“"「]([^”"」\n]+)[”"」]|([^,，;；。!?\n]+))`,
  'ig',
)

const graphTitlePattern =
  /(?:图标题|图题|图名|主标题)\s*(?:改成|改为|换成|换为|设为|设置为|为|[:：=])?\s*(?:[“"「]([^”"」\n]+)[”"」]|([^,，;；。!?\n]+))/gi

// Keep label text out of design and edit-scope checks in both planners.
export function nativeInstruction(text, retainFields = false) {
  return text
    .replace(title, retainFields ? ' 纵轴标题 ' : ' ')
    .replace(graphTitlePattern, retainFields ? ' 图题 ' : ' ')
    .normalize('NFKC')
}

function readPairs(clause, tokenize, count) {
  const marked = tokenize(clause)
  checkGroupReferences(marked)
  const ids = [...marked.matchAll(/\0(\d+)\0/g)].map((m) => +m[1])
  const all = Array.from({ length: count }, (_, i) => i)
  if (/两两比较|两两对比|所有组之间|all\s+pairs/i.test(marked) && !ids.length)
    return all.flatMap((a, i) => all.slice(i + 1).map((b) => [a, b]))
  if (
    ids.length === 1 &&
    (/(?:各|每|其余|其他|其它|所有)组/.test(marked) ||
      /(?:与|和|跟)\s*\0\d+\0\s*(?:组)?(?:比较|对比|相比)/.test(marked))
  ) {
    const a = ids[0]
    return all.filter((b) => b !== a).map((b) => [a, b])
  }
  if (/分别(?:与|和|跟|对)/.test(marked) && /、/.test(marked)) {
    if (ids.length !== marked.split('、').length + 1) reject('分组列表中有无法匹配的列，请检查每个组名。')
    if (marked.indexOf('分别') < marked.indexOf('、')) return ids.slice(1).map((b) => [ids[0], b])
    return ids.slice(0, -1).map((a) => [a, ids.at(-1)])
  }
  const found = []
  const rest = marked.replace(
    /\0(\d+)\0\s*(?:组\s*)?(?:vs\.?|v\.|与|和|跟|对比|对|比|相较于|比较|[-–—−/])\s*\0(\d+)\0/gi,
    (_, a, b) => {
      found.push([+a, +b])
      return ' '
    },
  )
  if (rest.includes('\0') || /vs\.?|[、]\s*[^、\s]|(?:与|跟|和)\s*[a-z]/i.test(rest))
    reject('请核实组名，逐对写出比较对象，例如“Control vs Model、Low vs High”。')
  return found
}

function methodHints(source, n, set, previous) {
  const s = source
    .replace(/(?:保持|保留)[^,;。!?]*?(?:不变|原样)/g, '')
    .replace(/(?:技术重复|复孔|重复孔|technical replicates?)/gi, '')
    .replace(/(?:不用|不做|非)单侧/g, '')
  if (
    /技术重复|复孔|双因素|二因素|多因素|交互作用|双向|两因素|两因子|单侧|混合效应|回归|生存分析|two[\s-]*way|fdr|未校正|不(?:做|用)?校正|原始\s*p|[非不]独立|多次t检验|多重t检验|霍尔姆(?![ -]*(?:西达|希达))|holm(?![ -]*[sš][ií]d[aá]k)/i.test(
      s,
    )
  )
    reject(
      /双因素|二因素|交互作用|两因素|two[\s-]*way/i.test(s)
        ? '双因素设计请切换到「双因素」页，粘贴两列分类和一列数值。'
        : '此设计或校正超出当前原生工作区的支持范围。请核对实验单位、检验和校正。',
    )
  for (const m of s.matchAll(
    /(?:^|[,;。!?\n])\s*(?:有|共|共有|粘贴了|数据有|目前有|这是|我有)?\s*([两一二三四五六七八九十]|\d{1,2})\s*(?:个)?组(?:独立|分别|配对|数据|样本|观测|重复测量)/g,
  )) {
    const count = Number(m[1]) || (m[1] === '两' ? 2 : '零一二三四五六七八九十'.indexOf(m[1]))
    if (count !== n) reject('说明中的组数和当前表格列数不一致，请核对表格和比较范围。')
  }
  const independent = /独立|非匹配|不同(?:的)?(?:个体|单位|样本|受试|对象)|unpaired|independent/i.test(s)
  const paired =
    /配对|重复测量|同一(?:批|组|个|只|位|名)?(?:受试|对象|个体|样本|人|患者|病人|实验单位|小鼠|动物)|自身对照|前后测|按行匹配|\bpaired\b/i.test(
      s,
    )
  const unequal =
    unequalHint(s) || /welch|不等(?:方差|几何标准差)|异方差|方差不齐|方差不等|不假设等方差/i.test(s)
  const equal = /student|方差相等|方差齐性成立|假设方差齐|等方差|等几何标准差/i.test(
    s.replace(/不(?:假设)?等(?:方差|几何标准差)/g, ''),
  )
  const rank = nonNormalHint(s) || /非参数|非正态|偏态|不服从正态|秩和|符号秩|秩检验/i.test(s)
  const log = /对数正态|log[\s-]*normal|比值\s*t|ratio\s*t/i.test(s)
  const omnibus = /anova|方差分析|总体检验|整体检验/i.test(s)
  const twoOnly =
    /\bt\s*(?:检验|test)|mann[\s-]*whitney|wilcoxon|student|kolmogorov|\bk[\s-]*s\b|比值\s*t/i.test(s)
  const overallOnly = /只(?:做|检验|比较)?(?:总体|整体)|不做(?:事后|组间)(?:检验|比较)/.test(s)
  const desc = /仅描述|只做描述|描述统计|不做检验/i.test(s)
  const explicit = []
  if (/bonferroni|邦费罗尼|邦弗伦尼/i.test(s)) explicit.push('bonferroni')
  if (/holm[\s-]*[sš][ií]d[aá]k|霍尔姆[ -]*(?:西达|希达)/i.test(s)) explicit.push('holmSidak')
  else if (/[sš][ií]d[aá]k|西达克|希达克/i.test(s)) explicit.push('sidak')
  if (/\bdunn\b/i.test(s)) explicit.push('dunn')
  if (/dunnett/i.test(s)) explicit.push('dunnett')
  if (/tukey/i.test(s)) explicit.push('tukey')
  if (explicit.length > 1 || (overallOnly && explicit.length))
    reject('一次请选择一种多重比较方法，或只检验总体。')
  if (n === 2 && (explicit.length || omnibus || /kruskal|friedman/i.test(s)))
    reject('两列数据请指定双样本检验，无需多重比较校正。')
  if (n > 2 && (twoOnly || log)) reject('所选方法只支持两列，请选择多组统计方法。')
  if (
    (independent && paired) ||
    (equal && unequal) ||
    (paired && unequal) ||
    (paired && /普通(?:单因素)?(?:方差分析|\s*anova)/i.test(s)) ||
    (rank && (log || unequal || equal)) ||
    (desc && (twoOnly || omnibus || explicit.length)) ||
    (/\bwelch\b/i.test(s) && /普通单因素/.test(s))
  )
    reject('实验设计与检验方法有冲突，请核实样本是否按行一一配对。')
  if (desc) {
    set('method', 'descriptive')
    return
  }
  if (explicit.length) set('correction', explicit[0])
  if (overallOnly) {
    set('pairs', [])
    set('correction', 'none')
    set('annotations', 'none')
    set('shown', null)
  }
  if (n === 2) {
    if (/wilcoxon\s*秩和/i.test(s)) reject('请区分配对符号秩 Wilcoxon 和独立样本秩和 Mann–Whitney。')
    if (/kolmogorov|smirnov|\bk[\s-]*s\b/i.test(s)) set('method', 'ks')
    if (/mann[\s-]*whitney/i.test(s)) set('method', 'mannWhitney')
    if (/wilcoxon/i.test(s)) set('method', 'wilcoxon')
    if (/比值\s*t|ratio\s*t/i.test(s)) set('method', 'logPaired')
    const named = /mann[\s-]*whitney|wilcoxon|kolmogorov|smirnov|\bk[\s-]*s\b|比值\s*t|ratio\s*t/i.test(s)
    if (!named) {
      if (paired) set('method', rank ? 'wilcoxon' : log ? 'logPaired' : 'paired')
      else if (independent || unequal || equal)
        set(
          'method',
          rank ? 'mannWhitney' : log ? (equal ? 'logStudent' : 'logWelch') : equal ? 'student' : 'welch',
        )
      else if (rank || log || twoOnly) reject('请说明两组独立，还是同一批对象按行配对。')
    }
  } else {
    if (/kruskal/i.test(s)) set('method', 'kruskal')
    else if (/friedman/i.test(s)) set('method', 'friedman')
    else if (paired) set('method', rank || explicit.includes('dunn') ? 'friedman' : 'rmAnova')
    else if (unequal) set('method', 'welchAnova')
    else if (independent || equal || omnibus || explicit.length)
      set('method', rank || explicit.includes('dunn') ? 'kruskal' : 'anova')
    else if (rank) reject('请说明各组独立，还是按行重复测量。')
  }
  if (
    (independent && /wilcoxon|friedman|比值\s*t|ratio\s*t/i.test(s)) ||
    (paired && /mann[\s-]*whitney|kruskal|kolmogorov|smirnov|\bk[\s-]*s\b/i.test(s))
  )
    reject('所选方法与样本关系冲突，请核对独立或配对设计。')
}

/** Returns a partial plan and a minimal patch. No changes are applied on ambiguity. */
export function parseNativeIntent(text, groups, previous = {}) {
  const unchanged = () => ({ ...previous })
  try {
    if (
      !text ||
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 2500 ||
      /[\0-\x08\x0b\x0c\x0e-\x1f]/.test(text)
    )
      reject('请输入一条明确的分析或改图要求。')
    const tokenize = makeTokenizer(groups)
    validate(previous, groups.length)
    const patch = {}
    const set = (field, value) => {
      if (field in patch && !eq(patch[field], value)) reject('同一项出现多个不同设置，请只保留一个目标值。')
      patch[field] = value
    }
    if (
      /(?:无法|不能|没法|不能够|难以|不完全|部分|没有完全|不全是|只有部分|不是|并非|不确定是否|不确定能否|不清楚是否|不知道是否|不能确定是否|并未全部).{0,5}(?:配对|逐行匹配|匹配)|(?:配对|匹配)(?:关系)?(?:错误|不上|不完整|不完全|失败|不全|缺失|不确定|不明|不清楚)|(?:配对|匹配|成对).{0,4}(?:未成功|有误|有问题)|(?:对不上|不一一对应|不是一一对应|不匹配|没有匹配|未匹配|无匹配|未能配对|配对不成功|不可配对|不是配对|未实现配对|配不上|无从配对)/i.test(
        nativeInstruction(text),
      )
    )
      reject('配对关系尚未核实。请先确认实验单位和逐行对应关系，或明确说明各组独立。')
    let source = text
      .replace(title, (_, q, plain) => {
        const label = (q ?? plain).trim()
        if (
          !validTitle(label) ||
          /^[“"「]/.test(label) ||
          (plain && /(?:改成|改为|范围|上限|下限|间隔|配色|标注|保持不变)/.test(label))
        )
          reject('请用中文引号括起纵轴标题，并用逗号分开其他要求。')
        set('yTitle', label)
        return ' '
      })
      .replace(graphTitlePattern, (_, q, plain) => {
        set('title', (q ?? plain).trim())
        return ' '
      })
      .normalize('NFKC')
      .replace(/(?:非|不|无|未)(?:进行)?配对|没有(?:进行)?配对|非匹配|\bun(?:paired|matched)\b/gi, '独立')
      .replace(/−/g, '-')
    checkStudyLanguage(source)
    if (
      groups.length > 2 &&
      /(?:只|仅)?(?:比较|对比|检验|标注?|展示|显示)\s*\d+组|(?:和|与|跟|\bvs\.?)\s*\d+组/i.test(source) &&
      !groups.some((g) => /^\d+组$/.test(g))
    )
      reject('请按原表填写组名，或使用“第 1 组与第 3 组”的写法，避免把数字组名当成序号。')
    if (
      groups.length > 2 &&
      /(?:为|作为|设为|用作)(?:对照组?|参照组?|基准组?)/.test(source) &&
      !/dunnett|邓尼特|比较|对比|\bvs\.?|\bversus\b/i.test(source)
    )
      reject('指定参照组后还需说明比较对象和校正。例如“与首列比较，Dunnett 校正”。')
    source = source.replace(/第\s+(\d+)\s*(组|列)/g, '第$1$2').replace(/第(\d+)\s+(组|列)/g, '第$1$2')
    const visual = columnDisplay(source, groups, previous)
    Object.assign(patch, visual.patch)
    const style = parseStyle(visual.text, groups, previous)
    source = style.text
    Object.assign(patch, style.patch)
    methodHints(source, groups.length, set, previous)
    source = source
      .replace(
        /(?:以|把)?(?:首列|首组|第一列|第一组)\s*(?:为|是|作|作为|设为)?\s*(?:对照组?|参照组?|基准)/g,
        '',
      )
      .replace(/([^,;。!?\n]+?)\s*(?:为|是|作|作为|设为)\s*(?:对照组?|参照组?)/g, (whole, ref) => {
        const tagged = tokenize(ref)
        const id = tagged.match(/^\s*(?:请)?(?:用|将|以|把|选|设)?\s*\0(\d+)\0\s*(?:组)?\s*$/)
        if (!id) reject(groupReferenceWarning)
        if (patch.correction === 'dunnett' && (!id || +id[1] !== 0))
          reject('Dunnett 使用首列作对照，请调整列顺序或选择自定义比较。')
        return id ? ' ' : whole
      })
      .replace(/(?:不做(?:事后|组间)(?:检验|比较)|不做检验)/g, '')
      .replace(/对数正态/g, '')
    if (/(?:与|和|跟)(?:首列|首组)(?:比较|对比|相比)/.test(source))
      source = source.replace(/(?:与|和|跟)(?:首列|首组)(?:比较|对比|相比)/g, '与第一组比较')
    if (/(?:纵|y)\s*轴(?:范围)?(?:改为|恢复|设为|切换为)?自动/i.test(source)) {
      set('yMin', null)
      set('yMax', null)
      set('yStep', null)
      source = source.replace(/(?:纵|y)\s*轴(?:范围)?(?:改为|恢复|设为|切换为)?自动/gi, '')
    }
    for (const m of source.matchAll(/(?:α|alpha|显著性水平)\s*(?:[=:为]|设为)?\s*([+-]?[\d.]+)?\s*(%?)/gi)) {
      if (+m[1] / (m[2] ? 100 : 1) !== 0.05) reject('此流程只验证了 α = 0.05。')
    }
    if (
      /小提琴|饼图|折线图|直方图|热图|(?<!配)对数|断轴|横轴|x\s*轴|对数轴|拟合|标准误|\bsem\b|#[0-9a-f]{3,8}\b|[红蓝橙紫绿黄]色|仅显著|只标显著|(?:只|仅)(?:显示|标注|展示)(?:统计)?显著的/i.test(
        source,
      )
    )
      reject('含未支持的图形设置。请指定散点图、柱图或箱线图、逐组颜色、字体、图宽或坐标轴参数。')
    const testing = [],
      showing = []
    let display = false,
      allShown = false,
      expectedTests
    for (let part of source
      .split(/[,;。!?\n]/)
      .map((x) => x.trim())
      .filter(Boolean)) {
      if (/(?:不动|不变|原样)$|^(?:请)?(?:不要|不)(?:动|改动|改变|修改|变动|更改)/.test(part)) continue
      if (/不要|不做|取消|去掉|移除|隐藏|不显示|不标注/.test(part)) {
        if (/(?:显著性|星号|括号|标注|p\s*值)/i.test(part) && !tokenize(part).includes('\0')) {
          set('annotations', 'none')
          continue
        }
        reject('未能确定要取消哪一项，请直接说明目标设置。')
      }
      part = part.replace(
        /(?:从|把)?\s*(?:散点图|柱状?图|条形图|箱线图|Ocean|Flames|Black and White|Colorblind Safe|Prism Light|Viridis)\s*(?:配色(?:方案)?)?\s*(?:改成|改为|换成|换为|切换为)/gi,
        '',
      )
      if (/柱状?图|条形图/.test(part))
        part = part.replace(/(?:叠加|加上|带|加|覆盖|[+])\s*(?:散点图?|点图)/g, '')
      for (const [field, options] of [
        ['chart', charts],
        ['scheme', schemes],
      ]) {
        for (const [value, re] of options)
          part = part.replace(re, () => {
            set(field, value)
            return ' '
          })
      }
      if (/配色|色系|颜色/.test(part) && !patch.scheme && !/保持|不变|保留/.test(part))
        reject('请指定 Prism Light、Viridis、Ocean、Flames、Colorblind Safe 或 Black and White 配色。')
      part = part
        .replace(range, (_, lo, hi) => {
          set('yMin', +lo)
          set('yMax', +hi)
          return ' '
        })
        .replace(limit, (_, field, v) => {
          set(/下限|起点|最小/.test(field) ? 'yMin' : /上限|终点|最大/.test(field) ? 'yMax' : 'yStep', +v)
          return ' '
        })
      if (/范围|上限|下限|刻度|步长|间隔|标题|自动|(?:纵|y)\s*轴.*\d/i.test(part))
        reject('请核实纵轴标题和范围，例如“纵轴 0 到 40，刻度间隔 5”。')
      if (/星号|星标|星星|\*{2,}/.test(part)) set('annotations', 'stars')
      if (/(?:精确|具体|校正后|显示|标注|用|改为|改成)\s*(?:的\s*)?p(?:\s*值|\s*value)?\b|p\s*值/i.test(part))
        set('annotations', 'p')
      const marked = tokenize(part)
      const iGroup = marked.indexOf('\0')
      if (iGroup === -1) checkGroupReferences(marked)
      const iTest = marked.search(/比较|检验|对比/)
      const iStyle = marked.search(
        /显示|标注|展示|标出|只标|仅标|图上保留|图中保留|图上只|图中只|精确\s*p|星号|括号/i,
      )
      if (iTest !== -1 && (iStyle === -1 || (iTest < iStyle && (iGroup === -1 || iTest < iGroup))))
        display = false
      else if (iStyle !== -1) display = true
      const total = marked.match(/(\d+|[一二两三四五六七八九十])对(?!照)/)
      if (total && !display) {
        const n = total[1] === '两' ? 2 : Number(total[1]) || '零一二三四五六七八九十'.indexOf(total[1])
        if (expectedTests != null && expectedTests !== n) reject('同一轮指定了不同数量的比较。')
        expectedTests = n
      }
      if (display && /全部|所有|全都/.test(part)) allShown = true
      if (/保持|不变|保留原/.test(part)) continue
      if (/(?:vs\b|比较|两两|对比)/i.test(part) || iGroup !== -1) {
        const pairs = readPairs(part, tokenize, groups.length)
        if (!pairs.length && /vs\b|(?:比较|对比)\s*[A-Za-z]/i.test(part)) reject('未识别出完整的组对。')
        ;(display ? showing : testing).push(...pairs)
      }
    }
    if (expectedTests != null && expectedTests !== (testing.length || previous.pairs?.length))
      reject('指定的比较数量与识别出的组对数不一致，请逐对列出组名。')
    if (testing.length) set('pairs', testing)
    if (
      (patch.method && previous.method && patch.method !== previous.method) ||
      (patch.correction && previous.correction && patch.correction !== previous.correction) ||
      (patch.pairs && previous.pairs && !eq(patch.pairs, previous.pairs))
    )
      reject('改图不能更改统计关系，请重开原生对话。')
    if (allShown && showing.length) reject('请明确要显示全部比较还是只显示指定组对。')
    if (allShown) set('shown', null)
    if (showing.length) set('shown', showing)
    if ((allShown || showing.length) && (patch.annotations ?? previous.annotations) === 'none')
      reject('当前标注已隐藏，请同时指定星号或精确 P 值。')
    if (!Object.keys(patch).length) reject('未识别可执行要求，请说明具体检验、比较组或改图字段。')
    const plan = cleanColumnDisplay({ ...previous, ...patch }, patch)
    if (
      (Object.hasOwn(patch, 'spread') ||
        /(?:标准差|\bsd\b|误差线)/i.test(source.replace(/几何标准差/g, ''))) &&
      !['dot', 'bar'].includes(plan.chart ?? 'dot')
    )
      reject('均值误差线只适用于散点图或柱图。箱线图使用最小和最大值。')
    validate(plan, groups.length)
    const changes = Object.fromEntries(Object.entries(patch).filter(([k, v]) => !eq(previous[k], v)))
    return { plan, changes, warnings: [] }
  } catch (error) {
    return { plan: unchanged(), changes: {}, warnings: [error.message] }
  }
}

export const nativeExamples = {
  start:
    '四组独立样本，普通单因素 ANOVA，比较 Control vs Model、Model vs Low、Model vs High、Low vs High，双侧 Bonferroni 校正，散点图，Prism Light 配色，纵轴 0 到 40，间隔 5，纵轴标题为“响应值”，显示所有比较，星号标注。',
  bar: '改为柱图叠加散点，Colorblind Safe 配色，纵轴 0 到 36，间隔 6，纵轴标题改为“净读数”，只标 Low 与 High 的精确 P 值。',
  box: '改为箱线图，Viridis 配色，显示全部比较，标注星号。',
}

// Fill the visual fields of a locally parsed request, then perform the same checks as the host.
export function proposeNativeLocal(text, groups, previous = null) {
  const ask = (message) => ({ plan: null, reply: '', questions: [message], warnings: [] })
  try {
    const names = groups.map((g) => g.name)
    const parsed = parseNativeIntent(text, names, previous || {})
    if (parsed.warnings.length) return ask(parsed.warnings[0])
    const patch = { ...parsed.changes }
    if (!previous && !patch.method)
      return ask(
        '请说明实验单位和样本关系，例如“各组为独立样本”或“同一批对象按行配对”。也可以在下方手动选方法。',
      )
    const warnings = []
    for (const k of ['pairs', 'shown'])
      if (patch[k])
        patch[k] = patch[k].map(([a, b]) => {
          if (a < b) return [a, b]
          if (!warnings.length)
            warnings.push('为匹配 Prism，已按列从左到右排列每对，差值或比值方向请看 Prism 结果表。')
          return [b, a]
        })
    if (
      !previous &&
      ['anova', 'rmAnova', 'kruskal', 'friedman'].includes(patch.method) &&
      !patch.correction &&
      patch.pairs?.length
    ) {
      patch.correction = ['kruskal', 'friedman'].includes(patch.method)
        ? 'dunn'
        : patch.pairs.length === (names.length * (names.length - 1)) / 2
          ? 'tukey'
          : 'bonferroni'
      warnings.push('未指定校正，建议采用 ' + nativeCorrections[patch.correction] + '。')
    }
    if (patch.correction === 'none' && patch.pairs?.length && names.length > 2)
      return ask('总体检验不能同时指定事后组对。请选择要保留的分析。')
    const partial = fillNativePlan(patch, names.length, previous)
    const limits = [partial.yMin, partial.yMax, partial.yStep]
    if (limits.some(Number.isFinite) && limits.some((x) => x === null)) {
      const xs = groups.flatMap((g) => g.values).filter(Number.isFinite)
      const lo = Math.min(0, ...xs),
        hi = Math.max(0, ...xs)
      const raw = Math.max((hi - lo) / 6, Math.abs(hi) * 1e-8, Number.MIN_VALUE)
      const approx = Number.isFinite(raw) && raw > 0 ? 10 ** Math.floor(Math.log10(raw)) : 1
      const step =
        partial.yStep ?? (hi === lo ? 1 : [1, 2, 5, 10].map((v) => v * approx).find((v) => v >= raw))
      if (!Number.isFinite(step) || step <= 0) return ask('请补充合理的纵轴刻度间隔。')
      partial.yMin ??= Number((step * Math.floor(lo / step)).toPrecision(12))
      partial.yMax ??= Number((step * (Math.ceil(hi / step) + 1)).toPrecision(12))
      if (!partial.yStep) {
        const span = partial.yMax - partial.yMin
        const target = span / 7
        const magnitude = 10 ** Math.floor(Math.log10(target))
        const interval = [1, 2, 2.5, 5, 10].map((v) => v * magnitude).find((v) => v >= target)
        partial.yStep = interval == null ? step : Number(interval.toPrecision(12))
      }
      warnings.push('已在本机补充未指定的纵轴设置，请核对上下限和间隔。')
    }
    const p = validateNativePlan(partial, groups, previous)
    if (previous && !Object.keys(parsed.changes).length)
      return ask('设置与上次一致，请说明要改动的图形属性。')
    if (previous)
      return { plan: p, reply: '沿用已保存的分析和全部检验。只调整图形。', questions: [], warnings }
    if (
      nonNormalHint(nativeInstruction(text)) &&
      ['kruskal', 'mannWhitney', 'friedman', 'wilcoxon'].includes(p.method)
    )
      warnings.push('已按分布描述建议秩检验。请核对研究问题和分布假设，秩检验不能直接解释为均值检验。')
    const relation = isMatched(p.method) ? '同一批对象按行配对' : '独立实验单位'
    const reply =
      p.method === 'descriptive'
        ? '仅汇总各组读数，不推断组间差异。'
        : '按' +
          relation +
          '建议使用' +
          nativeMethods[p.method] +
          '。' +
          (p.method === 'anova'
            ? '请核对独立性、残差近似正态和方差齐性。'
            : p.method === 'welch'
              ? '比较两组均值，无需假定两组方差相等。'
              : p.method === 'paired'
                ? '请核对每行配对关系及差值近似正态的假设。'
                : '请核对样本关系和检验假设。')
    return { plan: p, reply, questions: [], warnings }
  } catch (e) {
    return ask(e.message)
  }
}
