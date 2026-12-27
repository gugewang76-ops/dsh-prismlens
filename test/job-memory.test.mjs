import test from 'node:test'
import assert from 'node:assert/strict'
import { getJob, rememberJob, requestWithId, runningId, subscribeJobs } from '../src/job-memory.js'
const make = (factor = false) => ({
  op: 'nativeTest',
  confirmed: true,
  ...(factor
    ? { factor: { subject: 'never-store-me' } }
    : { groups: [{ name: 'never-store-me', values: [1, 2] }] }),
})
const a = 'a'.repeat(32),
  b = 'b'.repeat(32),
  c = 'c'.repeat(32)
function browser(t, disabled = false) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const store = new Map()
  const enabled = {
    getItem: (k) => store.get(k),
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  }
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      if (disabled) throw Error('Private mode')
      return enabled
    },
  })
  rememberJob(true, null)
  rememberJob(false, null)
  t.after(() => {
    rememberJob(true, null)
    rememberJob(false, null)
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  })
  return store
}
test('reserve once without sending data and remember only opaque IDs until the signed result is checked', async (t) => {
  const store = browser(t)
  rememberJob(false, b)
  const live = []
  const done = subscribeJobs(() => live.push([getJob(true, true), runningId()]))
  t.after(done)
  const received = await requestWithId(async (request) => {
    if (request.op === 'nativeReserve') {
      assert.deepEqual(request, { op: 'nativeReserve', kind: 'grouped', confirmed: true })
      return { jobId: a }
    }
    assert.equal(request.reservation, a)
    assert.equal(getJob(true, true), a)
    assert.equal(runningId(), a)
    assert.equal(getJob(true), '')
    return { jobId: a }
  }, make(true))
  assert.deepEqual(live, [
    [a, a],
    [a, ''],
  ])
  assert.equal(getJob(true), '')
  rememberJob(true, received.jobId)
  assert.equal(getJob(true, true), '')
  assert.equal(getJob(true), a)
  assert.equal(getJob(false), b)
  assert.deepEqual([...store.values()].sort(), [a, b])
  rememberJob(true, null)
  assert.deepEqual([...store.values()], [b])
})
test('interrupted page retains the pending ID and a different last success across reloads', async (t) => {
  const storage = browser(t)
  rememberJob(false, a)
  await assert.rejects(
    requestWithId(async (req) => {
      if (req.op === 'nativeReserve') return { jobId: b }
      throw Error('interrupted')
    }, make()),
    /interrupted/,
  )
  assert.deepEqual([...storage.values()].sort(), [a, b])
  const next = await import('../src/job-memory.js?reload')
  assert.equal(next.getJob(false), a)
  assert.equal(next.getJob(false, true), b)
  assert.equal(next.getJob(true, true), '')
  next.rememberJob(false, a)
  assert.equal(next.getJob(false, true), b)
  next.rememberJob(false, b)
  assert.equal(next.getJob(false, true), '')
  assert.equal(next.getJob(false), b)
})
test('identity mismatch, malformed tickets and duplicate submissions cannot become successful IDs', async (t) => {
  browser(t)
  let calls = 0
  await assert.rejects(
    requestWithId(async (req) => {
      calls++
      return { jobId: '../invalid' }
    }, make()),
    /有效/,
  )
  assert.equal(calls, 1)
  await assert.rejects(
    requestWithId(async (req) => ({ jobId: req.op === 'nativeReserve' ? a : b }), make()),
    /回传编号/,
  )
  assert.equal(getJob(false), '')
  const first = requestWithId(async (req) => ({ jobId: c }), make())
  await assert.rejects(
    requestWithId(async () => {
      throw Error('should not send')
    }, make(true)),
    /已有原生任务/,
  )
  assert.deepEqual(await first, { jobId: c })
  assert.equal(getJob(false, true), c)
  assert.equal(getJob(false), '')
})
test('other requests never reserve IDs, private browser storage still permits recovery in memory', async (t) => {
  browser(t, true)
  const sent = []
  const send = async (request) => {
    sent.push(request)
    return { jobId: b }
  }
  for (const request of [
    { op: 'status' },
    { op: 'nativeResume', confirmed: true },
    { op: 'nativeTest', confirmed: false },
  ])
    await requestWithId(send, request)
  assert.equal(sent.length, 3)
  assert.ok(!sent.some((x) => x.op === 'nativeReserve'))
  await requestWithId(send, make())
  assert.equal(getJob(false, true), b)
  rememberJob(false, b)
  assert.equal(getJob(false), b)
  rememberJob(false, null)
  assert.equal(getJob(false), '')
})
