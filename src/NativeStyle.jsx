import React from 'react'
import { styleFonts, styleAngles, styleSize, styleWidth } from './native-style.js'

const css = `
.pl-root .pn-style{display:grid;grid-template-columns:minmax(0,1fr);min-width:0;gap:9px;border:none;padding:0;margin:0}
.pl-root .pn-style .ps-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(165px,100%),1fr));gap:7px 12px}
.pl-root .pn-style .ps-grid label{display:grid;gap:4px;grid-template-columns:minmax(0,1fr);color:#506a69;min-width:0}
.pl-root .pn-style input,.pl-root .pn-style select{width:100%;min-width:0;color:var(--ink)}
.pl-root .pn-style .ps-item{display:grid;gap:4px;grid-template-columns:minmax(0,1fr);overflow-wrap:anywhere}
.pl-root .pn-style .ps-swatch{display:grid;gap:5px;align-items:center;grid-template-columns:29px minmax(0,1fr) auto}
.pl-root .pn-style .ps-swatch input[type=color]{width:29px;height:29px;cursor:pointer}
.pl-root .pn-style .ps-swatch input[type=text]{padding:7px;font-family:Consolas,monospace;font-size:13px}
.pl-root .pn-style small{font-size:12px;color:#526b6d}
`

export default function NativeStyle({ plan, names, onChange, disabled = false }) {
  const colors = plan.colors ?? names.map(() => null)
  function setColor(i, c) {
    const next = colors.slice()
    next[i] = c ? c.toUpperCase() : null
    onChange({ colors: next })
  }
  const select = (title, field, options) => (
    <label>
      {title}
      <select
        aria-label={title}
        value={plan[field] ?? ''}
        onChange={(e) => onChange({ [field]: e.target.value === '' ? undefined : e.target.value })}
      >
        <option value="">沿用工程设置</option>
        {options.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
  const number = (title, field, [min, max], step) => (
    <label>
      {title}
      <input
        type="number"
        aria-label={title}
        min={min}
        max={max}
        step={step}
        value={plan[field] ?? ''}
        placeholder={min + '–' + max}
        onChange={(e) => onChange({ [field]: e.target.value === '' ? undefined : Number(e.target.value) })}
      />
    </label>
  )
  return (
    <fieldset className="pn-style" disabled={disabled}>
      <style>{css}</style>
      <div className="ps-grid">
        {number('图宽（厘米）', 'widthCm', styleWidth, 0.1)}
        {number('横轴标签角度（度）', 'labelAngle', styleAngles, 1)}
        {select('字体', 'font', styleFonts)}
        {number('字号（磅）', 'fontSize', styleSize, 1)}
      </div>
      <small>
        图宽指横轴的实际长度，不含图外的文字和图例。新图按横轴标签长度自动调节图宽和倾斜角度，优先采用你填的数值。0°
        为水平，90° 为垂直。
      </small>
      <small>
        字体和字号统一用于图题、坐标轴标题及刻度文字。
        {plan.method === 'twoWay' ? '图例及比较标注可另设。' : '图例与显著性标注保留原生设置。'}
      </small>
      <b>逐列颜色</b>
      <small>
        {['groupedBarDot', 'groupedBox', 'groupedViolin'].includes(plan.chart)
          ? '按列调整填充、散点与图例符号的颜色，原生填充可能半透明。'
          : ['profileRows', 'profileCols'].includes(plan.chart)
            ? '按列调整个体轨迹与符号的颜色。'
            : plan.chart === 'bar' || plan.chart === 'groupedBar'
              ? '为每列设置柱体填充颜色，叠加散点自动选择对比色。'
              : plan.chart === 'line'
                ? '按列调整折线、符号及误差线的颜色。'
                : '为各列设置散点颜色。箱线图的箱体保留整套配色。'}
      </small>
      <div className="ps-grid">
        {names.map((name, i) => {
          const c = colors[i]
          return (
            <div className="ps-item" key={name}>
              <span>{name}</span>
              <div className="ps-swatch">
                <input
                  type="color"
                  aria-label={'选择颜色 ' + name}
                  value={/^#[a-f0-9]{6}$/i.test(c ?? '') ? c : '#9cbeb7'}
                  onChange={(e) => setColor(i, e.target.value)}
                />
                <input
                  type="text"
                  value={c ?? ''}
                  maxLength={7}
                  placeholder="跟随配色"
                  aria-label={'色值 ' + name}
                  onChange={(e) => setColor(i, e.target.value.trim())}
                />
                <button
                  type="button"
                  disabled={!c}
                  className="link"
                  aria-label={'还原颜色 ' + name}
                  onClick={() => setColor(i, null)}
                >
                  还原
                </button>
              </div>
            </div>
          )
        })}
      </div>
      <small>色值按表格列名应用。点击色块选色或输入 #RRGGBB。留空按整套配色绘制。</small>
    </fieldset>
  )
}
