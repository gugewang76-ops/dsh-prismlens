import { spreadLabels, columnDisplaySummary, cleanColumnDisplay } from './native-display.js'
import { styleFonts } from './native-style.js'
import ResumePanel, { JobNotice, rememberJob } from './ResumePanel.jsx'
import React, { useEffect, useRef, useState } from 'react'
import NativeStyle from './NativeStyle.jsx'
import { styleFields, styleSummary, mergeStyle } from './native-style.js'
import { nativeExamples, proposeNativeLocal } from './native-intent.mjs'
import {
  nativeMethods,
  nativeChoices,
  nativeCorrections,
  nativeSchemes,
  nativeCharts,
  nativeLabels,
  correctionChoices,
  customCorrection,
  isMatched,
  nativePairs,
  fillNativePlan,
  validateNativeGroups,
  validateNativePlan,
} from './native-plan.js'

const css = `
.pln2{color:var(--ink);font-size:13px;line-height:1.6;overflow-wrap:anywhere}
.pln2 .pn-row,.pln2 .pn-head,.pln2 .pn-check{display:flex;align-items:center;flex-wrap:wrap;gap:7px}
.pln2 .pn-head{justify-content:space-between}
.pln2 .pn-check{align-items:flex-start;flex-wrap:nowrap;cursor:pointer}
.pln2 .pn-check input{margin-top:3px;flex:none}
.pln2 .pn-mark{color:var(--green);font-weight:600}
.pln2 .pn-tip{font-size:12px;color:#526b6d}
.pln2 .pn-block{display:grid;gap:9px;min-width:0;grid-template-columns:minmax(0,1fr)}
.pln2 .pn-frame,.pln2 .pn-review{padding:12px 14px;border:1px solid var(--border);border-radius:10px}
.pln2 .pn-review{background:#f0faf5;border-color:#bfdfd3}
.pln2 .pn-frame>summary{font-weight:600}
.pln2 .pn-frame[open]>summary{margin-bottom:10px}
.pln2 summary{color:var(--green);cursor:pointer}
.pln2 .pn-fields,.pln2 .pn-axis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 12px}
.pln2 .pn-axis{grid-template-columns:repeat(3,minmax(0,1fr))}
.pln2 .pn-field{display:grid;gap:3px;grid-template-columns:minmax(0,1fr);color:#506a69}
.pln2 .pn-field input,.pln2 .pn-field select{width:100%;color:var(--ink)}
.pln2 .pn-summary{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 10px;margin:0}
.pln2 .pn-summary dt{color:#536e6e}.pln2 .pn-summary dd{margin:0}
.pln2 .pn-warn{padding:9px 11px;color:#82420f;background:#fff2df;border-radius:8px}
.pln2 textarea{width:100%;resize:vertical}
.pln2 .pn-scroll{max-height:270px;max-width:100%;overflow:auto;min-width:0}
.pln2 .pn-pairs{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:4px;padding:4px 2px}
.pln2 .pn-scroll table{min-width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.pln2 .pn-scroll th,.pln2 .pn-scroll td{white-space:nowrap;border-bottom:1px solid #dbe7e3}
.pln2 .pn-scroll th{position:sticky;top:0;background:#e6f2ec}
.pln2 .pn-scroll td{background:white}
.pln2 .pln2-png{display:block;width:100%;height:auto;background:white;border-radius:6px}
.pln2 .pn-export{white-space:pre;line-height:1.6;font-size:12px;padding:8px;background:white;margin:6px 0 0}
.pln2 .pn-side{min-width:0;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.pln2 .pn-side details{min-width:0}
@container prism (max-width:850px){.pln-lab .pln2{grid-template-columns:minmax(0,1fr)}}
@container prism (max-width:440px){.pln2 .pn-fields{grid-template-columns:minmax(0,1fr)}}
`

const axisKeys = ['yMin', 'yMax', 'yStep']
const pairLabel = (names, [i, j]) => names[i] + ' vs. ' + names[j]
const styleOnly = (p) =>
  Object.fromEntries(
    ['chart', 'scheme', 'yMin', 'yMax', 'yStep', 'yTitle', 'title', 'spread', ...styleFields]
      .filter((k) => Object.hasOwn(p, k))
      .map((k) => [k, p[k]]),
  )
const selected = (list, pair) => list.some((v) => String(v) === String(pair))
const selectedLabels = (names, pairs) => pairs.map((pair) => pairLabel(names, pair)).join('、')
const valuesOf = (list) => Object.fromEntries(list.map((v) => [v, v]))
const methodRelation = (p) =>
  p.method === 'descriptive' ? '仅描述' : isMatched(p.method) ? '同一对象按行配对' : '各组独立'
const fresh = (n) => fillNativePlan({ method: '', pairs: [] }, n)
const axis = (p) => (p.yMin === null ? '自动' : p.yMin + ' 至 ' + p.yMax + '，间隔 ' + p.yStep)
const suggestion = (names, last) => {
  const isDemo = names.join('|') === 'Control|Model|Low|High'
  if (!last)
    return isDemo
      ? nativeExamples.start
      : names.length === 2
        ? '两组来自独立实验单位，比较均值，用 Welch t 检验，画散点图并标星号。'
        : '各组独立，普通单因素 ANOVA，首列为对照，Dunnett 校正，箱线图，标注星号。'
  const p = last.plan
  if (isDemo && p.pairs.some(([a, b]) => a === 2 && b === 3)) return nativeExamples.bar
  return (
    '改为柱图叠加散点，Colorblind Safe 配色，纵轴标题改为“净读数”' +
    (p.pairs.length ? '，标注精确 P 值。' : '。')
  )
}

function Field({ label, value, options, onChange, disabled = false, type = 'text', maxLength = 60 }) {
  const shared = {
    'aria-label': label,
    disabled,
    value: value ?? '',
    onChange: (e) => onChange(e.target.value),
  }
  return (
    <label className="pn-field">
      {label}
      {options ? (
        <select {...shared}>
          {Object.entries(options).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      ) : (
        <input
          {...shared}
          type={type}
          step={type === 'number' ? 'any' : undefined}
          maxLength={maxLength}
          placeholder={type === 'number' ? '自动' : ''}
        />
      )}
    </label>
  )
}
function PairChecks({ names, list, checked, change, label }) {
  return (
    <div className="pn-scroll pn-pairs">
      {list.map((pair) => {
        const value = selected(checked, pair)
        return (
          <label className="pn-check" key={pair.join('-')}>
            <input
              type="checkbox"
              aria-label={label + ' ' + pairLabel(names, pair)}
              checked={value}
              onChange={() =>
                change(value ? checked.filter((p) => String(p) !== String(pair)) : [...checked, pair])
              }
            />
            {pairLabel(names, pair)}
          </label>
        )
      })}
    </div>
  )
}

function Manual({ p, names, onChange, locked, previous }) {
  const n = names.length
  const all = nativePairs(n)
  const corrections = correctionChoices(p.method)
  const change = (patch) => {
    const out = cleanColumnDisplay({ ...p, ...patch }, patch)
    for (const key in patch) if (patch[key] === undefined) delete out[key]
    onChange(out)
  }
  const setMethod = (method, correction = 'none') =>
    onChange(fillNativePlan({ ...styleOnly(p), method, correction }, n))
  const setPairs = (pairs) =>
    change({
      pairs,
      shown: null,
      annotations: pairs.length ? (p.pairs.length ? p.annotations : 'stars') : 'none',
    })
  const numeric = (k, i) => (
    <Field
      key={k}
      label={['纵轴下限', '纵轴上限', '纵轴间隔'][i]}
      type="number"
      value={p[k]}
      onChange={(x) => change({ [k]: x === '' ? null : Number(x) })}
    />
  )
  return (
    <div className="pn-block">
      <Field
        label="原生检验方法"
        disabled={locked}
        value={p.method}
        options={{
          '': '选择方法并核实样本关系',
          ...Object.fromEntries(nativeChoices(n).map((k) => [k, nativeMethods[k]])),
        }}
        onChange={(x) => setMethod(x)}
      />
      {p.method && (
        <div className="pn-tip">
          {methodRelation(p)}
          {isMatched(p.method) ? ' · 各列须等长且逐行完整' : ''}
          {locked ? ' · 改图时锁定检验和校正，调整分析请重开对话。' : ''}
        </div>
      )}
      {corrections.length > 1 && (
        <Field
          label="原生比较校正"
          value={p.correction}
          disabled={locked}
          options={Object.fromEntries(corrections.map((k) => [k, nativeCorrections[k]]))}
          onChange={(c) => setMethod(p.method, c)}
        />
      )}
      {!locked && customCorrection(p.correction) && (
        <>
          <div className="pn-head">
            <b>纳入检验 · {p.pairs.length} 对</b>
            <div className="pn-row">
              <button type="button" onClick={() => setPairs(all.filter(([a]) => a === 0))}>
                与首列比较
              </button>
              {all.length <= 20 && (
                <button type="button" onClick={() => setPairs(all)}>
                  全选
                </button>
              )}
              <button type="button" onClick={() => setPairs([])}>
                清空组对
              </button>
            </div>
          </div>
          <PairChecks names={names} list={all} checked={p.pairs} change={setPairs} label="检验" />
        </>
      )}
      <div className="pn-fields">
        <Field
          label="原生图型"
          value={p.chart}
          options={nativeCharts}
          onChange={(chart) => change({ chart })}
        />
        {p.chart !== 'box' && (
          <Field
            label="均值与误差线"
            value={p.spread ?? 'sd'}
            options={spreadLabels}
            onChange={(spread) => change({ spread })}
          />
        )}
        <Field
          label="原生配色"
          value={p.scheme}
          options={valuesOf(nativeSchemes)}
          onChange={(scheme) => change({ scheme })}
        />
        <Field label="原生图题" value={p.title} onChange={(title) => change({ title })} />
        <Field label="原生纵轴标题" value={p.yTitle} onChange={(yTitle) => change({ yTitle })} />
      </div>
      <NativeStyle plan={p} names={names} onChange={(patch) => onChange(mergeStyle(p, patch, previous))} />
      <div className="pn-axis">{axisKeys.map(numeric)}</div>
      <div className="pn-head">
        <span className="pn-tip">纵轴请全部留空或填全三项。</span>
        <button
          type="button"
          className="link"
          onClick={() => change({ yMin: null, yMax: null, yStep: null })}
        >
          自动缩放
        </button>
      </div>
      {!!p.pairs.length && (
        <>
          <Field
            label="原生显著性标注"
            value={p.annotations}
            options={nativeLabels}
            onChange={(annotations) =>
              change({ annotations, ...(annotations === 'none' ? { shown: null } : {}) })
            }
          />
          {p.annotations !== 'none' && (
            <details className="pn-frame">
              <summary>标注筛选、字体和括号</summary>
              <label className="pn-check">
                <input
                  type="checkbox"
                  checked={!!p.onlySignificant}
                  onChange={(e) => change({ onlySignificant: e.target.checked })}
                />
                只标 P ≤ 0.05 的比较
              </label>
              <div className="pn-tip">
                多重比较使用校正后的 P 值。图上筛选不改变检验范围，请同时报告完整结果。
              </div>
              <div className="pn-fields">
                <Field
                  label="标注字体"
                  value={p.annotationFont ?? ''}
                  options={{ '': '沿用 Prism', ...valuesOf(styleFonts) }}
                  onChange={(v) => change({ annotationFont: v || undefined })}
                />
                <Field
                  label="标注字号（6–24 磅）"
                  type="number"
                  value={p.annotationSize}
                  onChange={(v) => change({ annotationSize: v ? Number(v) : undefined })}
                />
                <Field
                  label="括号线宽（磅）"
                  value={p.bracketWidth ?? ''}
                  options={{ '': '沿用 Prism', ...valuesOf(['0.25', '0.5', '1', '2', '3']) }}
                  onChange={(v) => change({ bracketWidth: v ? Number(v) : undefined })}
                />
                <Field
                  label="标注与括号间距（厘米）"
                  type="number"
                  value={p.labelGap}
                  onChange={(v) => change({ labelGap: v ? Number(v) : undefined })}
                />
              </div>
            </details>
          )}
          {p.annotations !== 'none' && p.pairs.length > 1 && (
            <>
              <div className="pn-head">
                <b>图上显示 · {(p.shown ?? p.pairs).length} 对</b>
                <div className="pn-row">
                  {p.pairs.length <= 20 && (
                    <button type="button" onClick={() => change({ shown: null })}>
                      显示全部
                    </button>
                  )}
                  <button type="button" onClick={() => change({ shown: [] })}>
                    重新选择
                  </button>
                </div>
              </div>
              <PairChecks
                names={names}
                list={p.pairs}
                checked={p.shown ?? p.pairs}
                label="标注"
                change={(shown) => change({ shown: shown.length === p.pairs.length ? null : shown })}
              />
              <span className="pn-tip">最多标注 20 对。取消标注保留原检验和校正范围。</span>
            </>
          )}
        </>
      )}
    </div>
  )
}

function Plan({ plan: p, names }) {
  return (
    <dl className="pn-summary">
      <dt>统计</dt>
      <dd>
        {nativeMethods[p.method]} · {methodRelation(p)}
        {p.method !== 'descriptive' ? ' · α = 0.05' : ''}
      </dd>
      {!!p.pairs.length && (
        <>
          <dt>检验 {p.pairs.length} 对</dt>
          <dd>
            {p.correction !== 'none' && nativeCorrections[p.correction] + ' · '}
            {selectedLabels(names, p.pairs)}
            {names.length === 2 && '（差值或比值方向见 Prism 结果表）'}
          </dd>
        </>
      )}
      <dt>图形</dt>
      <dd>
        {nativeCharts[p.chart]}
        {p.chart !== 'box' && ' · ' + spreadLabels[p.spread ?? 'sd']} · {p.scheme}
      </dd>
      {styleSummary(p, names) && (
        <>
          <dt>样式</dt>
          <dd>{styleSummary(p, names)}</dd>
        </>
      )}
      <dt>图题</dt>
      <dd>{p.title}</dd>
      <dt>纵轴</dt>
      <dd>
        {p.yTitle} · {axis(p)}
      </dd>
      <dt>标注</dt>
      <dd>
        {nativeLabels[p.annotations]}
        {columnDisplaySummary(p) && ' · ' + columnDisplaySummary(p)}
        {p.annotations !== 'none' &&
          (p.shown
            ? ' · 仅 ' + selectedLabels(names, p.shown)
            : p.onlySignificant
              ? ' · 全部检验组对中筛选'
              : ' · 全部比较')}
      </dd>
    </dl>
  )
}

function Table({ groups }) {
  const nrows = Math.max(...groups.map((g) => g.values.length))
  return (
    <div className="pn-scroll">
      <table>
        <thead>
          <tr>
            {groups.map((g) => (
              <th key={g.name}>
                {g.name}
                <br />n = {g.values.filter(Number.isFinite).length}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: nrows }, (_, j) => (
            <tr key={j}>
              {groups.map((g) => (
                <td key={g.name}>{g.values[j] ?? '—'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Result({ last }) {
  const { plan, receipt: r, names } = last
  return (
    <div className="pn-side">
      <strong role="status">
        第 {last.index} 版原生结果 · 已回读 {r.observations} 项
      </strong>
      <span className="pn-tip">
        {r.version} · {r.resumed ? '已核验并恢复' : r.reused ? '基于前版工程另存' : '从数据表新建'}
        <br />
        {r.folder}
      </span>
      <details>
        <summary>已执行方案</summary>
        <Plan plan={plan} names={names} />
      </details>
      <img className="pln2-png" src={'data:image/png;base64,' + r.png} alt="Prism 原生导出图" />
      {[
        [nativeMethods[plan.method] + ' · 原生结果', r.results],
        ['原生比较表', r.comparisons],
      ].map(([k, v]) =>
        v ? (
          <details key={k}>
            <summary>{k}</summary>
            <pre className="pn-scroll pn-export">{v}</pre>
          </details>
        ) : null,
      )}
    </div>
  )
}

export default function NativeTest({ rpc, groups, model = false }) {
  let data = [],
    issue = ''
  try {
    data = validateNativeGroups(groups)
  } catch (e) {
    issue = e.message
  }
  const signature = JSON.stringify(data)
  const [last, setLast] = useState(null)
  const [history, setHistory] = useState([])
  const [busy, setBusy] = useState('')
  const [draft, setDraft] = useState(null)
  const [confirmed, confirm] = useState(false)
  const [text, setText] = useState('')
  const [manual, setManual] = useState(null)
  const [useModel, setUseModel] = useState(false)
  const [error, setError] = useState('')
  const [localRetry, setLocalRetry] = useState(false)
  const lock = useRef(false)
  const current = useRef(signature)
  current.current = signature
  const names = data.map((g) => g.name)
  const counts = data.map((g) => g.values.filter(Number.isFinite).length)
  const observations = counts.reduce((a, b) => a + b, 0)
  const available = typeof rpc === 'function'
  const stale = !!last && last.signature !== signature
  const active = !issue && !stale
  const remote = available && model && useModel
  const old = last?.plan
  const p = manual || old || (data.length ? fresh(data.length) : null)
  const pending = !!busy
  function invalidate() {
    setDraft(null)
    confirm(false)
    setLocalRetry(false)
    setError('')
  }
  useEffect(() => {
    invalidate()
    setText('')
    setManual(null)
    setHistory([])
  }, [signature])
  useEffect(() => {
    if (!model || !available) {
      setUseModel(false)
      confirm(false)
    }
  }, [model, available])
  function restart() {
    if (lock.current) return
    invalidate()
    setLast(null)
    setManual(null)
    setHistory([])
    setText('')
  }
  function input(t) {
    invalidate()
    setText(t)
  }
  function adjust(next) {
    invalidate()
    setManual(next)
  }
  function check(next, source, warnings = []) {
    const refit = old && old.yMin != null && next.yMin === null && next.yMax === null && next.yStep === null
    if (refit) {
      const xs = data.flatMap((g) => g.values).filter(Number.isFinite)
      const lo = Math.min(0, ...xs),
        hi = Math.max(0, ...xs)
      const target = (hi - lo) / 6 || 1
      const unit = 10 ** Math.floor(Math.log10(target))
      const yStep = [1, 2, 2.5, 5, 10].map((v) => v * unit).find((v) => v >= target)
      const round = (x) => Number(x.toPrecision(12))
      if (!Number.isFinite(yStep) || yStep <= 0) throw Error('无法自动估计刻度，请手动指定纵轴范围。')
      next = {
        ...next,
        yMin: round(yStep * (Math.floor(lo / yStep) - (lo < 0 ? 1 : 0))),
        yMax: round(yStep * (Math.ceil(hi / yStep) + 1)),
        yStep: round(yStep),
      }
    }
    const plan = validateNativePlan(next, data, old)
    if (old && JSON.stringify(old) === JSON.stringify(plan))
      throw Error('设置与前版相同，请指定新的图形修改。')
    const notes = [...warnings]
    if (
      !old &&
      (plan.widthCm == null || plan.labelAngle == null) &&
      names.some((name) => /[\u3400-\u9fff]/.test(name) || name.length > 8)
    )
      notes.push('图宽或角度留空时，新图会按横轴标签长度调整。请在导出图中核对文字间距。')
    if (refit) notes.push('上版使用固定纵轴，已按本机数据范围重新估算固定上下限和间隔。请核对后确认。')
    if (
      plan.yMin !== null &&
      data.some((g) => g.values.some((x) => x !== null && (x < plan.yMin || x > plan.yMax)))
    )
      notes.push('部分读数落在纵轴范围之外，图形可能裁点。请核对上下限。')
    if (plan.chart === 'bar' && plan.yMin !== null && (plan.yMin > 0 || plan.yMax < 0))
      notes.push('柱图的纵轴未包含零，差异可能被夸大。')
    setManual(plan)
    setDraft({ plan, source, signature, notes })
  }
  function review() {
    if (!active || lock.current) return
    invalidate()
    try {
      check(p, '手工调整')
    } catch (e) {
      setError(e.message)
    }
  }
  async function propose(localOnly = false) {
    if (!active || lock.current || !text.trim()) return
    invalidate()
    const prompt = text.trim()
    const askModel = remote && !localOnly
    const source = askModel ? 'DSH 模型' : '本地规则'
    lock.current = true
    setBusy('plan')
    try {
      const result = askModel
        ? await rpc({ op: 'nativePropose', names, counts, text: prompt, previous: old || null })
        : proposeNativeLocal(prompt, data, old)
      if (current.current !== signature) return
      const { plan, reply, questions = [], warnings = [] } = result
      setHistory((h) => [...h, { prompt, source, reply, questions, warnings }])
      if (questions.length || !plan) {
        setLocalRetry(askModel)
        setError(questions.join(' ') || warnings.join(' ') || reply || '请补充实验设计。')
        return
      }
      check(plan, source, warnings)
    } catch (e) {
      if (current.current === signature) {
        setLocalRetry(askModel)
        setError(e.message || String(e))
      }
    } finally {
      lock.current = false
      setBusy('')
    }
  }
  async function resume(baseId) {
    if (lock.current || !active || !available || last) return
    lock.current = true
    setBusy('resume')
    invalidate()
    try {
      const { receipt, plan, index } = await rpc({
        op: 'nativeResume',
        confirmed: true,
        baseId,
        groups: data,
      })
      if (
        !receipt?.resumed ||
        receipt.jobId !== baseId ||
        receipt.observations !== observations ||
        current.current !== signature ||
        !Number.isInteger(index) ||
        index < 1
      )
        throw Error('恢复结果与当前表格不一致，请核对。')
      const checked = validateNativePlan(plan, data)
      rememberJob(false, baseId)
      setLast({ signature, names, plan: checked, receipt, index })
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
    if (!active || !available || lock.current || !confirmed || !draft || draft.signature !== signature) return
    lock.current = true
    confirm(false)
    setBusy('run')
    setError('')
    try {
      const plan = validateNativePlan(draft.plan, data, old)
      const receipt = await rpc({
        op: 'nativeTest',
        confirmed: true,
        groups: data,
        plan,
        baseId: last?.receipt.jobId || null,
      })
      if (
        !receipt?.jobId ||
        receipt.observations !== observations ||
        !receipt.version ||
        !receipt.folder ||
        !/^iVBORw0KGgo/.test(receipt.png) ||
        !receipt.results?.trim() ||
        (names.length > 2 && plan.pairs.length && !receipt.comparisons?.trim())
      )
        throw Error('回执不完整。请检查本轮原生工程、回读数量和导出结果。')
      rememberJob(false, receipt.jobId)
      setLast({ plan, receipt, signature, names, index: (last?.index || 0) + 1 })
      setManual(plan)
      setDraft(null)
      setText('')
    } catch (e) {
      setError((e.message || String(e)) + ' 请先检查当前任务，再决定是否重试。')
    } finally {
      lock.current = false
      setBusy('')
    }
  }
  const recent = history.at(-1)
  return (
    <div className="pln2" aria-label="Prism 原生工作区">
      <style>{css}</style>
      <div className="pln2-left">
        <div className="pn-head">
          <strong>{last ? '继续修改原生图' : '从数据表新建分析'}</strong>
          <button type="button" disabled={pending} onClick={restart}>
            重开原生对话
          </button>
        </div>
        {issue && (
          <div className="pn-warn" role="alert">
            {issue} 请在「数据」页粘贴每组一列的数值表，首行填组名。
          </div>
        )}
        {stale && (
          <div className="pn-warn" role="alert">
            主表已变化，前版结果仍保留。请还原原数据后继续改图，或重开原生对话分析新数据。
          </div>
        )}
        {!available && (
          <div className="pn-warn" role="alert">
            可在此核对方案。实际执行需要连接 Windows 本机 DSH。
          </div>
        )}
        {available && <JobNotice running={busy === 'run'} />}
        {active && !last && available && <ResumePanel busy={pending} onResume={resume} />}
        {active && (
          <>
            <div className="pn-tip">
              <strong className="pn-mark">
                {names.length} 组 · {observations} 个有效读数
              </strong>
              　
              {last
                ? '沿用已保存的工程。检验已锁定，改图另存新版本。'
                : '输入实验目的和样本关系，或展开手工设置。请先核对右侧分组。'}
            </div>
            <fieldset disabled={pending} className="pn-block" style={{ border: 0, padding: 0, margin: 0 }}>
              <div className="pn-head">
                <b>{remote ? '模型建议' : '本地建议'}</b>
                {model && available && (
                  <label className="pn-check">
                    <input
                      type="checkbox"
                      aria-label="使用 DSH 模型建议"
                      checked={remote}
                      onChange={(e) => {
                        invalidate()
                        setUseModel(e.target.checked)
                      }}
                    />
                    使用 DSH 模型建议
                  </label>
                )}
              </div>
              {remote && (
                <div className="pn-tip">
                  将发送本次文字、组名、各组样本数及前版方案，可能计费。不会附上原始读数，文字中请勿输入隐私信息。
                </div>
              )}
              <textarea
                aria-label="原生对话指令"
                value={text}
                maxLength={1000}
                rows={3}
                onChange={(e) => input(e.target.value)}
                placeholder={
                  last
                    ? '例如“第一列蓝色，第二列 #D43F3A，图宽 14 cm，横轴标签倾斜 45 度”'
                    : names.length === 2
                      ? '例如，两列为同一批对象的前后测量，比较均值，画散点图。'
                      : '例如，各组独立，以首列为对照做 Dunnett 比较，用箱线图展示。'
                }
              />
              <div className="pn-row">
                {!last && (
                  <button type="button" onClick={() => input(suggestion(names, last))}>
                    填入分析示例
                  </button>
                )}
                {last && (
                  <>
                    <button type="button" onClick={() => input(suggestion(names, last))}>
                      填入柱图改图
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        input(
                          old.pairs.length && old.pairs.length <= 20
                            ? nativeExamples.box
                            : '改为箱线图，Viridis 配色。',
                        )
                      }
                    >
                      填入箱线改图
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        input(
                          '第一列蓝色，第二列 #D43F3A，图宽 14 cm，横轴标签倾斜 45 度，字体用 Arial，字号 12。',
                        )
                      }
                    >
                      填入样式改图
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="primary"
                  onClick={() => propose()}
                  disabled={!text.trim() || pending}
                >
                  {busy === 'plan' ? '正在生成…' : '生成原生草案'}
                </button>
              </div>
              {recent && (
                <details>
                  <summary>对话记录 · {history.length} 条</summary>
                  {history.map((h, i) => (
                    <div key={i}>
                      <p>
                        <b>{i + 1} · </b>
                        {h.prompt}
                      </p>
                      <p className="pn-tip">
                        {h.source} · {[h.reply, ...h.questions, ...h.warnings].filter(Boolean).join(' ')}
                      </p>
                    </div>
                  ))}
                </details>
              )}
              {draft && draft.source !== '手工调整' && recent?.reply && (
                <div className="pn-tip">{recent.reply}</div>
              )}
              <details className="pn-frame">
                <summary>手工设置 · 检验、组对与图形</summary>
                <div className="pn-block">
                  <Manual p={p} names={names} onChange={adjust} locked={!!last} previous={old} />
                  <button type="button" disabled={!p.method} onClick={review}>
                    核对手工方案
                  </button>
                </div>
              </details>
            </fieldset>
            {draft?.signature === signature && (
              <div className="pn-review pn-block">
                <div className="pn-head">
                  <b>第 {(last?.index || 0) + 1} 版草案</b>
                  <span className="pn-tip">{draft.source} · 待确认</span>
                </div>
                <Plan plan={draft.plan} names={names} />
                {draft.notes.map((s, i) => (
                  <span className="pn-warn" key={i}>
                    {s}
                  </span>
                ))}
                <label className="pn-check">
                  <input
                    type="checkbox"
                    aria-label="确认运行原生工程"
                    checked={confirmed}
                    disabled={!available || pending}
                    onChange={(e) => confirm(e.target.checked)}
                  />
                  已核对样本关系、方法和组对，并保存其他工作。允许在本机 Prism{' '}
                  {last ? '另存工程副本' : '新建工程'}及操作对应窗口。
                </label>
                <button
                  type="button"
                  className="primary"
                  disabled={!available || pending || !confirmed}
                  onClick={run}
                >
                  {busy === 'run' ? '正在运行本机 Prism…' : '在本机运行 Prism'}
                </button>
              </div>
            )}
          </>
        )}
        {error && (
          <div className="pn-warn" role="alert">
            {error}
            {localRetry && active && remote && text.trim() && (
              <div className="pn-row">
                <button type="button" disabled={pending} onClick={() => propose(true)}>
                  用本地规则重新生成
                </button>
                <small>仅本轮改用本地规则，保留原指令。生成后仍需核对并确认。</small>
              </div>
            )}
          </div>
        )}
        <span className="pn-tip">操作限本次新建的 Prism 窗口。运行中可能短暂显示对话框，请勿手动干预。</span>
      </div>
      <div className="pln2-right">
        {busy === 'run' && <b role="status">正在等待 Prism 回读数据和导出结果…</b>}
        {last && <Result last={last} />}
        {!!data.length &&
          (last ? (
            <details>
              <summary>当前数据表</summary>
              <Table groups={data} />
            </details>
          ) : (
            <>
              <div className="pn-head">
                <b>当前数据表</b>
                <span className="pn-tip">每列一组 · 空格按缺失处理</span>
              </div>
              <Table groups={data} />
              <span className="pn-tip">
                在「数据」页粘贴 2–12 列或导入 CSV /
                TSV。独立组可不等长，配对或重复测量需完整逐行对应。确认运行后，这里将显示 Prism
                的原生图和统计表。
              </span>
            </>
          ))}
      </div>
    </div>
  )
}
