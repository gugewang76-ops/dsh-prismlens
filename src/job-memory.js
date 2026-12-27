// Only opaque job IDs are saved. A reservation is never proof of success.
export const validId = (v) => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v)
const key = (factor, pending) =>
  'prismlens.' + (pending ? 'pending-job' : 'last-job') + '.v1.' + (factor ? 'grouped' : 'column')
const cache = new Map()
const watchers = new Set()
let sending = false
let currentId = ''
export const runningId = () => currentId

export function getJob(factor, pending = false) {
  const name = key(factor, pending)
  if (cache.has(name)) return cache.get(name)
  try {
    const id = globalThis.localStorage.getItem(name)
    if (validId(id)) return id
  } catch {}
  return ''
}
function update(factor, pending, id) {
  const name = key(factor, pending)
  cache.set(name, id)
  try {
    if (id) globalThis.localStorage.setItem(name, id)
    else globalThis.localStorage.removeItem(name)
  } catch {
    // A private browser may allow memory only. Always show the ID for copying.
  }
}
function emit() {
  for (const notify of watchers) notify()
}
export function subscribeJobs(notify) {
  watchers.add(notify)
  const changed = (event) => {
    if (event.key && !event.key.startsWith('prismlens.')) return
    if (event.key) cache.delete(event.key)
    else cache.clear()
    notify()
  }
  globalThis.addEventListener?.('storage', changed)
  return () => {
    watchers.delete(notify)
    globalThis.removeEventListener?.('storage', changed)
  }
}
export function rememberJob(factor, jobId) {
  if (jobId === null) {
    update(factor, true, '')
    update(factor, false, '')
  } else if (validId(jobId)) {
    update(factor, false, jobId)
    if (jobId === getJob(factor, true)) update(factor, true, '')
  } else return
  emit()
}

// Called by the DSH client only after user confirmation. Reserve before
// submitting data so even a disconnected view has the correct recovery ID.
export async function requestWithId(send, request) {
  if (request?.op !== 'nativeTest' || request.confirmed !== true) return send(request)
  if (sending) throw Error('已有原生任务正在提交或运行。请等待并核验，避免重复分析。')
  sending = true
  try {
    const factor = Object.hasOwn(request, 'factor')
    const result = await send({ op: 'nativeReserve', confirmed: true, kind: factor ? 'grouped' : 'column' })
    const id = result?.jobId
    if (!validId(id)) throw Error('未取得有效的本机任务编号，本次未启动 Prism。请检查 DSH 插件版本。')
    currentId = id
    update(factor, true, id)
    emit()
    const receipt = await send({ ...request, reservation: id })
    if (receipt?.jobId !== id) throw Error('回传编号与当前任务不符。请使用原表和任务编号核验，暂勿重复运行。')
    return receipt
  } finally {
    currentId = ''
    sending = false
    emit()
  }
}
