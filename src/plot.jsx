import React from 'react'
import { fmt, ptext, star, has } from './model.js'
export function plotted(s, r) {
  return s.annotations === 'none' ? [] : r.comparisons.filter((c) => !s.shown || has(s.shown, [c.a, c.b]))
}
export function extent(s, r) {
  const err = (v) => (s.chart === 'box' ? 0 : (v[s.error] ?? 0))
  const min = Math.min(0, ...r.summary.map((v) => Math.min(v.min, v.mean - err(v))))
  const max = Math.max(...r.summary.map((v) => Math.max(v.max, v.mean + err(v))))
  return { min, max, err }
}
export function Plot({ spec: s, report: r, svgRef }) {
  const n = s.groups.length,
    W = Math.max(600, n * 100 + 128)
  const { min, max, err } = extent(s, r)
  const top = Math.max(max, 0),
    span = top - min || 1
  const raw = span / 5,
    unit = 10 ** Math.floor(Math.log10(raw))
  const step = unit * ([1, 2, 2.5, 5, 10].find((d) => d >= raw / unit) ?? 10)
  const lo = Math.floor(min / step) * step,
    hi = s.yMax ?? Math.ceil((top + 0.04 * span) / step) * step
  const ticks =
    s.yMax != null
      ? Array.from({ length: 6 }, (_, i) => lo + ((hi - lo) * i) / 5)
      : Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step)
  const left = Math.max(68, 38 + Math.max(...ticks.map((t) => fmt(t).length)) * 7),
    space = (W - left - 28) / n
  const x = (i) => left + space * (i + 0.5),
    bw = Math.min(50, space * 0.54)
  const marks = plotted(s, r)
  const levels = []
  const connectors = [...marks]
    .sort((a, b) => Math.abs(a.a - a.b) - Math.abs(b.a - b.b))
    .map((c) => {
      const l = Math.min(c.a, c.b),
        h = Math.max(c.a, c.b)
      let level = levels.findIndex((line) => line.every((t) => l > t[1] || h < t[0]))
      if (level < 0) {
        levels.push([])
        level = levels.length - 1
      }
      levels[level].push([l, h])
      return { l, h, level, text: s.annotations === 'stars' ? star(c.adjusted) : ptext(c.adjusted) }
    })
  const y0 = 48 + levels.length * 27,
    B = y0 + 222,
    H = B + 69
  const y = (v) => B - (222 * (v - lo)) / (hi - lo)
  const main = '#243541',
    grid = '#e6edee'
  const font = 'Arial, Microsoft YaHei, sans-serif'
  const line = (x1, y1, x2, y2, color = main, width = 1.45) => (
    <line {...{ x1, y1, x2, y2 }} stroke={color} strokeWidth={width} />
  )
  const text = (cx, cy, label, size = 13, weight = 400, color = main, maxWidth = 0) => {
    const width = Array.from(label).reduce((a, c) => a + (/[^\x00-\x7f]/.test(c) ? 1 : 0.57), 0) * size
    return (
      <text
        x={cx}
        y={cy}
        fontSize={size}
        fontWeight={weight}
        fill={color}
        {...(maxWidth && width > maxWidth ? { textLength: maxWidth, lengthAdjust: 'spacingAndGlyphs' } : {})}
      >
        {label}
      </text>
    )
  }
  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={s.title || '分组统计图'}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={'0 0 ' + W + ' ' + H}
      width={W}
      height={H}
      fontFamily={font}
      textAnchor="middle"
      style={{ background: 'white', maxWidth: '100%', height: 'auto', display: 'block', margin: 'auto' }}
    >
      <rect width={W} height={H} fill="white" />
      {text(W / 2, 23, s.title, 17, 600, main, W - 74)}
      {ticks.map((v, i) => (
        <g key={i}>
          {line(left - 5, y(v), W - 28, y(v), grid, 1)}
          {line(left - 5, y(v), left, y(v))}
          <text x={left - 10} y={y(v) + 4} fill={main} textAnchor="end" fontSize="12">
            {fmt(Math.abs(v) < 1e-10 * span ? 0 : v)}
          </text>
        </g>
      ))}
      <g transform={'translate(18 ' + (B - 111) + ') rotate(-90)'}>
        {text(0, 0, s.yTitle, 14, 500, main, 219)}
      </g>
      {line(left, y0, left, B)}
      {line(left, B, W - 27, B)}
      {lo < 0 && hi > 0 && line(left, y(0), W - 28, y(0), '#9bacb0', 1)}
      {connectors.map(({ l, h, level, text: t }, i) => {
        const a = y0 - 9 - level * 27
        return (
          <g key={i}>
            <path
              d={'M' + x(l) + ' ' + (a + 5) + 'v-5H' + x(h) + 'v5'}
              stroke={main}
              strokeWidth="1.2"
              fill="none"
            />
            {text(
              (x(l) + x(h)) / 2,
              a - 5,
              t,
              s.annotations === 'stars' ? 15 : 12,
              500,
              main,
              x(h) - x(l) + 12,
            )}
          </g>
        )
      })}
      {s.chart === 'paired' &&
        s.groups[0].values.map((v, i) => (
          <g opacity=".55" key={i}>
            {line(x(0), y(v), x(1), y(s.groups[1].values[i]), '#748d94', 1.25)}
          </g>
        ))}
      {r.summary.map((v, i) => {
        const cx = x(i),
          c = s.colors[i],
          w = bw / 2,
          u = y(v.mean + err(v)),
          d = y(v.mean - err(v)),
          m = y(v.mean),
          box = s.chart === 'box'
        const count = v.n
        return (
          <g key={i}>
            {s.chart === 'bar' && (
              <rect
                x={cx - w}
                y={Math.min(m, y(0))}
                width={bw}
                height={Math.abs(m - y(0))}
                fill={c}
                fillOpacity=".25"
                stroke={c}
                strokeWidth="1.5"
              />
            )}
            {box ? (
              <>
                {line(cx, y(v.max), cx, y(v.min), c)}
                {[v.max, v.min].map((t, k) => (
                  <g key={k}>{line(cx - w * 0.42, y(t), cx + w * 0.42, y(t), c)}</g>
                ))}
                <rect
                  x={cx - w}
                  y={y(v.q3)}
                  width={bw}
                  height={y(v.q1) - y(v.q3)}
                  fill="white"
                  stroke={c}
                  strokeWidth="1.6"
                />
                <rect x={cx - w} y={y(v.q3)} width={bw} height={y(v.q1) - y(v.q3)} fill={c} opacity=".16" />
                {line(cx - w, y(v.median), cx + w, y(v.median), c, 2.3)}
              </>
            ) : (
              <>
                {err(v) > 0 && (
                  <>
                    {line(cx, u, cx, d, main, 1.5)}
                    {[u, d].map((a, j) => (
                      <g key={j}>{line(cx - 8, a, cx + 8, a)}</g>
                    ))}
                  </>
                )}
                {line(cx - w * 0.73, m, cx + w * 0.73, m, main, 2.2)}
              </>
            )}
            {s.groups[i].values.map((value, j) =>
              value == null ? null : (
                <circle
                  key={j}
                  cx={cx + (s.chart === 'paired' ? 0 : (((j * 0.61803398875 + 0.23) % 1) - 0.5) * bw * 0.89)}
                  cy={y(value)}
                  r={count > 150 ? 2.4 : count > 40 ? 3.4 : 5.25}
                  fill={c}
                  stroke="white"
                  strokeWidth={count > 150 ? 0.3 : 1.1}
                  opacity={count > 150 ? 0.48 : 0.96}
                >
                  <title>{s.groups[i].name + ' · ' + (j + 1) + '  /  ' + value}</title>
                </circle>
              ),
            )}
            {text(cx, B + 23, s.groups[i].name, 14, 600, main, space - 5)}
            {text(cx, B + 43, 'n = ' + count, 12, 400, '#677d84')}
          </g>
        )
      })}
    </svg>
  )
}
export function save(name, body, type = 'application/octet-stream') {
  const a = document.createElement('a')
  const url = URL.createObjectURL(body instanceof Blob ? body : new Blob([body], { type }))
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export async function imageDownload(svg, format) {
  if (!svg) throw Error('请先生成有效图形。')
  const clone = svg.cloneNode(true)
  clone.removeAttribute('style')
  const blob = new Blob([new XMLSerializer().serializeToString(clone)], {
    type: 'image/svg+xml;charset=utf-8',
  })
  if (format === 'svg') return save('PrismLens-preview.svg', blob)
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const el = document.createElement('canvas')
    el.width = img.naturalWidth * 3
    el.height = img.naturalHeight * 3
    el.getContext('2d').drawImage(img, 0, 0, el.width, el.height)
    const png = await new Promise((resolve) => el.toBlob(resolve, 'image/png'))
    if (!png) throw Error('PNG 导出失败，请改用矢量图。')
    save('PrismLens-preview.png', png)
  } finally {
    URL.revokeObjectURL(url)
  }
}
