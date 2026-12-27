import ResumePanel, { JobNotice, rememberJob } from './ResumePanel.jsx'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  parseFactor,
  comparisonCounts,
  factorDesignOptions,
  chartChoices,
  factorCharts,
  supportsSpread,
  spreadLabels,
  fillFactorPlan,
  validateFactorPlan,
  factorChoices,
  factorCorrections,
  factorTypography,
  proposeFactorLocal,
} from './factor-plan.js'
import { needsOrderCheck, needsLegacyDfWarning } from './factor-order.js'
import { matchDescription } from './factor-data.js'
import { comparisonRows, terms, termDetails, comparisonDetails, varianceNotes } from './factor-results.js'
import { nativeSchemes } from './native-plan.js'
import NativeStyle from './NativeStyle.jsx'
import { mergeStyle, styleSummary, styleFonts, styleSize } from './native-style.js'

const css = [
  '.pl-factor .pf-order{display:grid;gap:8px;padding:12px;border-radius:8px;overflow-wrap:anywhere;min-width:0;font-size:13px;line-height:1.55}',
  '.pl-factor .pf-order-ok{background:#edf8f5;border:1px solid #a4d8cd;color:#15534a}.pl-factor .pf-order-alert{background:#fff5e5;border:1px solid #d4983a;color:#733611}',
  '.pl-factor .pf-order p{margin:0}.pl-factor .pf-order small{display:block;margin-top:3px;line-height:1.45;white-space:normal;min-width:84px}.pl-factor .pf-order td{vertical-align:top;white-space:normal}',
  '.pl-factor .pf-order summary{color:inherit}.pl-factor .pf-order code{word-break:break-all;font-size:12px}',

  '.pl-factor{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start;gap:24px;font-size:13px;line-height:1.6;overflow-wrap:anywhere}',
  '.pl-factor .pf-stack{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0}',
  '.pl-factor .pf-row,.pl-factor .pf-head,.pl-factor .pf-check{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
  '.pl-factor .pf-head{justify-content:space-between}',
  '.pl-factor .pf-check{align-items:flex-start;flex-wrap:nowrap;cursor:pointer}.pl-factor .pf-check input{margin-top:4px;flex:none}',
  '.pl-factor .pf-note,.pl-factor .pf-folder{font-size:12px;color:#4e6968}',
  '.pl-factor .pf-sheet,.pl-factor .pf-review,.pl-factor .pf-card{padding:14px;border:1px solid var(--border);border-radius:10px}',
  '.pl-factor .pf-sheet{background:#f6faf9;padding:17px}.pl-factor .pf-review{background:#f0faf5;border-color:#bfdfd3}',
  '.pl-factor .pf-sheet b,.pl-factor .pf-mark,.pl-factor summary{color:var(--green)}.pl-factor summary{cursor:pointer;font-weight:600}',
  '.pl-factor details[open]>summary{margin-bottom:8px}.pl-factor details{min-width:0}',
  '.pl-factor .pf-headings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}',
  '.pl-factor .pf-headings label,.pl-factor .pf-axis label{display:grid;grid-template-columns:minmax(0,1fr);gap:3px}',
  '.pl-factor textarea{width:100%;resize:vertical}.pl-factor textarea.pf-table{font:13px/1.6 Consolas,monospace;white-space:pre;tab-size:12;overflow:auto}',
  '.pl-factor .pf-axis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}',
  '.pl-factor .pf-flow{overflow:auto;min-width:0;max-height:300px}.pl-factor table{border-collapse:collapse;min-width:100%;font-variant-numeric:tabular-nums}',
  '.pl-factor th,.pl-factor td{border-bottom:1px solid #dce8e4;padding:8px;text-align:center;white-space:nowrap;background:#fff}',
  '.pl-factor th{background:#e6f2ec;font-weight:600}.pl-factor thead th{position:sticky;top:0}.pl-factor tr>:first-child{text-align:left}',
  '.pl-factor .pf-warn{padding:10px;color:#82420f;background:#fff2df;border-radius:8px}',
  '.pl-factor td.pf-missing{background:#fff2df;color:#82420f;font-weight:600}',
  '.pl-factor .pf-pairs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(165px,100%),1fr));gap:6px;padding:6px 0;max-height:170px;overflow:auto}',
  '.pl-factor .pf-headings select,.pl-factor .pf-headings input{min-width:0;width:100%}',
  '.pl-factor .pf-list{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 10px;margin:0}.pl-factor .pf-list dt{color:#526d6c}.pl-factor .pf-list dd{margin:0}',
  '.pl-factor .pf-png{width:100%;display:block;background:#fff;max-height:500px;object-fit:contain;border-radius:8px}',
  '.pl-factor pre{background:white;padding:10px;font-size:12px;margin:0}.pl-factor fieldset{border:0;margin:0;padding:0;min-width:0}',
  '@container prism (max-width:870px){.pl-factor{grid-template-columns:minmax(0,1fr)}}',
  '@container prism (max-width:470px){.pl-factor .pf-headings{grid-template-columns:minmax(0,1fr)}}',
].join('\n')

const sample = [
  '时间\t处理\t响应',
  '早期\t对照\t9',
  '早期\t对照\t10',
  '早期\t对照\t11',
  '早期\t实验\t12',
  '早期\t实验\t10',
  '早期\t实验\t11',
  '中期\t对照\t11',
  '中期\t对照\t13',
  '中期\t对照\t12',
  '中期\t实验\t16',
  '中期\t实验\t15',
  '中期\t实验\t18',
  '后期\t对照\t12',
  '后期\t对照\t13',
  '后期\t对照\t11',
  '后期\t实验\t21',
  '后期\t实验\t24',
  '后期\t实验\t23',
].join('\n')

function repeatedSample(missing) {
  const records = ['时间\t处理\t响应\t受试者ID']
  const times = ['基线', '随访一', '随访二']
  const groups = [
    [
      '条件甲',
      [
        [9, 10, 11],
        [12, 10, 12],
        [10, 13, 11],
        [13, 14, 16],
        [11, 12, 13],
      ],
    ],
    [
      '条件乙',
      [
        [12, 13, 21],
        [10, 16, 17],
        [11, 15, 17],
        [9, 14, 20],
        [12, 15, 22],
      ],
    ],
  ]
  for (const [group, subjects] of groups) {
    subjects.forEach((values, i) => {
      const id = (group === '条件甲' ? 'A' : 'B') + (i + 1)
      times.forEach((time, r) => {
        if (missing && ((id === 'A2' && r === 1) || (id === 'B4' && r === 2))) return
        records.push([time, group, values[r], id].join('\t'))
      })
    })
  }
  return records.join('\n')
}

const designs = {
  ordinary: '普通双因素 ANOVA',
  rmCols: '按列重复测量双因素 ANOVA',
  mixedCols: '按列重复混合效应模型',
  rmBoth: '行列都重复双因素 ANOVA',
  mixedBoth: '行列都重复混合效应模型',
  rmRows: '重复测量双因素 ANOVA',
  mixedRows: '混合效应模型',
}
const charts = { ...factorCharts, groupedBar: '分组柱图', line: '折线图' }
const marks = { none: '不标注', stars: '星号', p: '精确 P 值' }
const fontTargets = { legend: '图例', annotation: '标注' }
const legendSizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24]
const repeatedHint =
  '折线图有比较标注时，各组在同一类别内水平错开以显示原生括号。隐藏标注后各组恢复对齐。横轴按类别等距排列。'
const nObserved = (f) => f.cells.flat(2).filter(Number.isFinite).length
const missingCount = (f) => f.cells.flat(2).filter((v) => v === null).length

// Never spread the factor into a model request. Local subject IDs and values
// belong only to the confirmed native execution.
function metadata({ rowTitle, colTitle, yTitle, rows, cols, cells, subjects, matching }) {
  const counts = cells.map((row) => row.map((xs) => xs.filter(Number.isFinite).length))
  const meta = { rowTitle, colTitle, yTitle, rows, cols, counts }
  if (subjects) meta.subjectCounts = subjects.map((ids) => ids.length)
  if (matching) meta.matching = matching
  return meta
}
function comparedLevels(f, simple) {
  return simple === 'columns' ? f.cols : simple === 'rows' ? f.rows : []
}
function allPairs(levels) {
  return levels.flatMap((_, i) => levels.slice(i + 1).map((_, j) => [i, i + j + 1]))
}
function pairNames(levels, pairs) {
  return pairs.map(([i, j]) => levels[i] + ' 与 ' + levels[j]).join('、')
}
function comparisons(f, p) {
  if (p.simple === 'none') return '仅看主效应和交互作用'
  const byRow = p.simple === 'columns'
  const within = byRow ? f.rowTitle : f.colTitle
  const compared = byRow ? f.colTitle : f.rowTitle
  const strata = byRow ? f.rows.length : f.cols.length
  const names = comparedLevels(f, p.simple)
  const levels = names.length
  const subset = p.pairs.length
  const family = levels === 2 || (subset && !f.subjects) ? '所有层合为一个比较族' : '每层单独校正'
  return (
    '在每个「' +
    within +
    '」水平内比较「' +
    compared +
    '」 · ' +
    (subset ? pairNames(names, p.pairs) + ' · ' : '') +
    strata * (subset || (levels * (levels - 1)) / 2) +
    ' 对 · ' +
    factorCorrections[p.correction] +
    ' · ' +
    family
  )
}
function requestExample(last, f) {
  if (last) {
    if (!f.subjects) return '配色改为 Viridis，图题改为“分组响应”。'
    const chart = last.plan.chart === 'line' || last.plan.simple !== 'none' ? '改成分组柱图' : '改成折线图'
    return (
      chart +
      '，图例字体 Arial，图例字号 12' +
      (last.plan.simple === 'none' ? '。' : '，标注字体 Arial，标注字号 11，显示精确 P 值。')
    )
  }
  if (!f.subjects) return '各组合相互独立，做双因素 ANOVA，检验交互作用，每行内比较各列，Šídák 校正。'
  if (f.matching)
    return (
      (f.matching === 'cols' ? '按列' : '行列都') +
      '重复测量，' +
      (missingCount(f) ? '使用混合效应模型' : '做双因素 ANOVA') +
      '，在每行内比较各列，Šídák 校正，画柱状图叠加散点，误差线用 SEM，只标显著，标注星号。'
    )
  if (missingCount(f))
    return '按行重复测量，使用混合效应模型，在每行内比较各列，Šídák 校正，画分组柱图，标注星号。'
  if (f.rows.length === 3 && f.rows.join('、') === '基线、随访一、随访二')
    return '同一对象按行重复测量，双因素 ANOVA，在每列内比较各行，只比较基线与随访一、基线与随访二，Šídák 校正，画分组柱图，标注星号，只标基线与随访二。'
  return '同一对象按行重复测量，双因素 ANOVA，在每列内比较各行，Šídák 校正，画分组柱图，标注星号。'
}
function pairedExample(both) {
  const values = [
    [
      [7, 11, 10, 8, 9, 10],
      [8, 8, 11, 12, 9, 10],
      [10, 8, 10, 8, 11, 9],
    ],
    [
      [10, 13, 9, 10, 9, 9],
      [11, 10, 14, 15, 14, 13],
      [16, 15, 17, 14, 17, 17],
    ],
    [
      [9, 12, 11, 11, 11, 12],
      [13, 14, 19, 20, 16, 15],
      [24, 18, 24, 22, 23, 25],
    ],
  ]
  const labels = both ? ['基线', '随访一', '随访二'] : ['甲组', '乙组', '丙组']
  const columns = ['条件一', '条件二', '条件三']
  const records = [[both ? '时间' : '分组', '条件', '响应', '受试者 ID']]
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      values[r][c].forEach((v, k) =>
        records.push([labels[r], columns[c], v, (both ? 'S' : 'G' + (r + 1) + '-') + (k + 1)]),
      )
  return records.map((x) => x.join('\t')).join('\n')
}
function Pairing({ factor: f }) {
  const groups = f.matching === 'both' ? ['全部条件'] : f.matching === 'cols' ? f.rows : f.cols
  const points =
    f.matching === 'both'
      ? f.rows.flatMap((a, r) => f.cols.map((b, c) => ({ name: a + ' × ' + b, at: () => f.cells[r][c] })))
      : f.matching === 'cols'
        ? f.cols.map((name, c) => ({ name, at: (b) => f.cells[b][c] }))
        : f.rows.map((name, r) => ({ name, at: (b) => f.cells[r][b] }))
  const total = f.subjects.flat().length
  const missing = missingCount(f)
  return (
    <>
      <div>
        <b>
          {matchDescription(f)} · {total} 名受试者 · 缺测 {missing} 项
        </b>
        <div className="pf-note">
          {groups.map((name, i) => name + ' ' + f.subjects[i].length + ' 名').join(' · ')}。同一 ID 按
          {f.matching === 'both'
            ? '每个条件组合'
            : f.matching === 'cols'
              ? '「' + f.colTitle + '」'
              : '「' + f.rowTitle + '」'}
          配对，请逐一核对。
        </div>
      </div>
      {missing > 0 && (
        <div className="pf-warn">
          建议使用混合效应模型。缺测位置保留为空，不填零。请核实 ID、缺测原因及模型假设。
        </div>
      )}
      <details open={missing > 0}>
        <summary>按受试者核对配对和缺测</summary>
        <div className="pf-flow">
          <table aria-label="双因素配对核对">
            <thead>
              <tr>
                <th>
                  {f.matching === 'both' ? '配对范围' : f.matching === 'cols' ? f.rowTitle : f.colTitle}
                </th>
                <th>受试者 ID</th>
                {points.map(({ name }, i) => (
                  <th key={i}>{name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {f.subjects.flatMap((ids, c) =>
                ids.map((id, i) => (
                  <tr key={id}>
                    <td>{groups[c]}</td>
                    <th scope="row">{id}</th>
                    {points.map(({ at }, r) => (
                      <td key={r} className={at(c)[i] === null ? 'pf-missing' : ''}>
                        {at(c)[i] ?? '缺测'}
                      </td>
                    ))}
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}
function Matrix({ factor: f }) {
  const counts = metadata(f).counts
  return (
    <>
      <div className="pf-head">
        <strong>核对分组</strong>
        <b>
          {f.rows.length} × {f.cols.length} · {counts.flat().reduce((a, b) => a + b, 0)} 项观测
        </b>
      </div>
      <div className="pf-note">
        横轴显示行因素「{f.rowTitle}」，系列按列因素「{f.colTitle}」分组。各格显示有效观测数。
      </div>
      <div className="pf-flow">
        <table aria-label="双因素样本量">
          <thead>
            <tr>
              <th>
                {f.rowTitle} / {f.colTitle}
              </th>
              {f.cols.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {f.rows.map((r, i) => (
              <tr key={r}>
                <th>{r}</th>
                {counts[i].map((n, j) => (
                  <td key={j}>n = {n}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {f.subjects && <Pairing factor={f} />}
      {!f.subjects && new Set(counts.flat()).size > 1 && (
        <span className="pf-warn">各组合样本量不等。请核实缺失原因，并结合模型和各层比较解读结果。</span>
      )}
      <details>
        <summary>按组合核对「{f.yTitle}」读数</summary>
        <div className="pf-flow">
          <table>
            <thead>
              <tr>
                <th>{f.rowTitle}</th>
                <th>{f.colTitle}</th>
                <th>{f.yTitle}</th>
              </tr>
            </thead>
            <tbody>
              {f.cells.flatMap((row, r) =>
                row.map((xs, c) => (
                  <tr key={r + '-' + c}>
                    <td>{f.rows[r]}</td>
                    <td>{f.cols[c]}</td>
                    <td>{xs.map((x) => x ?? '缺测').join('，')}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </details>
    </>
  )
}
function Plan({ factor: f, plan: p }) {
  const style = styleSummary(p, f.cols)
  return (
    <dl className="pf-list">
      <dt>模型</dt>
      <dd>
        {designs[p.design]} ·{' '}
        {f.subjects
          ? matchDescription(f) +
            ' · ' +
            f.subjects.flat().length +
            ' 名受试者 · 缺测 ' +
            missingCount(f) +
            ' 项'
          : '独立观测'}{' '}
        · α = 0.05
      </dd>
      <dt>检验</dt>
      <dd>
        {f.rowTitle}、{f.colTitle} 的主效应及二者交互作用
      </dd>
      <dt>简单效应</dt>
      <dd>{comparisons(f, p)}</dd>
      <dt>图形</dt>
      <dd>
        {charts[p.chart]}
        {supportsSpread(p.chart) ? ' · ' + spreadLabels[p.spread ?? 'sd'] : ''} · {p.scheme} · {p.title} ·{' '}
        {marks[p.annotations]}
      </dd>
      {p.annotations !== 'none' && (
        <>
          <dt>标注范围</dt>
          <dd>
            {p.shown?.length ? '只标 ' + pairNames(comparedLevels(f, p.simple), p.shown) : '全部已检验组对'}
            {p.strata &&
              ' · 仅在' + p.strata.map((i) => (p.simple === 'columns' ? f.rows : f.cols)[i]).join('、')}
            {p.onlySignificant && ' · 仅校正后 P ≤ 0.05'}
            {p.bracketWidth != null && ' · 括号 ' + p.bracketWidth + ' pt'}
            {p.labelGap != null && ' · 间距 ' + p.labelGap + ' cm'}
          </dd>
        </>
      )}
      {style && (
        <>
          <dt>样式</dt>
          <dd>{style}</dd>
        </>
      )}
      {Object.entries(fontTargets).map(([key, label]) => {
        const font = p[key + 'Font']
        const size = p[key + 'Size']
        if ((!font && !size) || (key === 'annotation' && p.annotations === 'none')) return null
        return (
          <React.Fragment key={key}>
            <dt>{label}</dt>
            <dd>{[font, size && size + ' pt'].filter(Boolean).join(' · ')}</dd>
          </React.Fragment>
        )
      })}
      <dt>纵轴</dt>
      <dd>
        {p.yTitle} · {p.yMin === null ? '自动' : p.yMin + ' 至 ' + p.yMax + '，间隔 ' + p.yStep}
      </dd>
    </dl>
  )
}
function PairPicker({ levels, pairs, options, onChange, locked, repeated, labels = false }) {
  if (options.length < 2) return null
  if (labels && pairs.length === options.length) pairs = []
  if (!labels && repeated) {
    const control = levels.findIndex((_, i) => pairs.length > 0 && pairs.every((pair) => pair.includes(i)))
    return (
      <div>
        <label>
          重复测量的比较范围
          <select
            aria-label="双因素对照水平"
            style={{ width: '100%' }}
            value={control}
            disabled={locked}
            onChange={(e) => onChange(options.filter((pair) => pair.includes(Number(e.target.value))))}
          >
            <option value={-1}>全部两两比较</option>
            {levels.map((name, i) => (
              <option value={i} key={i}>
                以{name}为对照，与其余所有水平比较
              </option>
            ))}
          </select>
        </label>
        <div className="pf-note">各层使用同一对照。若只想在图上显示部分比较，请在显著性标注中指定组对。</div>
      </div>
    )
  }
  const selected = (i, j) => pairs.some(([a, b]) => i === a && j === b)
  // With just two possible pairs the user must be able to switch directly
  // from the first to the second without the "all tested" option taking over.
  if (labels && options.length === 2) {
    return (
      <label>
        图上标注范围
        <select
          aria-label="双因素指定标注组对"
          style={{ width: '100%' }}
          value={options.findIndex(([i, j]) => selected(i, j))}
          onChange={(e) => {
            const i = Number(e.target.value)
            onChange(i < 0 ? [] : [options[i]])
          }}
        >
          <option value={-1}>标注每层全部已检验组对</option>
          {options.map((pair, i) => (
            <option key={i} value={i}>
              每层只标 {pairNames(levels, [pair])}
            </option>
          ))}
        </select>
      </label>
    )
  }
  function toggle(i, j) {
    const next = options.filter(([a, b]) => (i === a && j === b) !== selected(a, b))
    onChange(next.length === options.length ? [] : next)
  }
  return (
    <fieldset disabled={locked}>
      <label className="pf-check">
        <input
          type="checkbox"
          aria-label={labels ? '双因素指定标注组对' : '双因素指定组对'}
          checked={!!pairs.length}
          onChange={(e) => onChange(e.target.checked ? [options[0]] : [])}
        />
        {labels ? '只标注指定组对' : '只比较指定组对'}
      </label>
      {pairs.length > 0 ? (
        <>
          <div className="pf-pairs">
            {options.map(([i, j]) => {
              const checked = selected(i, j)
              const label = levels[i] + ' 与 ' + levels[j]
              return (
                <label key={i + '-' + j} className="pf-check">
                  <input
                    type="checkbox"
                    aria-label={(labels ? '标注 ' : '比较 ') + label}
                    disabled={locked || (checked && pairs.length === 1)}
                    checked={checked}
                    onChange={() => toggle(i, j)}
                  />
                  {label}
                </label>
              )
            })}
          </div>
          <div className="pf-note">
            各层使用相同组对，至少保留一对。
            {labels ? '仅改变图上标注，统计检验不变。' : '指定组对不使用 Tukey 校正。'}
          </div>
        </>
      ) : (
        <div className="pf-note">{labels ? '标注全部已检验组对。' : '各层均做全部两两比较。'}</div>
      )}
    </fieldset>
  )
}
function TextStyles({ plan, change }) {
  return (
    <div className="pf-headings">
      {Object.entries(fontTargets).map(([key, label]) => {
        if (key === 'annotation' && plan.annotations === 'none') return null
        const font = key + 'Font'
        const size = key + 'Size'
        return (
          <React.Fragment key={key}>
            <label>
              {label}字体
              <select
                aria-label={label + '字体'}
                value={plan[font] ?? ''}
                onChange={(e) => change({ [font]: e.target.value || undefined })}
              >
                <option value="">沿用工程设置</option>
                {styleFonts.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <label>
              {label}字号（磅）
              {key === 'legend' ? (
                <select
                  aria-label="图例字号（磅）"
                  value={plan[size] ?? ''}
                  onChange={(e) =>
                    change({ [size]: e.target.value === '' ? undefined : Number(e.target.value) })
                  }
                >
                  <option value="">沿用工程设置</option>
                  {legendSizes.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  aria-label="标注字号（磅）"
                  min={styleSize[0]}
                  max={styleSize[1]}
                  step={1}
                  value={plan[size] ?? ''}
                  placeholder={styleSize.join('–')}
                  onChange={(e) =>
                    change({ [size]: e.target.value === '' ? undefined : Number(e.target.value) })
                  }
                />
              )}
            </label>
          </React.Fragment>
        )
      })}
    </div>
  )
}
function MarkSettings({ f, p, change }) {
  const strata = p.simple === 'columns' ? f.rows : f.cols
  const active = p.strata ?? strata.map((_, i) => i)
  function toggle(i) {
    const chosen = active.includes(i) ? active.filter((x) => x !== i) : [...active, i].sort((a, b) => a - b)
    change({ strata: chosen.length === strata.length ? null : chosen })
  }
  return (
    <div className="pf-stack pf-card">
      <label className="pf-row">
        <input
          type="checkbox"
          checked={!!p.onlySignificant}
          onChange={(e) => change({ onlySignificant: e.target.checked })}
        />
        仅标注校正后 P ≤ 0.05 的比较
      </label>
      <div>
        <div>显示在哪些{p.simple === 'columns' ? '行' : '列'}上</div>
        <div className="pf-pairs">
          {strata.map((v, i) => (
            <label className="pf-row" key={i}>
              <input
                type="checkbox"
                checked={active.includes(i)}
                disabled={active.length === 1 && active.includes(i)}
                onChange={() => toggle(i)}
              />
              {v}
            </label>
          ))}
        </div>
      </div>
      <div className="pf-headings">
        <label>
          括号线宽（pt）
          <select
            aria-label="括号线宽"
            value={p.bracketWidth ?? 1}
            onChange={(e) => change({ bracketWidth: Number(e.target.value) })}
          >
            {[0.25, 0.5, 1, 2, 3].map((x) => (
              <option value={x} key={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
        <label>
          标注间距（cm）
          <input
            aria-label="标注间距"
            type="number"
            min={0}
            max={1}
            step={0.01}
            value={p.labelGap ?? 0.15}
            onChange={(e) => change({ labelGap: e.target.value === '' ? '' : Number(e.target.value) })}
          />
        </label>
      </div>
      <small>标注筛选仅影响图上显示。每个分层仍完成同样的检验，保留所有校正后 P 值。</small>
    </div>
  )
}
function Editor({ factor: f, plan: p, previous, onChange, review, disabled }) {
  const locked = !!previous
  const change = (patch) => {
    const next = mergeStyle(p, patch, previous)
    if (!supportsSpread(next.chart)) delete next.spread
    if (p.simple !== next.simple) delete next.strata
    if (next.chart === 'profileRows') {
      next.shown = null
      next.annotations = 'none'
    }
    if (next.annotations === 'none') {
      for (const key of [
        'onlySignificant',
        'strata',
        'bracketWidth',
        'labelGap',
        'annotationFont',
        'annotationSize',
      ])
        delete next[key]
    }
    for (const key of factorTypography) {
      if (key.startsWith('annotation') && next.annotations === 'none') continue
      if (next[key] === undefined) {
        if (previous?.[key] != null) next[key] = previous[key]
        else delete next[key]
      }
    }
    onChange(next)
  }
  const levels = comparedLevels(f, p.simple)
  const options = allPairs(levels)
  const choices = factorChoices(p.simple, f, p.pairs)
  const designOptions = factorDesignOptions(f)
  return (
    <details className="pf-card">
      <summary>手工设置 · 比较方向、校正和图形</summary>
      <div className="pf-stack">
        <label>
          分析设计
          <select
            aria-label="双因素设计"
            style={{ width: '100%' }}
            value={p.design}
            disabled={locked || designOptions.length === 1}
            onChange={(e) => change({ design: e.target.value })}
          >
            {designOptions.map((k) => (
              <option key={k} value={k}>
                {designs[k]}
              </option>
            ))}
          </select>
        </label>
        <div className="pf-headings">
          <label>
            简单效应方向
            <select
              aria-label="双因素比较方向"
              value={p.simple}
              disabled={locked}
              onChange={(e) => {
                const simple = e.target.value
                change({
                  simple,
                  pairs: [],
                  shown: null,
                  correction: factorChoices(simple, f)[0],
                  ...(simple === 'none' ? { annotations: 'none' } : {}),
                })
              }}
            >
              <option value="none">不做分层比较</option>
              <option value="columns">每行内比列 · 比较{f.colTitle}</option>
              <option value="rows">每列内比行 · 比较{f.rowTitle}</option>
            </select>
          </label>
          <label>
            多重比较校正
            <select
              aria-label="双因素校正"
              value={p.correction}
              disabled={locked || p.simple === 'none'}
              onChange={(e) => change({ correction: e.target.value })}
            >
              {choices.map((k) => (
                <option value={k} key={k}>
                  {factorCorrections[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <PairPicker
          levels={levels}
          options={options}
          pairs={p.pairs}
          repeated={!!f.subjects}
          locked={locked}
          onChange={(pairs) =>
            change({
              pairs,
              shown: null,
              correction: pairs.length && p.correction === 'tukey' ? 'sidak' : p.correction,
            })
          }
        />
        <div className="pf-note">
          {comparisons(f, p)}。
          {locked ? '修改统计请重开双因素对话。' : '简单效应为固定一个因素后，对另一因素的水平做两两比较。'}
        </div>
        <div className="pf-headings">
          <label>
            图型
            <select
              aria-label="双因素图型"
              value={p.chart}
              onChange={(e) => change({ chart: e.target.value })}
            >
              {Object.entries(charts)
                .filter(([k]) => chartChoices(f).includes(k))
                .map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
          <label>
            显著性标注
            <select
              aria-label="双因素显著性标注"
              value={p.annotations}
              disabled={p.simple === 'none' || p.chart === 'profileRows'}
              onChange={(e) =>
                change(
                  e.target.value === 'none'
                    ? { annotations: 'none', shown: null }
                    : { annotations: e.target.value },
                )
              }
            >
              {Object.entries(marks).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        {supportsSpread(p.chart) && (
          <label>
            图中数据摘要及误差线
            <select
              aria-label="图中数据摘要及误差线"
              value={p.spread ?? 'sd'}
              onChange={(e) => change({ spread: e.target.value })}
            >
              {Object.entries(spreadLabels).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        )}
        {p.chart === 'profileRows' && (
          <div className="pf-note">
            跨行轨迹只连接配对的原始读数。比较结果保留在表中，如需图上括号可换成均值折线图。
          </div>
        )}
        {p.annotations !== 'none' && <MarkSettings p={p} f={f} change={change} />}
        {p.annotations !== 'none' && (
          <PairPicker
            labels
            levels={levels}
            options={p.pairs.length ? p.pairs : options}
            pairs={p.shown || []}
            onChange={(pairs) => change({ shown: pairs.length ? pairs : null })}
          />
        )}
        <div className="pf-headings">
          <label>
            配色方案
            <select
              aria-label="双因素配色"
              value={p.scheme}
              onChange={(e) => change({ scheme: e.target.value })}
            >
              {nativeSchemes.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            纵轴标题
            <input
              aria-label="双因素纵轴标题"
              value={p.yTitle}
              maxLength={60}
              onChange={(e) => change({ yTitle: e.target.value })}
            />
          </label>
        </div>
        <label>
          图题
          <input
            aria-label="双因素图题"
            style={{ width: '100%' }}
            value={p.title}
            maxLength={60}
            onChange={(e) => change({ title: e.target.value })}
          />
        </label>
        <div className="pf-axis">
          {['yMin', 'yMax', 'yStep'].map((k, i) => {
            const title = ['下限', '上限', '间隔'][i]
            return (
              <label key={k}>
                纵轴{title}
                <input
                  aria-label={'双因素纵轴' + title}
                  type="number"
                  step="any"
                  value={p[k] ?? ''}
                  placeholder="自动"
                  onChange={(e) => change({ [k]: e.target.value === '' ? null : Number(e.target.value) })}
                />
              </label>
            )
          })}
        </div>
        <div className="pf-note">
          {previous?.yMin != null
            ? '前版已固定纵轴，请直接指定新范围和间隔。'
            : '纵轴范围与间隔请同时指定，或三项都留空。'}
          配色按列因素设置。
        </div>
        <NativeStyle plan={p} names={f.cols} onChange={change} disabled={disabled} />
        <TextStyles plan={p} change={change} />
        <button type="button" onClick={review}>
          核对手工双因素方案
        </button>
      </div>
    </details>
  )
}

const displayNumber = (n) => Number(n.toPrecision(5)).toString()
const displayProbability = (p) => (p < 1e-6 ? '<0.000001' : displayNumber(p))
function SimpleTests({ data }) {
  if (!data || data.source !== 'local') return null
  return (
    <section className="pf-card">
      <strong>简单效应总体 F 检验 · 插件本地补充计算</strong>
      {data.warning ? (
        <p className="pf-warn">{data.warning}</p>
      ) : (
        <>
          <p className="pf-note">
            在每个「{data.by}」水平内检验「{data.compared}」各组均值是否相等。
            各层共用完整双因素模型的残差均方 {displayNumber(data.mse)}，误差自由度 {data.dfError}。
          </p>
          <div className="pf-flow">
            <table aria-label="本地简单效应总体 F 检验">
              <thead>
                <tr>
                  <th>{data.by}</th>
                  <th>F（自由度）</th>
                  <th>原始 P</th>
                  <th>Holm 校正 P</th>
                </tr>
              </thead>
              <tbody>
                {data.tests.map((t) => (
                  <tr key={t.level}>
                    <td>{t.level}</td>
                    <td>
                      {displayNumber(t.f)}（{t.df1}, {t.df2}）
                    </td>
                    <td>{displayProbability(t.p)}</td>
                    <td>{displayProbability(t.adjusted)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="pf-note">
            Holm 校正覆盖表中 {data.tests.length} 个分层总体检验。该表仅在助手中展示。 具体组对和对应的校正 P
            值请查看 Prism 原生两两比较表。
          </p>
        </>
      )}
    </section>
  )
}
function OrderReview({ receipt }) {
  const info = receipt.orderCheck
  const state = info?.status || 'legacy'
  const ok = state === 'same'
  const comparison = info?.comparisons
  const headline =
    {
      same: '行列互换复核 · 导出精度内一致',
      different: '需要复核 · 交换行列后结果有差异',
      unavailable: '需要复核 · 无法完整比对两份输出',
      legacy: '历史工程 · 尚未做行列互换复核',
    }[state] || '需要复核'
  return (
    <section
      className={'pf-order ' + (ok ? 'pf-order-ok' : 'pf-order-alert')}
      aria-label="行列互换复核"
      data-review={state}
    >
      <strong>{headline}</strong>
      {ok ? (
        <p>
          在同一版本的 Prism
          中交换行列与比较方向，固定效应和计划比较在导出精度内相符。此检查不能替代对配对、缺测原因和模型假设的判断。
        </p>
      ) : state === 'legacy' ? (
        <p>
          本次仅恢复原有文件。请先保留原件，重开对话重新分析，或在下次续改时确认补做复核。复核前请勿直接据此下结论。
        </p>
      ) : (
        <p>
          暂缓解读有差异或无法核对的检验。请核实配对、缺测结构和模型设置，必要时用其他统计软件独立复算。不要根据
          P 值大小选择报告哪一版。
        </p>
      )}
      {!!info?.terms?.length && (
        <div className="pf-flow">
          <table aria-label="原表和转置表的固定效应">
            <thead>
              <tr>
                <th>变异来源</th>
                <th>原表</th>
                <th>行列互换</th>
              </tr>
            </thead>
            <tbody>
              {info.terms.map(({ left, right, diff }) => (
                <tr key={left.label}>
                  <td>
                    {left.label}
                    {diff.length > 0 && <small>差异项 · {diff.join('、')}</small>}
                  </td>
                  {[left, right].map((t, k) => (
                    <td key={k}>
                      <b>P {t.value}</b>
                      <small>
                        {t.statistic}
                        {t.epsilon ? ' · ε ' + t.epsilon : ''}
                      </small>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {comparison === 'same' && <p>{info.count} 对计划比较的均值差、校正 P 值、置信区间和标注一致。</p>}
      {comparison === 'different' && (
        <p>
          <b>两份组间比较表有差异，暂勿使用图中显著性标注。</b>
        </p>
      )}
      {comparison === 'unknown' && <p>组间比较未能完整核对。请在 Prism 中逐项查看。</p>}
      {info?.sourceId && (
        <details>
          <summary>查看复核记录位置</summary>
          <p>以下图和结果表保留原始排列。复核记录来自本机任务目录，续改和恢复沿用上次记录。</p>
          <code>PrismLens/lab-{info.sourceId}/transpose/project.prism</code>
        </details>
      )}
    </section>
  )
}

function DegreesNote({ factor, plan }) {
  if (!needsLegacyDfWarning(factor, plan)) return null
  return (
    <section className="pf-order pf-order-alert" aria-label="混合模型自由度提醒">
      <strong>含缺测或组间人数不等，请复核混合模型的 P 值</strong>
      <p>
        Prism 10.6 使用旧版分母自由度方法（Legacy）。在这类数据中，P
        值可能偏大或偏小。正式报告前请核对缺测机制和模型假设，并独立复算。
      </p>
      {needsOrderCheck(factor, plan) && (
        <p>行列互换只能检查两次导出的结果是否一致，无法验证自由度方法是否适用。</p>
      )}
      <details>
        <summary>查看方法说明</summary>
        <p>
          本机只调用已适配的 Prism 10.6，没有应用 Kenward–Roger 或 Satterthwaite
          方法。请在其他软件或版本中复核时记录所用方法。
        </p>
        <a
          href="https://www.graphpad.com/updates/prism-11-2-0-release-notes"
          target="_blank"
          rel="noreferrer noopener"
        >
          GraphPad 官方说明（英文）
        </a>
      </details>
    </section>
  )
}

function Result({ last }) {
  const { factor: f, plan: p, receipt: r } = last
  const termInfo = termDetails(r.results, f)
  const cmpInfo = comparisonDetails(r.comparisons, f, p)
  const epsilon = termInfo.some((t) => !!t.epsilon)
  const variance = varianceNotes(r.results)
  const ci = cmpInfo.some((t) => !!t.interval),
    stars = cmpInfo.some((t) => !!t.tag)
  const summary = terms(r.results, f)
  const comparisons = comparisonRows(r.comparisons, f, p)
  const reml = /^Mixed-effects model \(REML\),/im.test(r.results)
  const corrected =
    /^\s*Assume sphericity\?,No,/im.test(r.results) && /Geisser-Greenhouse's epsilon/i.test(r.results)
  return (
    <>
      <strong role="status">
        第 {last.index} 版双因素结果 · 已回读 {r.observations} 项
      </strong>
      <div className="pf-note">
        {r.version} · {r.resumed ? '已核验并恢复' : r.reused ? '基于前版工程另存' : '从长表新建'}
        <div className="pf-folder">{r.folder}</div>
      </div>
      <details>
        <summary>已执行双因素方案</summary>
        <Plan factor={f} plan={p} />
      </details>
      {p.design !== 'ordinary' && (
        <div className="pf-note">
          {designs[p.design]}
          {reml && ' · REML · III 类固定效应检验'}
          {corrected && ' · 不假定球形性，详见原生结果中的 Geisser–Greenhouse ε'}
        </div>
      )}
      <DegreesNote factor={f} plan={p} />
      {needsOrderCheck(f, p) && <OrderReview receipt={r} />}
      {!!variance.length && (
        <div className="pf-warn">
          Prism 输出的方差显示为 0（{variance.join('、')}
          ）。可能为边界估计或受导出精度影响，请核对原生随机效应表、模型和样本量。
        </div>
      )}
      {!summary.length && <div className="pf-warn">无法可靠识别三项效应，请在下方展开原生结果。</div>}
      {!!summary.length && (
        <div className="pf-flow">
          <table aria-label="原生双因素检验">
            <thead>
              <tr>
                <th>变异来源</th>
                <th>Prism P 值</th>
                {!!termInfo.length && <th>F 检验（分子、分母自由度）</th>}
                {epsilon && <th>GG ε</th>}
              </tr>
            </thead>
            <tbody>
              {summary.map(([label, value], i) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td>{value}</td>
                  {!!termInfo.length && <td>{termInfo[i].statistic}</td>}
                  {epsilon && <td>{termInfo[i].epsilon || '—'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <img className="pf-png" src={'data:image/png;base64,' + r.png} alt="Prism 双因素原生图" />
      {p.simple !== 'none' && !comparisons.length && (
        <div className="pf-warn">本版比较表格式无法逐项确认，请展开原生比较结果。</div>
      )}
      {!!comparisons.length && (
        <div>
          <strong>原生两两比较 · {factorCorrections[p.correction]}</strong>
          <div className="pf-flow">
            <table aria-label="原生双因素组间比较">
              <thead>
                <tr>
                  <th>层和组对</th>
                  <th>
                    {/Predicted \(LS\) Mean diff\.?/i.test(r.comparisons) ? '最小二乘均值差' : '均值差'}
                  </th>
                  <th>校正 P 值</th>
                  {ci && <th>95% CI</th>}
                  {stars && <th>摘要</th>}
                </tr>
              </thead>
              <tbody>
                {comparisons.map(([label, diff, value], i) => (
                  <tr key={i}>
                    <td>{label}</td>
                    <td>{diff}</td>
                    <td>{value}</td>
                    {ci && <td>{cmpInfo[i].interval}</td>}
                    {stars && <td>{cmpInfo[i].tag}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {p.design === 'ordinary' ? (
        <SimpleTests data={r.simpleTests} />
      ) : (
        <div className="pf-note">
          Prism 已根据第四列 ID 配对（{matchDescription(f)}）。重复测量不使用独立样本的本地分层 F 检验。
          {p.simple !== 'none' && '各层的组对检验见 Prism 原生两两比较结果。'}
        </div>
      )}
      {[
        ['主效应和交互作用 · 原生结果', r.results],
        ['简单效应 · 层内两两比较', r.comparisons],
      ].map(
        ([label, v]) =>
          v && (
            <details key={label}>
              <summary>{label}</summary>
              <pre className="pf-flow">{v}</pre>
            </details>
          ),
      )}
    </>
  )
}

export default function FactorPanel({ rpc, model = false }) {
  const [matching, setMatching] = useState('rows')
  const [raw, setRaw] = useState('')
  const [text, setText] = useState('')
  const [history, setHistory] = useState([])
  const [last, setLast] = useState(null)
  const [manual, setManual] = useState(null)
  const [draft, setDraft] = useState(null)
  const [confirmed, confirm] = useState(false)
  const [useModel, setUseModel] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [localRetry, setLocalRetry] = useState(false)
  const lock = useRef(false)
  const { factor, issue } = useMemo(() => {
    if (!raw.trim()) return {}
    try {
      return { factor: parseFactor(raw, matching) }
    } catch (e) {
      return { issue: e.message }
    }
  }, [raw, matching])
  const ready = typeof rpc === 'function'
  const stale = !!last && (last.raw !== raw || last.matching !== matching)
  const valid = factor && !stale
  const previous = last?.plan ?? null
  const displayed = last?.factor || factor
  const plan = valid && (manual || previous || fillFactorPlan({}, factor))
  const remote = !!(model && ready && useModel)
  const pending = !!busy
  const recent = history.at(-1)
  useEffect(() => {
    if (!model || !ready) setUseModel(false)
    if (!ready) confirm(false)
  }, [model, ready])
  function reset() {
    setLocalRetry(false)
    setError('')
    setDraft(null)
    confirm(false)
  }
  function input(t) {
    reset()
    setText(t)
  }
  function changeTable(value, mode = matching) {
    if (lock.current) return
    setMatching(mode)
    setRaw(value)
    setManual(null)
    setHistory([])
    input('')
  }
  function restart() {
    if (lock.current) return
    setLast(null)
    setHistory([])
    setManual(null)
    input('')
  }
  function paste(e) {
    if (lock.current) return
    const incoming = e.clipboardData.getData('text/plain')
    if (!incoming) return
    e.preventDefault()
    // Full tables replace the current table. Single cells can be corrected in place.
    const { selectionStart: a, selectionEnd: b } = e.currentTarget
    changeTable(
      /[\r\n]/.test(incoming) && /[\t,;]/.test(incoming)
        ? incoming
        : raw.slice(0, a) + incoming + raw.slice(b),
    )
  }
  function check(next, source, warnings = []) {
    const p = validateFactorPlan(next, factor, previous)
    if (previous && JSON.stringify(p) === JSON.stringify(previous))
      throw Error('与上版一致，请说明需要调整的图形属性。')
    if (previous?.yMin != null && p.yMin == null) throw Error('前版已固定纵轴，请直接指定新范围和间隔。')
    const notes = [...warnings]
    if (needsOrderCheck(factor, p)) {
      const earlier = last?.receipt?.orderCheck
      if (!earlier?.sourceId)
        notes.push(
          '两因素都重复且有缺测。本轮会在本机另建一个行列互换的工程，复核固定效应和计划比较，耗时会增加。不会自动替换原表的统计结果。',
        )
      else
        notes.push(
          earlier.status === 'same'
            ? '续改保留原检验与行列互换复核记录。'
            : '前版的行列互换复核有差异或不完整。修改图形不会消除差异，请先复核统计结果。',
        )
    }
    if (p.legendSize != null && !legendSizes.includes(p.legendSize))
      throw Error('图例字号请从 ' + legendSizes.join('、') + ' 磅中选择。')
    if (p.chart === 'line' && p.annotations !== 'none') notes.push(repeatedHint)
    const { tested, selected } = comparisonCounts(factor, p)
    if (selected > 0)
      notes.push(
        '总计检验 ' +
          tested +
          ' 对，图中' +
          (p.onlySignificant ? '最多' : '计划') +
          '标注 ' +
          selected +
          ' 对。' +
          (selected > 12
            ? '标注较多，可能重叠。建议在「手工设置」中缩小标注组对或分层范围，完整比较表会保留。'
            : ''),
      )
    if (p.chart === 'profileRows') notes.push('比较结果仅在表中显示，跨行个体轨迹不显示比较括号。')
    if (p.onlySignificant)
      notes.push('显著性筛选仅改变图上显示。请同时报告完整结果，避免忽略未达阈值的比较。')
    if (p.yMin != null) {
      if (factor.cells.flat(2).some((v) => v !== null && (v < p.yMin || v > p.yMax)))
        notes.push('部分观测超出纵轴范围，请核对显示范围。')
      if (['groupedBar', 'groupedBarDot'].includes(p.chart) && (p.yMin > 0 || p.yMax < 0))
        notes.push('柱图纵轴未包含零点，可能夸大差异。')
    }
    setManual(p)
    setDraft({ plan: p, source, notes, raw, matching })
  }
  function review() {
    if (lock.current || !valid) return
    reset()
    try {
      check(plan, '手工设置')
    } catch (e) {
      setError(e.message)
    }
  }
  async function propose(localOnly = false) {
    if (lock.current || !valid || !text.trim()) return
    reset()
    lock.current = true
    setBusy('plan')
    const question = text.trim()
    const askModel = remote && !localOnly
    const source = askModel ? 'DSH 模型' : '本地规则'
    try {
      const response = askModel
        ? await rpc({ op: 'factorPropose', meta: metadata(factor), text: question, previous })
        : proposeFactorLocal(question, factor, previous)
      const { reply, plan: next, questions = [], warnings = [] } = response
      setHistory((h) => [...h, { source, question, reply, warnings, questions }])
      if (!next || questions.length) {
        setLocalRetry(askModel)
        setError(questions.join(' ') || reply || '请补充实验单位和比较方向。')
        return
      }
      check(next, source, warnings)
    } catch (e) {
      setLocalRetry(askModel)
      setError(e.message || String(e))
    } finally {
      lock.current = false
      setBusy('')
    }
  }
  async function resume(baseId) {
    if (lock.current || !valid || !ready || last) return
    lock.current = true
    setBusy('resume')
    reset()
    try {
      const { receipt, plan, index } = await rpc({ op: 'nativeResume', confirmed: true, baseId, factor })
      if (
        !receipt?.resumed ||
        receipt.jobId !== baseId ||
        receipt.observations !== nObserved(factor) ||
        !Number.isInteger(index) ||
        index < 1
      )
        throw Error('恢复结果与当前表格不一致，请核对。')
      const checked = validateFactorPlan(plan, factor)
      rememberJob(true, baseId)
      setLast({ factor, raw, matching, plan: checked, receipt, index })
      setManual(checked)
      setHistory([])
      input('')
    } catch (e) {
      setError(e.message || '未能恢复，请确认使用本机之前的原表及编号。')
    } finally {
      lock.current = false
      setBusy('')
    }
  }
  async function run() {
    if (lock.current || !valid || !ready || !confirmed || draft?.raw !== raw || draft?.matching !== matching)
      return
    lock.current = true
    setBusy('run')
    confirm(false)
    setError('')
    try {
      const executable = validateFactorPlan(draft.plan, factor, previous)
      const receipt = await rpc({
        op: 'nativeTest',
        confirmed: true,
        factor,
        plan: executable,
        baseId: last?.receipt.jobId ?? null,
      })
      if (
        !receipt?.jobId ||
        !receipt.version ||
        !receipt.folder ||
        receipt.observations !== nObserved(factor) ||
        !!receipt.reused !== !!last ||
        !/^iVBORw0KGgo/.test(receipt.png) ||
        !receipt.results?.trim() ||
        (executable.simple !== 'none' && !receipt.comparisons?.trim())
      )
        throw Error('双因素运行回执不完整，请核对原生工程、表格回读和输出结果。')
      rememberJob(true, receipt.jobId)
      setLast({ factor, matching, plan: executable, receipt, index: (last?.index || 0) + 1, raw })
      setManual(executable)
      input('')
    } catch (e) {
      setError((e.message || String(e)) + ' 请先检查此任务再决定是否重试。')
    } finally {
      lock.current = false
      setBusy('')
    }
  }
  return (
    <div className="pl-factor" aria-label="Prism 双因素工作区">
      <style>{css}</style>
      <div className="pf-stack">
        <div className="pf-head">
          <strong>{last ? '沿用前版双因素工程' : '双因素分析 · 独立或重复测量'}</strong>
          <button type="button" disabled={pending} onClick={restart}>
            重开双因素对话
          </button>
        </div>
        <label htmlFor="pf-long">粘贴长表 · 行因素、列因素、读数，重复测量加第四列受试者 ID</label>
        <div className="pf-row">
          {['双因素示例', '重复测量示例', '缺测混合效应示例', '按列重复示例', '行列都重复示例'].map(
            (label, i) => (
              <button
                key={label}
                type="button"
                className="link"
                disabled={pending || !!raw.trim()}
                onClick={() =>
                  changeTable(
                    i === 0 ? sample : i < 3 ? repeatedSample(i === 2) : pairedExample(i === 4),
                    i === 3 ? 'cols' : i === 4 ? 'both' : 'rows',
                  )
                }
              >
                {label}
              </button>
            ),
          )}
        </div>
        <label className="pf-stack">
          配对方向
          <select
            aria-label="双因素配对方向"
            value={matching}
            disabled={pending}
            onChange={(e) => changeTable(raw, e.target.value)}
          >
            <option value="rows">三列独立，或四列按行重复（每个 ID 固定在同一列组）</option>
            <option value="cols">四列按列重复（每个 ID 固定在同一行组）</option>
            <option value="both">四列行列都重复（同一个 ID 跨行、跨列）</option>
          </select>
        </label>
        <textarea
          id="pf-long"
          className="pf-table"
          aria-label="双因素长表"
          rows={last ? 3 : 6}
          spellCheck={false}
          disabled={pending}
          placeholder={'时间\t处理\t响应\n早期\t对照\t9\n早期\t对照\t10\n…'}
          value={raw}
          onPaste={paste}
          onChange={(e) => changeTable(e.target.value)}
        />
        <div className="pf-note">
          首行写列名，每行一项观测。支持 TSV 或 CSV。两因素各 2–8 个水平，按首次出现排列。
          三列用于独立样本，四列需指定配对方向。同一 ID 在每种条件下仅出现一次。每个组合需 2–100
          个有效读数，每名受试者至少有两次读数。行列都重复时，每人在每个行水平及每个列水平都要有读数。缺测可将读数留空或省略相应记录。
          粘贴长表将替换本页内容。
        </div>
        {raw && (
          <div className="pf-row">
            {stale && (
              <button type="button" disabled={pending} onClick={() => changeTable(last.raw, last.matching)}>
                恢复前版长表
              </button>
            )}
            <button type="button" disabled={pending} className="link" onClick={() => changeTable('', 'rows')}>
              清空长表
            </button>
          </div>
        )}
        {!raw && stale && (
          <button type="button" disabled={pending} onClick={() => changeTable(last.raw, last.matching)}>
            恢复前版长表
          </button>
        )}
        {issue && (
          <div className="pf-warn" role="alert">
            {issue}
          </div>
        )}
        {stale && (
          <div className="pf-warn" role="alert">
            长表已更改。要续改请恢复前版长表，分析新数据请重开双因素对话。
          </div>
        )}
        {!ready && <div className="pf-note">请连接安装了 Prism 的 Windows DSH 执行工程。</div>}
        {valid && (
          <>
            {ready && <JobNotice factor running={busy === 'run'} />}
            {!last && ready && <ResumePanel factor busy={pending} onResume={resume} />}
            <fieldset className="pf-stack" disabled={pending}>
              <div className="pf-head">
                <b>{last ? '对话改图' : '实验设计与分析要求'}</b>
                {model && ready && (
                  <label className="pf-check">
                    <input
                      type="checkbox"
                      aria-label="使用 DSH 双因素建议"
                      checked={remote}
                      onChange={(e) => {
                        reset()
                        setUseModel(e.target.checked)
                      }}
                    />
                    使用 DSH 双因素建议
                  </label>
                )}
              </div>
              {factor.subjects && (
                <div className="pf-note">
                  <b>重复测量 · 原生图</b>　{repeatedHint}
                </div>
              )}
              {remote && (
                <div className="pf-note">
                  将发送本轮说明、因素与读数名称、水平名、各格样本量、各组受试者人数和前版方案，可能计费。
                  不附上长表读数或受试者 ID，请勿在说明或名称中填写敏感信息。
                </div>
              )}
              <textarea
                aria-label="双因素对话指令"
                rows={3}
                maxLength={1000}
                value={text}
                onChange={(e) => input(e.target.value)}
                placeholder={requestExample(last, factor)}
              />
              <div className="pf-row">
                <button type="button" onClick={() => input(requestExample(last, factor))}>
                  {last ? '填入双因素改图示例' : '填入双因素分析示例'}
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={pending || !text.trim()}
                  onClick={() => propose()}
                >
                  {busy === 'plan' ? '正在生成…' : '生成双因素草案'}
                </button>
              </div>
              {recent && (
                <details>
                  <summary>双因素对话记录 · {history.length} 条</summary>
                  {history.map((h, i) => (
                    <div key={i}>
                      <p>
                        {i + 1} · {h.question}
                      </p>
                      <p className="pf-note">
                        {h.source} · {[h.reply, ...h.questions, ...h.warnings].filter(Boolean).join(' ')}
                      </p>
                    </div>
                  ))}
                </details>
              )}
              {draft && draft.source !== '手工设置' && recent?.reply && (
                <div className="pf-note">{recent.reply}</div>
              )}
              <Editor
                factor={factor}
                plan={plan}
                previous={previous}
                onChange={(next) => {
                  reset()
                  setManual(next)
                }}
                review={review}
                disabled={pending}
              />
            </fieldset>
            {draft?.raw === raw && (
              <div className="pf-review pf-stack">
                <div className="pf-head">
                  <b>第 {(last?.index || 0) + 1} 版双因素草案</b>
                  <span className="pf-note">{draft.source} · 待确认</span>
                </div>
                <Plan factor={factor} plan={draft.plan} />
                <DegreesNote factor={factor} plan={draft.plan} />
                {draft.notes.map((s, i) => (
                  <span key={i} className="pf-warn">
                    {s}
                  </span>
                ))}
                <label className="pf-check">
                  <input
                    aria-label="确认运行双因素工程"
                    type="checkbox"
                    checked={confirmed}
                    disabled={!ready || pending}
                    onChange={(e) => confirm(e.target.checked)}
                  />
                  <span>
                    {factor.subjects
                      ? (factor.matching === 'cols'
                          ? '已核对按列配对、各行组独立、ID 跨组唯一'
                          : factor.matching === 'both'
                            ? '已核对行列都重复、相同 ID 为同一对象、不同对象相互独立'
                            : '已核对同一受试者按行配对、各列组间独立、ID 跨组唯一') +
                        (missingCount(factor)
                          ? '，确认 ' + missingCount(factor) + ' 项缺测及混合效应设计。'
                          : '，无缺测。')
                      : '已核对各组合观测相互独立，非重复测量。'}
                    已汇总技术重复，确认比较方向及校正，允许在本机 Prism
                    {last ? ' 另存工程副本' : ' 新建双因素工程'}并操作该窗口。
                    {needsLegacyDfWarning(factor, draft.plan) && '已知本机混合模型的自由度限制。'}
                    {needsOrderCheck(factor, draft.plan) &&
                      !last?.receipt?.orderCheck?.sourceId &&
                      '同意另建并操作行列互换复核工程。'}
                  </span>
                </label>
                <button
                  type="button"
                  className="primary"
                  onClick={run}
                  disabled={!ready || pending || !confirmed}
                >
                  {busy === 'run' ? '正在运行双因素分析…' : '在本机运行双因素分析'}
                </button>
              </div>
            )}
          </>
        )}
        {error && (
          <div role="alert" className="pf-warn">
            {error}
            {localRetry && valid && remote && text.trim() && (
              <div className="pf-row">
                <button type="button" disabled={pending} onClick={() => propose(true)}>
                  用本地规则重新生成
                </button>
                <small>仅本轮改用本地规则，保留原指令。生成后仍需核对并确认。</small>
              </div>
            )}
          </div>
        )}
        <div className="pf-note">实际执行时可能短暂显示独立的 Prism 窗口，请保存其他工作并避免手动干预。</div>
      </div>
      <div className="pf-sheet pf-stack">
        {busy === 'run' && (
          <b role="status">
            {draft && needsOrderCheck(factor, draft.plan) && !last?.receipt?.orderCheck?.sourceId
              ? '等待 Prism 完成原表与行列互换复核，请勿操作专用窗口…'
              : '等待 Prism 完成双因素分析和回读…'}
          </b>
        )}
        {last && <Result last={last} />}
        {factor && !last && <Matrix factor={factor} />}
        {factor && last && (
          <details>
            <summary>当前长表分组</summary>
            <div className="pf-stack">
              <Matrix factor={factor} />
            </div>
          </details>
        )}
        {!last && !factor && (
          <>
            <strong>选择与实验单位相符的长表</strong>
            <div>
              独立样本用三列。若同一对象在多个时间点反复测量，以时间为行因素、组别为列因素，并在第四列使用同一匿名
              ID。 缺测时省略相应记录，保留其他时间点的 ID。
            </div>
            <div className="pf-flow">
              <table>
                <thead>
                  <tr>
                    <th>时间 · 行因素</th>
                    <th>处理 · 列因素</th>
                    <th>响应 · 读数</th>
                    <th>受试者 ID</th>
                  </tr>
                </thead>
                <tbody>
                  {repeatedSample(false)
                    .split('\n')
                    .slice(1, 7)
                    .map((line, i) => (
                      <tr key={i}>
                        {line.split('\t').map((v, j) => (
                          <td key={j}>{v}</td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <small>
              重复测量示例节选。A1 和 A2 分别在三个时间点测量。请勿通过删掉 ID 将重复观测当成独立样本。
            </small>
          </>
        )}
        <div className="pf-card pf-stack">
          <b>怎样理解交互作用</b>
          <div>
            交互作用检验{displayed ? '「' + displayed.colTitle + '」' : '一个因素'}的效应是否随
            {displayed ? '「' + displayed.rowTitle + '」' : '另一因素'}
            的水平改变。某一层显著、另一层不显著，单凭这一点无法判断交互作用。
          </div>
          <div>
            简单效应比较固定一个因素，逐层对另一因素的水平做两两比较。超过两个水平时，这些比较与层内总体 F
            检验回答不同的问题。请按预设方向选择并查阅校正后的 P 值。
          </div>
          <span className="pf-note">
            {displayed?.subjects
              ? '请核对受试者之间相互独立、重复观测配对正确，并结合残差和缺测机制评估模型是否合适。'
              : '请核对观测独立、残差近似正态、各组方差相近。同一对象反复测量时请改用带 ID 的四列长表。'}
          </span>
        </div>
      </div>
    </div>
  )
}
