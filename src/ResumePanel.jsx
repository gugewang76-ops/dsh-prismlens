import React, { useState, useSyncExternalStore } from 'react'
import { runningId, getJob, rememberJob, subscribeJobs, validId as valid } from './job-memory.js'
export { rememberJob }
const useJobId = (factor, pending = false) =>
  useSyncExternalStore(
    subscribeJobs,
    () => getJob(factor, pending),
    () => '',
  )

export function JobNotice({ factor = false, running = false }) {
  const pending = useJobId(factor, true)
  const current = useSyncExternalStore(subscribeJobs, runningId, () => '')
  if (!pending) return null
  const live = running && current === pending
  return (
    <div
      aria-label="最近提交的任务"
      style={{
        background: '#fff6dc',
        color: '#624618',
        border: '1px solid #ebd7a1',
        padding: '9px 12px',
        borderRadius: 7,
        overflowWrap: 'anywhere',
        fontSize: 13,
      }}
    >
      <b>{live ? '本轮编号' : '最近待核验编号'}</b>{' '}
      <code style={{ userSelect: 'all', overflowWrap: 'anywhere' }}>lab-{pending}</code>
      <div>
        {live
          ? '可复制保存。若页面关闭或重载，请先用原表和编号核验，避免重复运行。'
          : '仅有编号不能证明任务已完成。请先检查任务状态，完成后用同一份原表核验。已有结果时请先保留原件，再重开对话恢复。'}
      </div>
    </div>
  )
}

export default function ResumePanel({ factor = false, busy, onResume }) {
  const last = useJobId(factor)
  const pending = useJobId(factor, true)
  const [typed, setValue] = useState(null)
  const value = typed ?? (last || pending)
  const jobId = value.trim().toLowerCase().replace(/^lab-/, '')
  return (
    <details>
      <summary>恢复本机已核验工程</summary>
      <div style={{ display: 'grid', gap: 7, marginTop: 8 }}>
        <small>
          请粘贴原表，保持名称、顺序、读数及配对信息一致。可填入任务文件夹名或 32
          位编号。核验只读取本机工程和结果，不启动 Prism。
        </small>
        {pending && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" disabled={busy} onClick={() => setValue(pending)}>
              填入待核验编号
            </button>
            {last && last !== pending && (
              <button type="button" disabled={busy} onClick={() => setValue(last)}>
                填入上次成功编号
              </button>
            )}
          </div>
        )}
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
        {jobId && jobId === pending && <small>当前输入的是待核验编号。任务仍在进行时，请等待完成。</small>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 9 }}>
          <button type="button" disabled={busy || !valid(jobId)} onClick={() => onResume(jobId)}>
            核验并恢复
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              rememberJob(factor, null)
              setValue(null)
            }}
          >
            忘记编号
          </button>
        </div>
        <small>忘记编号只清除当前入口记住的编号。已保存的工程和表格保持不变。</small>
        {value && !valid(jobId) && (
          <small role="alert">请填写原任务文件夹名 lab-… 或后面的 32 位编号。</small>
        )}
      </div>
    </details>
  )
}
