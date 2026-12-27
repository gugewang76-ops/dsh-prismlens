import React, { useState } from 'react'

// Remember only an opaque receipt ID on this device. The actual table,
// participant list and project stay out of browser storage.
const key = (factor) => 'prismlens.last-job.v1.' + (factor ? 'grouped' : 'column')
const valid = (v) => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v)
export function rememberJob(factor, jobId) {
  try {
    if (valid(jobId)) localStorage.setItem(key(factor), jobId)
    else if (jobId === null) localStorage.removeItem(key(factor))
  } catch {
    /* Browser storage may be disabled in a private session. */
  }
}
function lastJob(factor) {
  try {
    const id = localStorage.getItem(key(factor))
    if (valid(id)) return id
  } catch {}
  return ''
}
export default function ResumePanel({ factor = false, busy, onResume }) {
  const [value, setValue] = useState(() => lastJob(factor))
  const jobId = value.trim().toLowerCase().replace(/^lab-/, '')
  return (
    <details>
      <summary>恢复本机已核验工程</summary>
      <div style={{ display: 'grid', gap: 7, marginTop: 8 }}>
        <small>
          先粘贴原表，保持名称、顺序、读数及配对信息不变。这里仅记住最近的任务编号，也可填入任务文件夹名。恢复会核验原工程和导出结果，无需再次运行
          Prism。
        </small>
        <label>
          任务编号
          <input
            aria-label={factor ? '双因素任务编号' : '原生分析任务编号'}
            type="text"
            spellCheck={false}
            autoComplete="off"
            disabled={busy}
            style={{ width: '100%', boxSizing: 'border-box', fontFamily: 'monospace' }}
            value={value}
            maxLength={36}
            placeholder="lab-…"
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 9 }}>
          <button type="button" disabled={busy || !valid(jobId)} onClick={() => onResume(jobId)}>
            核验并恢复
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              rememberJob(factor, null)
              setValue('')
            }}
          >
            忘记编号
          </button>
        </div>
        {value && !valid(jobId) && (
          <small role="alert">请填写原任务文件夹名 lab-… 或后面的 32 位编号。</small>
        )}
      </div>
    </details>
  )
}
