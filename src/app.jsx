import React, { useRef, useState, useEffect, useMemo } from 'react'
import { strToU8, zipSync } from 'fflate'
import { analyze } from './stats.js'
import { buildFiles } from './prism.js'
import {
  read,
  initial,
  dunnettPairs,
  validateDesign,
  restore,
  methods,
  corrections,
  charts,
  summaryCSV,
  fmt,
  ptext,
  star,
  errors,
  designs,
} from './model.js'
import { Plot, extent, plotted, save, imageDownload } from './plot.jsx'
import { Data, Methods, Style, Assistant } from './controls.jsx'
import logo from '../assets/icon.svg'
import css from './theme.css'
import NativeTest from './NativeTest.jsx'
import FactorPanel from './FactorPanel.jsx'
function Compatibility({ rpc, status }) {
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  async function verify() {
    if (!status?.windows || busy) return
    setBusy(true)
    try {
      setResult(await rpc({ op: 'nativeCheck' }))
    } catch {
      setResult({ ok: false, message: '环境检查未完成，请先确认 DSH 主机连接。' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div
      style={{
        margin: '10px 16px',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 9,
        fontSize: 12,
      }}
    >
      {status?.windows && (
        <button type="button" disabled={busy} onClick={verify}>
          {busy ? '检查中…' : '检查本机环境'}
        </button>
      )}
      <span role="status" style={{ flex: '1 1 260px' }}>
        {!status
          ? '连接 DSH 主机…'
          : !status.windows
            ? '原生运行限 Windows 桌面版 DSH。'
            : (result?.message ??
              '适配 Windows 版 Prism 10.6.0（890）英文界面与代码页 936。环境检查只读取版本和 COM 注册信息。')}
      </span>
    </div>
  )
}
const tabs = ['数据', '统计', '图形', 'Prism', '原生分析', '双因素']
function prismPlan(s) {
  const pairtext = s.pairs.map(([i, j]) => s.groups[i].name + ' vs ' + s.groups[j].name).join('、')
  return [
    designs[s.design] + ' · ' + methods[s.method] + ' · α = ' + s.alpha,
    pairtext ? '比较 ' + pairtext + '（' + corrections[s.correction] + '）' : '未指定组对',
    charts[s.chart] + (s.chart === 'box' ? ' · 四分位数及全距' : ' · ' + errors[s.error]),
  ]
}
function Prism({ spec: s, report: r, rpc, status, refresh, notify, blocked, replace }) {
  const [reuse, mode] = useState(false),
    [file, choose] = useState(null),
    [confirmed, review] = useState(null),
    [busy, wait] = useState(false),
    [result, done] = useState(null)
  const confirmedNow = !!s && confirmed === s
  const preset = s?.correction === 'dunnett' && !reuse
  const run = async (direct) => {
    if (busy || !s || blocked) return
    wait(true)
    try {
      const spec = { ...s, reuse, preset }
      const files = buildFiles(spec)
      if (direct) {
        if (!status?.windows || !confirmedNow || (reuse && !file))
          throw Error('请先确认运行环境、工程和任务。')
        const template = reuse
          ? await new Promise((resolve, reject) => {
              const fr = new FileReader()
              fr.onload = () => resolve(fr.result.split(',')[1])
              fr.onerror = () => reject(Error('工程读取失败。'))
              fr.readAsDataURL(file)
            })
          : null
        const receipt = await rpc({
          op: 'run',
          confirmed: true,
          reviewed: reuse || preset,
          spec,
          template,
        })
        done({ ...receipt, source: s })
        review(null)
      } else {
        const note = [
          'PrismLens 0.7.1 · GraphPad Prism 官方脚本包',
          ...prismPlan(s),
          '',
          '请将整个 ZIP 解压到一个新文件夹。保存其他工作，确保 Prism 无阻塞弹窗。',
          preset
            ? '从 Prism 10.6 安装目录 Portfolio / Graphs to explore 复制 Box and whiskers with asterisks.pzt，副本命名为 example.pzt。请勿使用其他模板。'
            : reuse
              ? '请将可信、已匹配 D1、R1、G1 的工程副本命名为 template.prism 放入此目录。脚本会清空副本 D1 的数据。离线包无法预检工程，请自行核对。'
              : '可直接打开 input.pzfx，或从 Prism 菜单 File → Run Script 运行 run.pzc，生成原生数据工程。',
          '在解压目录中从 Prism 的 File → Run Script 运行 run.pzc。每次使用全新目录，不要覆盖已有文件。运行结束请检查 run.log、readback.csv 和 project.prism。',
          preset
            ? '查看 results.csv 和 comparisons.csv。示例使用断轴 50–80，只标注首对比较。务必核对轴范围和比较标签。'
            : reuse
              ? '复用模式按工程原有方法及关联重算。需核对 results.csv 对应 R1 的当前页，图见 graph.png。设置图题、非空纵轴标题和指定上限，不同步图型、组色或比较。'
              : '首次在 Prism 内选择 Analyze 和图形，按 plan.json 核对设置。该脚本只建数据表。',
          'preview.csv 为插件独立计算，不是 Prism 输出。settings.json 用于在插件内恢复本次记录。',
        ].join('\r\n')
        const { groups, ...settings } = s
        files['README.txt'] = note
        files['preview.csv'] = summaryCSV(s, r)
        files['settings.json'] = JSON.stringify({
          format: 'prismlens/1',
          data: settings,
        })
        save(
          'PrismLens-' + (reuse ? 'reuse' : preset ? 'dunnett' : 'data') + '.zip',
          zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))),
          'application/zip',
        )
      }
    } catch (e) {
      notify(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="pl-row">
        <strong>GraphPad Prism · 脚本与工程复用</strong>
        <span className="pl-flex" />
        {rpc && <button onClick={refresh}>检测主机</button>}
      </div>
      <p className="pl-tip">
        {!rpc
          ? '独立离线版可下载脚本包。使用本机直连需在 Windows DSH 中加载插件。'
          : !status
            ? '尚未连接 DSH 后台。'
            : status.windows
              ? 'Windows 主机已连接。这里可使用脚本包或已有工程。如需直接用表格新建分析和绘图，请切换到「原生分析」。'
              : '已连接非 Windows 主机。请下载脚本包，在装有 Prism 的电脑上运行。'}
      </p>
      <div className="pl-choice">
        {[s?.correction === 'dunnett' ? '本机示例重算' : '新建数据工程', '复用已有工程'].map((t, i) => (
          <button
            key={t}
            aria-pressed={reuse === !!i}
            disabled={busy}
            onClick={() => {
              mode(!!i)
              review(null)
              done(null)
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {!reuse && (
        <button
          className="link"
          disabled={busy}
          onClick={() => {
            const d = initial()
            const matrix = d.matrix.map((row, i) => (i ? row.map((x) => String(Number(x) + 50)) : row))
            replace({
              ...d,
              matrix,
              title: '四组独立样本演示',
              chart: 'box',
              yTitle: '响应值',
              correction: 'dunnett',
              pairs: dunnettPairs,
            })
            done(null)
            review(null)
          }}
        >
          载入原生演示 · 四组 Dunnett
        </button>
      )}
      {s && (
        <div className="pl-plan">
          {prismPlan(s).map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </div>
      )}
      {preset ? (
        <>
          <p className="pl-tip">
            使用已安装的 Prism 自带示例副本。无需自行建图。重算普通单因素 ANOVA 与首列为对照的三对
            Dunnett，导出两张结果表、PNG 和原生工程。
          </p>
          <p className="pl-alert">
            示例图只更新纵轴标题。演示数据在原模拟值上统一加
            50，不会平移你的数据。原生箱线图使用断轴（50–80），仅标第一对。数据超出该区间时请在 Prism
            中调整坐标轴。插件预览的图型、配色和标注不会写入原图。
          </p>
        </>
      ) : !reuse ? (
        <ol>
          <li>创建 Column 表，另存 .prism，关闭并重新打开，回读核对数据。</li>
          <li>在 Prism 首次创建分析和图形，按上方方案核对方法、比较方向与校正。</li>
          <li>保存有数据、分析和图形的工程，之后可用副本重算。</li>
        </ol>
      ) : (
        <>
          <p className="pl-alert">
            实验性。只用可信副本。脚本清空副本第一张表后导入新数据，沿用原有分析、比较和图型。请独立核实第一个结果和第一张图均关联此表。
          </p>
          <p>
            第一张表应为 Column，组名及顺序完全相同。可更新图题、纵轴标题和上限。逐组配色、误差线和标注仍需在
            Prism 内调整。只导出首个结果当前页和第一张图。
          </p>
          {status?.windows && (
            <label className="pl-field">
              选择工程副本（.prism，最多 8 MiB）
              <input
                type="file"
                accept=".prism"
                disabled={busy}
                onChange={(e) => {
                  review(null)
                  const f = e.target.files[0]
                  if (f && (!/\.prism$/i.test(f.name) || f.size > 8388608)) {
                    e.target.value = ''
                    notify('请使用 8 MiB 以内的 .prism 工程。')
                    choose(null)
                  } else choose(f)
                }}
              />
            </label>
          )}
        </>
      )}
      {status?.windows && (
        <>
          <label className="pl-agree">
            <input
              type="checkbox"
              checked={confirmedNow}
              disabled={busy}
              onChange={(e) => review(e.target.checked ? s : null)}
            />
            已核对 DSH 主机为本机、保存其他工作
            {preset
              ? '，允许使用本机示例及当前数据执行此三对比较'
              : reuse
                ? '并核对副本中原有分析和图形，允许将表格和工程副本交给该主机'
                : '，允许将当前表格交给该主机'}
            。输出保存在用户目录的 PrismLens 子目录。
          </label>
          <button
            className="primary"
            disabled={busy || !confirmedNow || (reuse && !file) || blocked}
            onClick={() => run(true)}
          >
            {busy ? '正在运行…' : '在 Windows 主机运行 Prism'}
          </button>
        </>
      )}
      <div className="pl-row">
        <button
          className={status?.windows ? '' : 'primary'}
          disabled={busy || blocked}
          onClick={() => run(false)}
        >
          下载脚本包
        </button>
        <button
          disabled={blocked}
          onClick={() => {
            try {
              save('input.pzfx', buildFiles(s)['input.pzfx'], 'application/xml')
            } catch (e) {
              notify(e.message)
            }
          }}
        >
          仅数据 PZFX
        </button>
      </div>
      {reuse && <small>下载包不包含你的原工程。请按 README 放置副本。</small>}
      {result && (
        <div className="pl-tip">
          {result.source !== s && <b>上次任务 · 当前设置已更改</b>}
          <p>
            {result.version} · 回读 {result.observations} 项
          </p>
          {result.message}
          <p>{result.folder}</p>
          {result.warn && (
            <p className="pl-alert">检测到断轴范围外的观测，暂不显示原生图。请先调整原图纵轴。</p>
          )}
          {result.png && (
            <img style={{ width: '100%' }} alt="Prism 原生图" src={'data:image/png;base64,' + result.png} />
          )}
          {[
            ['首个结果页', result.results],
            ['Dunnett 比较', result.comparisons],
          ].map(([text, csv]) =>
            csv ? (
              <details key={text}>
                <summary>{text} · Prism 导出节选</summary>
                <pre style={{ maxHeight: 260, overflow: 'auto', fontSize: 11 }}>{csv}</pre>
              </details>
            ) : null,
          )}
        </div>
      )}
    </>
  )
}
function calculate(s, groups) {
  try {
    const spec = { ...s, groups }
    validateDesign(spec)
    const report = analyze(spec.correction === 'dunnett' ? { ...spec, pairs: [], correction: 'none' } : spec)
    const { min, max } = extent(spec, report)
    const bad = s.yMax != null && (s.yMax <= min || s.yMax < max || (s.chart === 'bar' && s.yMax < 0))
    return {
      spec,
      report,
      plotError: bad
        ? '纵轴上限会裁切观测值、误差线或基线。请提高上限或改为自动。'
        : plotted(spec, report).length > 10
          ? '图上最多标 10 对。请在图形页减少显示数量，全部结果仍保留。'
          : '',
    }
  } catch (e) {
    return { problem: e.message }
  }
}
function Results({ s, r }) {
  const o = r.overall
  const [details, select] = useState(false)
  const summary = details || !r.comparisons.length
  return (
    <section className="pl-card pl-results">
      <div className="pl-row">
        <strong>统计结果</strong>
        <span className="pl-tag">插件计算</span>
        <span className="pl-flex" />
        <button onClick={() => save('PrismLens-summary.csv', summaryCSV(s, r), 'text/csv;charset=utf-8')}>
          导出 CSV
        </button>
      </div>
      <div className="pl-row pl-test">
        <b>{methods[s.method]}</b>
        {o && (
          <>
            <span>
              {o.stat}({fmt(o.df1)}
              {o.df2 ? ', ' + o.df2 : ''}) = {fmt(o.value, 5)}
            </span>
            <span>{ptext(o.p)}</span>
          </>
        )}
      </div>
      <div className="pl-row pl-small">
        {r.comparisons.length > 0 && (
          <button aria-pressed={!summary} onClick={() => select(false)}>
            组间比较 · {r.comparisons.length}
          </button>
        )}
        <button aria-pressed={summary} onClick={() => select(true)}>
          描述统计
        </button>
        <span className="pl-flex" />
        {!summary && (
          <small>
            {corrections[s.correction]} · α = {s.alpha}
          </small>
        )}
      </div>
      <div className="pl-scroll">
        <table className="pl-nums">
          <thead>
            <tr>
              {(summary
                ? ['组名', 'n', '均值', 'SD', 'SEM', '中位数', 'Q1', 'Q3']
                : ['比较组', '均值差', '原始 P', s.correction === 'none' ? '未校正 P' : '校正后 P', '判定']
              ).map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {summary
              ? r.summary.map((v, i) => (
                  <tr key={i}>
                    <td>{s.groups[i].name}</td>
                    {[v.n, v.mean, v.sd, v.sem, v.median, v.q1, v.q3].map((x, k) => (
                      <td key={k}>{fmt(x, 5)}</td>
                    ))}
                  </tr>
                ))
              : r.comparisons.map((c, i) => (
                  <tr key={i}>
                    <td>
                      {s.groups[c.a].name} − {s.groups[c.b].name}
                    </td>
                    <td>{fmt(c.diff, 5)}</td>
                    <td>{fmt(c.p, 5)}</td>
                    <td>{fmt(c.adjusted, 5)}</td>
                    <td className={c.significant ? 'pl-positive' : ''}>
                      {c.significant ? '显著' : '不显著'}
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {s.correction === 'dunnett' && (
        <p className="pl-tip">
          此处仅预览总体检验。三对 Dunnett 的校正 P 值请在 Prism 页运行本机示例后查看。
        </p>
      )}
      {r.warnings.map((w, i) => (
        <p key={i} className="pl-alert">
          {w}
        </p>
      ))}
    </section>
  )
}
export function App({ session, rpc }) {
  const [s, update] = useState(() => session.current ?? initial())
  const [tab, go] = useState(session.tab ?? 0)
  const [status, connected] = useState(null)
  const [msg, notify] = useState('')
  const ref = useRef(),
    file = useRef(),
    undo = useRef([]),
    redo = useRef([]),
    last = useRef({})
  const [epoch, reset] = useState(0)
  const refresh = () => {
    if (rpc)
      rpc({ op: 'status' })
        .then(connected)
        .catch((e) => {
          connected(null)
          notify(e.message)
        })
  }
  useEffect(() => {
    refresh()
  }, [])
  const navigate = (i) => {
    go(i)
    session.tab = i
    if (i >= 4) refresh()
  }
  const assign = (next) => {
    update(next)
    session.current = next
    notify('')
  }
  const set = (patch, tag) => {
    const now = Date.now()
    if (!tag || tag !== last.current.tag || now - last.current.time > 1800) {
      undo.current.push(s)
      if (undo.current.length > 32) undo.current.shift()
    }
    last.current = { tag, time: now }
    redo.current = []
    assign({ ...s, ...patch })
  }
  const replace = (next) => {
    set(next)
    reset((v) => v + 1)
  }
  function travel(from, to) {
    if (from.current.length) {
      to.current.push(s)
      last.current = {}
      assign(from.current.pop())
      reset((v) => v + 1)
    }
  }
  // Native analysis consumes the latest table even if the separate preview's design is invalid.
  const { nativeGroups, tableError } = useMemo(() => {
    try {
      return { nativeGroups: read(s.matrix) }
    } catch (e) {
      return { nativeGroups: null, tableError: e.message }
    }
  }, [s.matrix])
  const {
    report: r,
    spec,
    problem,
    plotError,
  } = useMemo(
    () => (nativeGroups ? calculate(s, nativeGroups) : { problem: tableError }),
    [s, nativeGroups, tableError],
  )
  const oops = plotError || problem
  const count = r?.summary.reduce((a, g) => a + g.n, 0)
  const args = { s, set, replace, notify, navigate }
  const download = (fmt) => imageDownload(ref.current, fmt).catch((e) => notify(e.message))
  return (
    <div className="pl-root">
      <style>{css}</style>
      <div className="pl-frame">
        <header>
          <img src={logo} alt="" width="36" height="36" />
          <div>
            <h1>统计绘图助手</h1>
            <small>PrismLens · 0.7.1</small>
          </div>
          <span className="pl-flex" />
          {tab === 5 ? (
            <button onClick={refresh}>重新检测 DSH 连接</button>
          ) : (
            <div className="pl-row">
              <button
                aria-label="撤销"
                title="撤销"
                disabled={!undo.current.length}
                onClick={() => travel(undo, redo)}
              >
                ↶
              </button>
              <button
                aria-label="重做"
                title="重做"
                disabled={!redo.current.length}
                onClick={() => travel(redo, undo)}
              >
                ↷
              </button>
              <button onClick={() => file.current.click()}>打开方案</button>
              <input
                type="file"
                hidden
                accept=".json"
                ref={file}
                onChange={async (e) => {
                  const f = e.target.files[0]
                  e.target.value = ''
                  if (f)
                    try {
                      if (f.size > 1500000) throw Error('方案文件过大。')
                      const d = restore(await f.text())
                      replace(d)
                      navigate(0)
                    } catch (err) {
                      notify('无法加载方案。' + err.message)
                    }
                }}
              />
              <button
                onClick={() => {
                  try {
                    read(s.matrix)
                    save(
                      'PrismLens.json',
                      JSON.stringify({ format: 'prismlens/1', data: s }, null, 2),
                      'application/json',
                    )
                  } catch (e) {
                    notify(e.message)
                  }
                }}
                title="保存表格及常规预览设置。原生分析工程保存在本机任务目录中。"
              >
                保存方案
              </button>
              <button className="primary" onClick={() => navigate(status?.windows ? 4 : 3)}>
                连接 Prism <span aria-hidden="true">↗</span>
              </button>
            </div>
          )}
        </header>
        <div className="pl-body">
          {msg && (
            <div role="status" className="pl-notice">
              {msg}
              <span className="pl-flex" />
              <button className="link" onClick={() => notify('')}>
                关闭
              </button>
            </div>
          )}
          <div className={tab >= 4 ? 'pl-columns pln-lab' : 'pl-columns'}>
            <div className="pl-stack">
              <section className="pl-card pl-editor">
                <nav>
                  {(rpc ? tabs : tabs.slice(0, 4)).map((t, i) => (
                    <button key={i} aria-pressed={i === tab} onClick={() => navigate(i)}>
                      {t}
                    </button>
                  ))}
                </nav>
                {rpc && tab >= 4 && <Compatibility status={status} rpc={rpc} />}
                <div className="pl-pad" hidden={tab > 2} key={epoch}>
                  {tab === 0 ? (
                    <Data {...args} />
                  ) : tab === 1 ? (
                    <Methods {...args} />
                  ) : tab === 2 ? (
                    <Style {...args} />
                  ) : null}
                </div>
                {rpc && (
                  <div hidden={tab !== 4} className="pl-pad">
                    {tableError && <p className="pl-alert">{tableError}</p>}
                    <NativeTest
                      rpc={status?.windows ? rpc : undefined}
                      groups={nativeGroups}
                      model={!!status?.model}
                    />
                  </div>
                )}
                {rpc && (
                  <div hidden={tab !== 5} className="pl-pad">
                    <FactorPanel rpc={status?.windows ? rpc : undefined} model={!!status?.model} />
                  </div>
                )}
                <div hidden={tab !== 3} className="pl-pad">
                  <Prism
                    replace={replace}
                    spec={spec}
                    report={r}
                    rpc={rpc}
                    status={status}
                    refresh={refresh}
                    notify={notify}
                    blocked={!!problem || (!!plotError && s.yMax !== null && plotError.startsWith('纵轴'))}
                  />
                </div>
              </section>
              {tab < 4 && <Assistant s={s} set={set} rpc={rpc} status={status} notify={notify} key={epoch} />}
            </div>
            <div className="pl-stack pl-output">
              <section className="pl-card pl-paper">
                <div className="pl-row">
                  <strong>图形预览</strong>
                  {s.demo && <span className="pl-tag demo">模拟数据</span>}
                  <span className="pl-flex" />
                  <button disabled={!!oops} onClick={() => download('svg')}>
                    SVG
                  </button>
                  <button disabled={!!oops} onClick={() => download('png')}>
                    PNG
                  </button>
                </div>
                {oops ? (
                  <div className="pl-empty">
                    <b>请检查当前设置</b>
                    <p>{oops}</p>
                    <div className="pl-row">
                      <button onClick={() => navigate(problem ? 0 : 2)}>
                        {problem ? '检查数据' : '调整图形'}
                      </button>
                      <button onClick={() => navigate(1)}>检查统计</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <Plot spec={spec} report={r} svgRef={ref} />
                    <div className="pl-caption">
                      {charts[s.chart]} ·{' '}
                      {s.chart === 'box'
                        ? '中位数、四分位数与全距'
                        : s.error === 'none'
                          ? '均值'
                          : '均值 ± ' + s.error.toUpperCase()}{' '}
                      · {count} 个观测
                      {plotted(spec, r).length > 0
                        ? ' · ' + (s.correction === 'none' ? '原始 P' : '校正后 P')
                        : ''}
                    </div>
                    {s.annotations === 'stars' && plotted(spec, r).length > 0 && (
                      <small>固定阈值 * ≤ 0.05　** ≤ 0.01　*** ≤ 0.001　**** ≤ 0.0001，ns &gt; 0.05</small>
                    )}
                  </>
                )}
              </section>
              {r && <Results s={spec} r={r} />}
            </div>
          </div>
          <footer>
            {tab === 5
              ? '双因素长表与「数据」页相互独立。各版原生工程保存于本机任务目录。'
              : tab === 4
                ? '每版原生工程保存在本机任务目录。顶部「保存方案」仅保存数据和常规预览设置。'
                : '当前图表由插件计算与绘制。方案包含原始数据，请妥善保管。'}
            {rpc
              ? status?.windows
                ? ' · Windows DSH'
                : status
                  ? ' · DSH 已连接'
                  : ' · 正在检测 DSH'
              : ' · 离线运行'}
          </footer>
        </div>
      </div>
    </div>
  )
}
