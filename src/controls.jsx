import React, { useState, useRef } from 'react'
import {
  dunnettPairs,
  initial,
  table,
  palette,
  methods,
  designs,
  corrections,
  charts,
  errors,
  annotations,
  has,
  toggle,
  allPairs,
  read,
  checkPatch,
} from './model.js'
import { interpret } from './intent.js'
export function Select({ label, value, onChange, options }) {
  return (
    <label className="pl-field">
      {label}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(options).map(([id, v]) => (
          <option key={id} value={id}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Data({ s, set, replace, notify }) {
  const [page, go] = useState(0),
    file = useRef(null),
    [header, head] = useState('auto')
  const m = s.matrix,
    n = m[0].length
  const start = Math.min(page, Math.floor(Math.max(0, m.length - 2) / 20)) * 20
  const rows = Math.max(8, m.length - 1)
  function replaceTable(raw) {
    try {
      const matrix = table(raw, header === 'auto' ? 'auto' : header === 'yes')
      replace(initial(matrix, false))
      go(0)
      notify('已替换整张表。请核对首行组名及样本关系。')
    } catch (e) {
      notify(e.message)
    }
  }
  function change(i, j, value) {
    const matrix = m.slice()
    while (matrix.length <= i) matrix.push(Array(n).fill(''))
    matrix[i] = matrix[i].slice()
    matrix[i][j] = value
    set({ matrix, demo: false }, i + ':' + j)
  }
  function paste(e) {
    const t = e.clipboardData.getData('text/plain')
    if (/[\n\t,;]/.test(t.trimEnd()) || t.includes('\t')) {
      e.preventDefault()
      if (!t.trim()) return
      if (!/[\t,;]/.test(t) && e.target.dataset.j) {
        const j = +e.target.dataset.j,
          idx = +e.target.dataset.i
        const matrix = m.map((r) => r.slice()),
          lines = t.trimEnd().split(/\r?\n/)
        if (idx + lines.length > 1001) return notify('每列最多 1000 行。')
        lines.forEach((v, i) => {
          while (matrix.length <= i + idx) matrix.push(Array(n).fill(''))
          matrix[idx + i][j] = v.trim()
        })
        set({ matrix, demo: false })
        notify('已从所选单元格向下粘贴。')
        return
      }
      replaceTable(t)
    }
  }
  const resize = (delta) => {
    const matrix = m.map((r, i) => (delta > 0 ? [...r, i === 0 ? '组 ' + (n + 1) : ''] : r.slice(0, -1)))
    replace({ ...initial(matrix, false), title: s.title, yTitle: s.yTitle })
    notify('组数已变更，请重新确认分析和比较。')
  }
  return (
    <>
      <div className="pl-row">
        <strong>分组数据</strong>
        <span className="pl-flex" />
        <button onClick={() => file.current.click()}>导入 CSV / TSV</button>
        <input
          hidden
          type="file"
          ref={file}
          accept=".csv,.tsv,.txt"
          onChange={async (e) => {
            const f = e.target.files[0]
            e.target.value = ''
            if (f)
              try {
                if (f.size > 250000) throw Error('文件超过 250 KB。')
                replaceTable(await f.text())
              } catch (err) {
                notify(err.message)
              }
          }}
        />
        <button
          onClick={() => {
            replace(initial([['组 1', '组 2']], false))
            go(0)
          }}
        >
          清空
        </button>
      </div>
      <p className="pl-help">一列一组。点任意格粘贴多列可替换整表，支持撤销。</p>
      <div className="pl-gridbox" onPaste={paste}>
        <table className="pl-grid">
          <tbody>
            {[0, ...Array.from({ length: Math.min(20, rows - start) }, (_, i) => start + i + 1)].map((i) => (
              <tr key={i}>
                <th>{i === 0 ? '#' : i}</th>
                {m[0].map((_, j) => (
                  <td key={j} style={i === 0 ? { boxShadow: 'inset 0 3px ' + s.colors[j] } : {}}>
                    <input
                      aria-label={i === 0 ? '组名 ' + (j + 1) : '第 ' + i + ' 行第 ' + (j + 1) + ' 列'}
                      data-i={i}
                      data-j={j}
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={i === 0 ? 40 : 200}
                      value={m[i]?.[j] ?? ''}
                      onChange={(e) => change(i, j, e.target.value)}
                      onFocus={(e) => e.target.select()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          e.currentTarget
                            .closest('table')
                            .querySelector('input[data-i="' + (i + 1) + '"][data-j="' + j + '"]')
                            ?.focus()
                        }
                      }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pl-row pl-small">
        <button disabled={n >= 12} onClick={() => resize(1)}>
          ＋ 组
        </button>
        <button disabled={n <= 2} onClick={() => resize(-1)}>
          移除末组
        </button>
        <button
          disabled={m.length >= 1001}
          onClick={() => {
            const size = Math.min(1000, rows + 1)
            const matrix = m.slice()
            while (matrix.length <= size) matrix.push(Array(n).fill(''))
            set({ matrix })
            go(Math.floor((size - 1) / 20))
          }}
        >
          ＋ 行
        </button>
        <span className="pl-flex" />
        <select aria-label="表头识别" value={header} onChange={(e) => head(e.target.value)}>
          <option value="auto">自动识别表头</option>
          <option value="yes">首行为组名</option>
          <option value="no">首行为数据</option>
        </select>
      </div>
      {rows > 20 && (
        <div className="pl-row">
          <button disabled={!start} onClick={() => go(start / 20 - 1)}>
            上一页
          </button>
          {start + 1}–{Math.min(start + 20, rows)} / {rows}
          <button disabled={start + 20 >= rows} onClick={() => go(start / 20 + 1)}>
            下一页
          </button>
        </div>
      )}
      <div className="pl-row pl-meta">
        <span>空白按缺失处理 · 最多 12 组</span>
        <span className="pl-flex" />
        <button
          className="link"
          onClick={() => {
            replace(initial())
            go(0)
          }}
        >
          载入模拟数据
        </button>
      </div>
    </>
  )
}
export function Methods({ s, set, navigate }) {
  const names = s.matrix[0],
    n = names.length
  const allowed = [
    'descriptive',
    ...(s.design === 'independent'
      ? n === 2
        ? ['welch', 'student']
        : ['anova']
      : s.design === 'paired' && n === 2
        ? ['paired']
        : []),
  ]
  const pick = (design) => {
    const method =
      design === 'independent'
        ? n === 2
          ? 'welch'
          : 'anova'
        : design === 'paired' && n === 2
          ? 'paired'
          : 'descriptive'
    set({
      design,
      method,
      correction: s.correction === 'dunnett' ? 'bonferroni' : s.correction,
      pairs: method === 'descriptive' ? [] : n === 2 ? [[0, 1]] : s.pairs,
      shown: null,
      chart: design !== 'paired' && s.chart === 'paired' ? 'dot' : s.chart,
    })
  }
  const fixed = s.correction === 'dunnett'
  const pairs = (list) => set({ pairs: list, shown: null, correction: fixed ? 'bonferroni' : s.correction })
  return (
    <>
      <strong>实验设计</strong>
      <p className="pl-help">每个观测应来自一个实验单位。技术重复请先按实验单位汇总。</p>
      <div className="pl-layout">
        <Select label="样本关系" value={s.design} options={designs} onChange={pick} />
        <Select
          label="显著性水平 α"
          value={s.alpha}
          options={Object.fromEntries([...new Set([0.05, 0.01, 0.1, 0.001, s.alpha])].map((v) => [v, v]))}
          onChange={(v) =>
            set({ alpha: Number(v), correction: s.correction === 'dunnett' ? 'bonferroni' : s.correction })
          }
        />
      </div>
      <Select
        label="统计方法"
        value={s.method}
        options={Object.fromEntries(allowed.map((k) => [k, methods[k]]))}
        onChange={(method) =>
          set({
            method,
            correction: s.correction === 'dunnett' ? 'bonferroni' : s.correction,
            pairs: method === 'descriptive' ? [] : n === 2 ? [[0, 1]] : s.pairs,
            shown: null,
          })
        }
      />
      <p className="pl-tip">
        {s.design === 'unknown'
          ? '请先确认各组是否独立。同一行来自同一对象才可作为配对。'
          : s.design === 'paired' && n > 2
            ? '多组重复测量请另行选择重复测量模型。本页仅描述。'
            : {
                anova:
                  '用于一个分组因素。需核对观测独立、残差近似正态、方差齐性。指定比较采用共用残差方差和双侧检验。',
                welch: '用于两组独立样本，允许方差不同。请检查分布与极端值。双侧检验。',
                student: '用于两组独立、近似正态且方差齐的样本。双侧检验。',
                paired: '同一行须为同一对象，差值近似正态。配对不完整时停止双侧检验。',
                descriptive: '只展示每组分布，不计算组间 P 值。',
              }[s.method]}
      </p>
      {s.method === 'anova' && (
        <>
          <div className="pl-row">
            <strong>纳入检验的比较</strong>
            <span className="pl-flex" />
            {s.pairs.length} 对
          </div>
          <div className="pl-row pl-small">
            <button onClick={() => pairs(allPairs(n))}>两两比较</button>
            <button onClick={() => pairs([])}>仅总体</button>
            <select
              aria-label="与指定组比较"
              value=""
              onChange={(e) => {
                const j = Number(e.target.value)
                pairs(names.flatMap((_, i) => (i === j ? [] : [[j, i]])))
              }}
            >
              <option value="" disabled>
                指定对照组…
              </option>
              {names.map((a, i) => (
                <option key={i} value={i}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div className="pl-pairs">
            {allPairs(n).map((p) => (
              <label key={p.join()}>
                <input type="checkbox" checked={has(s.pairs, p)} onChange={() => pairs(toggle(s.pairs, p))} />
                {names[p[0]]} vs {names[p[1]]}
              </label>
            ))}
          </div>
          <Select
            label="多重比较校正"
            options={Object.fromEntries(
              Object.entries(corrections).filter(([k]) => k !== 'dunnett' || n === 4),
            )}
            value={s.correction}
            onChange={(correction) =>
              set(
                correction === 'dunnett'
                  ? { correction, pairs: dunnettPairs, shown: null, alpha: 0.05 }
                  : { correction },
              )
            }
          />
          {fixed ? (
            <div className="pl-tip">
              固定 α = 0.05，第一列与其余三列比较。变更比较或显著性水平将切回 Bonferroni。
              <p>
                <button onClick={() => navigate(3)}>前往 Prism 运行</button>
              </p>
            </div>
          ) : (
            n === 4 && (
              <p className="pl-help">
                想直接重算 Prism 自带示例，可选择 Dunnett 四组预设。该选项会替换为首列对照三对，固定 α =
                0.05。
              </p>
            )
          )}
          <p className="pl-help">
            所选比较共同校正。看过结果后新增比较应标记为探索性。如只需隐藏标注，请到图形页操作。
          </p>
        </>
      )}
    </>
  )
}
export function Style({ s, set }) {
  const names = s.matrix[0]
  return (
    <>
      <strong>图形设置</strong>
      <div className="pl-choice">
        {Object.entries(charts).map(([key, t]) => (
          <button
            disabled={key === 'paired' && (s.design !== 'paired' || names.length !== 2)}
            key={key}
            aria-pressed={s.chart === key}
            onClick={() => set({ chart: key })}
          >
            {t}
          </button>
        ))}
      </div>
      <label className="pl-field">
        图标题
        <input maxLength={80} value={s.title} onChange={(e) => set({ title: e.target.value }, 'title')} />
      </label>
      <div className="pl-layout">
        <label className="pl-field">
          纵轴标题
          <input
            maxLength={80}
            value={s.yTitle}
            onChange={(e) => set({ yTitle: e.target.value }, 'yTitle')}
          />
        </label>
        <label className="pl-field">
          纵轴上限
          <input
            type="number"
            placeholder="自动"
            value={s.yMax ?? ''}
            onChange={(e) => set({ yMax: e.target.value === '' ? null : Number(e.target.value) }, 'yMax')}
          />
        </label>
      </div>
      <div className="pl-layout">
        {s.chart !== 'box' && (
          <Select label="误差线" options={errors} value={s.error} onChange={(error) => set({ error })} />
        )}
        <Select
          label="比较标注"
          options={annotations}
          value={s.annotations}
          onChange={(annotations) => set({ annotations })}
        />
      </div>
      <div className="pl-row">
        <strong>分组颜色</strong>
        <span className="pl-flex" />
        <button className="link" onClick={() => set({ colors: palette.slice(0, names.length) })}>
          恢复配色
        </button>
      </div>
      <div className="pl-pairs">
        {names.map((t, i) => (
          <label key={i}>
            <input
              type="color"
              aria-label={t + ' 颜色'}
              value={s.colors[i]}
              onChange={(e) =>
                set({ colors: s.colors.map((x, j) => (i === j ? e.target.value : x)) }, 'color' + i)
              }
            />
            {t}
          </label>
        ))}
      </div>
      {s.correction !== 'dunnett' && s.pairs.length > 0 && s.annotations !== 'none' && (
        <>
          <strong>图上显示</strong>
          <div className="pl-pairs">
            {s.pairs.map((p) => (
              <label key={p.join()}>
                <input
                  type="checkbox"
                  checked={has(s.shown ?? s.pairs, p)}
                  onChange={() => set({ shown: toggle(s.shown ?? s.pairs, p) })}
                />
                {names[p[0]]} vs {names[p[1]]}
              </label>
            ))}
          </div>
          <p className="pl-help">隐藏标注不会减少检验数量或改变 P 值。</p>
        </>
      )}
    </>
  )
}
const fields = {
  method: methods,
  design: designs,
  chart: charts,
  error: errors,
  correction: corrections,
  annotations,
}
const words = {
  method: '方法',
  design: '样本',
  chart: '图型',
  error: '误差',
  correction: '校正',
  annotations: '标注',
  alpha: 'α',
  yTitle: '纵轴',
  title: '标题',
  yMax: '上限',
  colors: '颜色',
  shown: '展示',
  pairs: '检验',
}
function explain(k, x, s) {
  if (x === null) return k === 'shown' ? '全部' : '自动'
  if (k === 'pairs' || k === 'shown')
    return x.map(([i, j]) => s.matrix[0][i] + ' / ' + s.matrix[0][j]).join('、') || '无'
  if (k === 'colors')
    return x
      .map((c, i) => (c !== s.colors[i] ? s.matrix[0][i] + ' ' + c : null))
      .filter(Boolean)
      .join('、')
  return fields[k]?.[x] ?? x
}
export function Assistant({ s, set, rpc, status, notify }) {
  const [text, edit] = useState(''),
    [model, use] = useState(false),
    [pending, show] = useState(null),
    [busy, wait] = useState(false)
  const [log, remember] = useState([])
  const box = useRef(null)
  const propose = async () => {
    if (!text.trim() || busy) return
    wait(true)
    show(null)
    try {
      const groups = read(s.matrix)
      const { matrix, demo, ...settings } = s
      const ans = model
        ? await rpc({
            op: 'propose',
            text,
            names: groups.map((g) => g.name),
            counts: groups.map((g) => g.values.filter((x) => x != null).length),
            settings,
          })
        : interpret(text, { ...settings, groups })
      const patch = checkPatch(s, ans.patch)
      if (
        s.correction === 'dunnett' &&
        (!patch.correction || patch.correction === 'dunnett') &&
        ['pairs', 'design', 'alpha', 'method', 'shown'].some(
          (k) => k in patch && JSON.stringify(patch[k]) !== JSON.stringify(s[k]),
        )
      )
        throw Error('当前使用固定的 Dunnett 预设。请在统计设置中切换校正方法后再更改比较或设计。')
      const info = Object.keys(patch)
        .filter((k) => JSON.stringify(s[k]) !== JSON.stringify(patch[k]))
        .map((k) => words[k] + ' → ' + explain(k, patch[k], s))
      show({ ...ans, patch, info, base: s, question: text })
    } catch (err) {
      notify(err.message)
    } finally {
      wait(false)
    }
  }
  const p = pending?.base === s && pending.question === text ? pending : null
  return (
    <section className="pl-chat">
      <div className="pl-row">
        <strong>
          <span className="pl-spark">✦</span> 分析与改图
        </strong>
        <span className="pl-flex" />
        {status?.model ? (
          <label>
            <input
              type="checkbox"
              checked={model}
              onChange={(e) => {
                use(e.target.checked)
                show(null)
              }}
            />
            使用 DSH 模型
          </label>
        ) : (
          <small>本地规则</small>
        )}
      </div>
      {log.length > 0 && (
        <details>
          <summary>已应用的建议 · {log.length}</summary>
          {log.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </details>
      )}
      <div className="pl-input">
        <textarea
          aria-label="实验目的或改图要求"
          ref={box}
          rows="2"
          maxLength={1000}
          placeholder="说明实验目的、样本关系和比较对象，或直接说想怎样改图…"
          value={text}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) propose()
          }}
        />
        <button className="primary" disabled={!text.trim() || busy} onClick={propose}>
          {busy ? '处理中…' : model ? '发送给模型' : '生成建议'}
        </button>
      </div>
      {model && (
        <p className="pl-tip">
          将把本次文字、组名、各组 n、图题和当前设置发给 DSH
          所选模型，可能计费。不会附上原始数值。请勿输入敏感信息。
        </p>
      )}
      <div className="pl-row pl-small">
        {(s.demo
          ? [
              [
                '预设四对',
                '四组独立样本，比较 Control vs Model、Model vs Low、Model vs High、Low vs High，Bonferroni 校正，画散点图，显示 SD',
              ],
              ['只标一对', '只显示 Model 与 High 的比较，显著性用星号'],
              ['改颜色与轴', '把 High 改成橙色，纵轴标题改为相对表达量，纵轴上限设为 35'],
            ]
          : [
              ['独立样本', '各组独立样本，所有组两两比较'],
              ['柱状图', '画柱状图，误差线用 SEM'],
              ['改纵轴', '纵轴标题改为相对表达量'],
            ]
        ).map(([t, v]) => (
          <button
            key={t}
            onClick={() => {
              edit(v)
              show(null)
              box.current.focus()
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {p && (
        <div className="pl-advice" role="status">
          <b>{p.reply}</b>
          {p.info.length > 0 && <p>{p.info.join(' · ')}</p>}
          {p.warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
          {p.questions.map((w, i) => (
            <p className="pl-alert" key={i}>
              {w}
            </p>
          ))}
          {p.questions.length > 0 ? (
            <small>请在上方补充原问题后再次生成。</small>
          ) : p.info.length ? (
            <button
              className="primary"
              onClick={() => {
                set(p.patch)
                remember([...log, text].slice(-8))
                edit('')
                show(null)
              }}
            >
              应用建议
            </button>
          ) : (
            <small>与当前设置一致。</small>
          )}
        </div>
      )}
    </section>
  )
}
