import { requestWithId } from './job-memory.js'
import React from 'react'
import { App } from './app.jsx'
import { definition, key } from './wire.js'
const id = 'prismlens'
export const inject = ['slots', 'locale', 'layout', 'remote']
function Icon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      stroke="currentColor"
      strokeWidth="2"
      fill="none"
      strokeLinecap="round"
    >
      <path d="M3 17V12M10 17V7M17 17V10M3 7v.3M10 2v.3M17 5v.3" />
    </svg>
  )
}
export function apply(ctx) {
  const session = {}
  let invoke,
    detach,
    unmount,
    closed = false
  const mount = ctx.remote
    .$mount(definition)
    .then((cleanup) => {
      if (closed) return cleanup?.()
      unmount = cleanup
      detach = ctx.inject(['remote.' + key], (child) => {
        const fn = (payload, signal) => child.remote[key].run(payload, signal)
        invoke = fn
        return () => {
          if (invoke === fn) invoke = undefined
        }
      })
    })
    .catch(() => {})
  ctx.effect(
    () => async () => {
      closed = true
      await mount
      await detach?.dispose?.()
      await unmount?.()
    },
    'prismlens remote',
  )
  const rpc = (request) => requestWithId(send, request)
  async function send(request) {
    await mount
    for (let i = 0; i < 30 && !invoke; i++) await new Promise((r) => setTimeout(r, 100))
    if (!invoke) throw Error('暂时无法连接 DSH 后台，可继续离线预览。')
    // Allow the host time to re-open and verify even a large grouped figure.
    const signal = AbortSignal.timeout(
      request.op === 'nativeTest' ? (request.plan?.design === 'mixedBoth' ? 1250000 : 650000) : 85000,
    )
    const result = await invoke(JSON.stringify(request), signal)
    if (!result?.ok) {
      if (request.op === 'factorPropose' || request.op === 'nativePropose' || request.op === 'propose')
        throw Error('DSH 模型通信中断。请重试或使用本地建议。')
      throw Error('DSH 通信中断。若已启动 Prism，请先检查任务目录。')
    }
    const answer = JSON.parse(result.value)
    if (answer.error) throw Error(answer.error)
    return answer.value
  }
  ctx.effect(
    () =>
      ctx.locale.register(id, {
        zh: { panel: '统计绘图助手' },
        en: { panel: 'PrismLens' },
      }),
    'prismlens locale',
  )
  const t = ctx.locale.bind(id)
  ctx.slots.inject('main', () =>
    ctx.slots.register({ name: 'main', key: id, locale: id }, () => <App session={session} rpc={rpc} />),
  )
  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      {
        name: 'sidebar.panellist',
        id,
        order: 18,
        locale: id,
        label: () => t('panel'),
      },
      Icon,
    ),
  )
}
