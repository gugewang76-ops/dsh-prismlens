// Private job store for the Windows host. No paths or execution options come
// from RPC. Callers can only reference a successfully sealed local job by ID.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { lstat, mkdir, open, realpath, unlink } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { buildFiles } from './prism.js'
import { verifyReadback } from './windows.js'
import { validateNativeGroups, validateNativePlan } from './native-plan.js'
import { validateFactor, validateFactorPlan } from './factor-plan.js'
import { buildFactorPzfx, verifyFactorReadback } from './factor-prism.js'
import { factorOmnibus } from './factor-omnibus.js'

const maxProject = 32 * 1024 * 1024
const jobPattern = /^[0-9a-f]{32}$/
const keyFile = '.prismlens-native-v1.key'
const receiptFile = 'receipt.json'
const sha = (data) => createHash('sha256').update(data).digest('hex')
const sign = (record, key) => createHmac('sha256', key).update(JSON.stringify(record)).digest()
const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino
const regular = (s) => s.isFile() && !s.isSymbolicLink() && s.nlink === 1n
const duplicate = '已有 Prism 任务。请等待当前任务结束，再检查 PrismLens 目录的 .running 文件。'
const unsafe = '发现链接、文件被替换或目录异常。已停止处理，请检查本机 PrismLens 目录。'
const untrusted = '旧工程不存在、已被修改或未通过本机核验。请保留原件并从数据重新分析。'

// Never relay system exceptions, the helper's stdout/stderr, or private logs.
export class NativeJobError extends Error {}
function requireThat(value, message) {
  if (!value) throw new NativeJobError(message)
}

async function directory(path) {
  const s = await lstat(path, { bigint: true })
  requireThat(s.isDirectory() && !s.isSymbolicLink() && relative(path, await realpath(path)) === '', unsafe)
  return s
}

async function unchanged(path, expected) {
  requireThat(sameFile(await directory(path), expected), unsafe)
}

async function create(folder, name, bytes) {
  const handle = await open(join(folder, name), 'wx', 0o600)
  try {
    requireThat(regular(await handle.stat({ bigint: true })), unsafe)
    await handle.writeFile(bytes)
  } finally {
    await handle.close()
  }
}

// Check the opened handle as well as the name. Never reopen a source project
// after hashing it: base.prism is made from the exact verified buffer.
async function read(folder, name, max) {
  const path = join(folder, name)
  const before = await lstat(path, { bigint: true })
  requireThat(regular(before) && relative(path, await realpath(path)) === '', unsafe)
  requireThat(before.size > 0n && before.size <= BigInt(max), '文件大小异常，请检查 ' + name + '。')
  const handle = await open(path, 'r')
  try {
    const opened = await handle.stat({ bigint: true })
    requireThat(regular(opened) && sameFile(before, opened) && before.size === opened.size, unsafe)
    const bytes = Buffer.alloc(Number(before.size))
    let n = 0
    while (n < bytes.length) {
      const { bytesRead } = await handle.read(bytes, n, bytes.length - n, n)
      requireThat(bytesRead > 0, unsafe)
      n += bytesRead
    }
    const end = await handle.stat({ bigint: true })
    requireThat(regular(end) && end.size === opened.size && end.mtimeNs === opened.mtimeNs, unsafe)
    return bytes
  } finally {
    await handle.close()
  }
}

async function acquire(root, rootStat) {
  const path = join(root, '.running')
  const handle = await open(path, 'wx', 0o600).catch((e) => {
    throw new NativeJobError(e.code === 'EEXIST' ? duplicate : '无法创建本机 Prism 任务锁。')
  })
  const identity = await handle.stat({ bigint: true })
  let done = false
  return {
    async setFolder(folder) {
      await handle.writeFile(folder)
    },
    async release() {
      if (done) return
      done = true
      try {
        await handle.close()
        await unchanged(root, rootStat)
        const current = await lstat(path, { bigint: true })
        requireThat(regular(current) && sameFile(current, identity), unsafe)
        await unlink(path)
      } catch {
        throw new NativeJobError('任务锁已变化或无法自动释放，请确认任务状态后检查 PrismLens 目录。')
      }
    },
  }
}

// Separate from DSH credentials. Created once under the shared job lock.
// If missing during reuse, fail closed instead of silently trusting old files.
async function localKey(root, fresh) {
  const key = await read(root, keyFile, 32).catch(async (e) => {
    if (e.code !== 'ENOENT' || !fresh) throw new NativeJobError(untrusted)
    const secret = randomBytes(32)
    await create(root, keyFile, secret)
    return secret
  })
  requireThat(key.length === 32, untrusted)
  return key
}

async function loadBase(root, id, key, dataHash, { groups, factor, plan: next }) {
  const folder = join(root, 'lab-' + id)
  try {
    const prior = await directory(folder)
    const { record, mac } = JSON.parse((await read(folder, receiptFile, 65536)).toString('utf8'))
    requireThat(
      typeof mac === 'string' &&
        /^[a-f0-9]{64}$/.test(mac) &&
        timingSafeEqual(sign(record, key), Buffer.from(mac, 'hex')),
      untrusted,
    )
    requireThat(record.format === 1 && record.jobId === id, untrusted)
    requireThat(record.dataHash === dataHash, '组名、受试者、顺序、缺失位置或数值发生变化，请新建分析。')
    const validate = factor ? validateFactorPlan : validateNativePlan
    const plan = validate(record.plan, factor ?? groups)
    if (next) {
      if (factor)
        requireThat(
          (plan.design ?? 'ordinary') === (next.design ?? 'ordinary'),
          '重复测量设计或统计模型已变化，请新建分析。',
        )
      for (const field of ['method', 'correction', 'pairs', 'simple']) {
        requireThat(
          JSON.stringify(plan[field]) === JSON.stringify(next[field]),
          '统计方法、校正或组对已变化，请新建分析。简单效应方向也须保持不变。',
        )
      }
      validate(next, factor ?? groups, plan)
    }
    await unchanged(folder, prior)
    const bytes = await read(folder, 'project.prism', maxProject)
    requireThat(sha(bytes) === record.projectHash, untrusted)
    await unchanged(folder, prior)
    return { bytes, plan, record }
  } catch (e) {
    if (e instanceof NativeJobError) throw e
    throw new NativeJobError(untrusted)
  }
}

function decode(bytes) {
  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    // Prism on a Simplified Chinese Windows host may export ANSI CSV.
    try {
      text = new TextDecoder('gb18030', { fatal: true }).decode(bytes)
    } catch {
      throw new NativeJobError('无法解码 Prism 导出文本，请检查 Windows 的区域和语言设置。')
    }
  }
  requireThat(
    text.trim() && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(text),
    'Prism 导出内容为空或包含无效字符。',
  )
  return text
}

async function inspect(folder, { groups, factor, plan }) {
  const file = async (name, max) => {
    try {
      return await read(folder, name, max)
    } catch (e) {
      if (e instanceof NativeJobError) throw e
      throw new NativeJobError('未能读取 Prism 的输出文件 ' + name + '。')
    }
  }
  const text = async (name, max = 128 * 1024) => decode(await file(name, max))
  const project = await file('project.prism', maxProject)
  requireThat(project.length > 100 && project.readUInt32BE() === 0x504b0304, 'Prism 未输出有效的原生工程。')
  const png = await file('graph.png', 1000000)
  requireThat(
    png.length >= 45 &&
      png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
      png.toString('ascii', 12, 16) === 'IHDR' &&
      png.readUInt32BE(16) > 0 &&
      png.readUInt32BE(20) > 0 &&
      png.subarray(-12).toString('hex') === '0000000049454e44ae426082',
    '原生 PNG 为空或不完整。',
  )
  const version = (await text('version.txt', 1024)).trim()
  requireThat(/^Prism \d[^\r\n]{1,120}$/.test(version), '无法确认本机 Prism 版本。')
  const csv = await text('readback.csv', 1024 * 1024)
  let observations
  try {
    observations = factor ? verifyFactorReadback(csv, factor) : verifyReadback(csv, groups)
  } catch {
    throw new NativeJobError('原生表的组名、顺序、缺失位置或数值精度与输入不符，未将工程标记为成功。')
  }
  const expected = factor
    ? factor.cells.flat(2).filter(Number.isFinite).length
    : groups.reduce((n, g) => n + g.values.filter((v) => v !== null).length, 0)
  requireThat(observations === expected, '原生工程回读的有效样本量不符。')
  const results = await text('results.csv')
  const post = factor ? plan.simple !== 'none' : groups.length >= 3 && plan.pairs.length
  const comparisons = post ? await text('comparisons.csv', factor ? 512 * 1024 : 128 * 1024) : ''
  for (const csvText of [results, ...(comparisons ? [comparisons] : [])]) {
    requireThat(/[^,\s"]/.test(csvText), 'Prism 导出的结果表为空。')
  }
  return {
    projectHash: sha(project),
    version,
    png: png.toString('base64'),
    results,
    comparisons,
    observations,
  }
}

// Input validation runs synchronously before the first I/O boundary. Only
// normalized data and a validated plan are serialized. No user-supplied paths.
export function compileNativeRequest(req) {
  requireThat(req?.confirmed === true, '请核对数据、检验和图形设置后，在本机确认运行。')
  requireThat(
    req.baseId == null || (typeof req.baseId === 'string' && jobPattern.test(req.baseId)),
    '续改仅接受本机原生任务编号，请勿输入路径。',
  )
  if (req.plan?.method === 'twoWay' || Object.hasOwn(req, 'factor')) {
    requireThat(
      req.plan?.method === 'twoWay' && !Object.hasOwn(req, 'groups'),
      '双因素分析需要分组长表，请勿同时输入其他列数据。',
    )
    const factor = validateFactor(req.factor)
    const plan = validateFactorPlan(req.plan, factor)
    const design = plan.design ?? 'ordinary'
    requireThat(
      factor.subjects ? /^(?:rm|mixed)(?:Rows|Cols|Both)$/.test(design) : design === 'ordinary',
      '请核对双因素设计与受试者 ID 列。',
    )
    requireThat(
      !design.startsWith('rm') || !factor.cells.flat(2).includes(null),
      '重复测量 ANOVA 不能包含缺失值。',
    )
    return { factor, plan, pzfx: buildFactorPzfx(factor), baseId: req.baseId ?? null }
  }
  const groups = validateNativeGroups(req.groups)
  const plan = validateNativePlan(req.plan, groups)
  const pzfx = buildFiles({ groups, title: 'PrismLens' })['input.pzfx']
  return { groups, plan, pzfx, baseId: req.baseId ?? null }
}

function hashData(factor, pzfx) {
  // The PZFX preserves factor levels but not the original long table's column
  // headings or IDs. Bind those semantics too. Preserve ordinary 0.4 hashes
  // while keeping real subject IDs out of staged files and receipts.
  return sha(
    factor
      ? JSON.stringify([
          factor.rowTitle,
          factor.colTitle,
          factor.yTitle,
          pzfx,
          ...(factor.subjects ? [factor.subjects] : []),
          ...(factor.matching ? [factor.matching] : []),
        ])
      : pzfx,
  )
}

function addSimpleTests(response, factor, plan) {
  if (
    factor &&
    !factor.subjects &&
    (plan.design ?? 'ordinary') === 'ordinary' &&
    plan.method === 'twoWay' &&
    plan.simple !== 'none'
  ) {
    // Add only to the UI response after the native helper and exact
    // input readback have succeeded. The signed Prism project is unchanged.
    try {
      response.simpleTests = factorOmnibus(factor, plan)
    } catch {
      response.simpleTests = {
        source: 'local',
        tests: [],
        warning: '本地总体检验计算失败，请核对数值范围。',
      }
    }
  }
}

// A resume is explicitly requested for one opaque local ID and the same
// pasted table. No enumeration of other studies, no raw ID persistence,
// no writes and no Prism launch. Readback images/tables also need a seal.
const payloadHash = (out) =>
  sha(JSON.stringify([out.version, out.observations, out.png, out.results, out.comparisons]))
export async function resumeNativeJob(home, request) {
  const isFactor = Object.hasOwn(request ?? {}, 'factor')
  const payload = isFactor ? 'factor' : 'groups'
  requireThat(
    request?.op === 'nativeResume' &&
      request.confirmed === true &&
      Object.keys(request).length === 4 &&
      Object.keys(request).every((k) => ['op', 'confirmed', 'baseId', payload].includes(k)) &&
      typeof request.baseId === 'string' &&
      jobPattern.test(request.baseId),
    '请使用原任务的 32 位编号和相同的数据表。',
  )
  const jobId = request.baseId
  const factor = isFactor ? validateFactor(request.factor) : undefined
  const groups = isFactor ? undefined : validateNativeGroups(request.groups)
  const pzfx = isFactor ? buildFactorPzfx(factor) : buildFiles({ groups, title: 'PrismLens' })['input.pzfx']
  const dataHash = hashData(factor, pzfx)
  try {
    const root = join(await realpath(home), 'PrismLens')
    const rootStat = await directory(root)
    const key = await localKey(root, false)
    const folder = join(root, 'lab-' + jobId)
    const prior = await directory(folder)
    const { plan, record } = await loadBase(root, jobId, key, dataHash, { groups, factor })
    requireThat(
      typeof record.outputHash === 'string',
      '旧版凭据没有封存预览图和结果表。请保留原件，从同一数据新建一次以启用跨会话恢复。',
    )
    const { projectHash, ...out } = await inspect(folder, { groups, factor, plan })
    requireThat(
      projectHash === record.projectHash && payloadHash(out) === record.outputHash,
      '原生结果或导出图已被修改。请保留原件并核对任务。',
    )
    await unchanged(root, rootStat)
    await unchanged(folder, prior)
    const receipt = { jobId, folder, ...out, reused: !!record.baseId, resumed: true }
    addSimpleTests(receipt, factor, plan)
    const result = { plan, index: record.revision, receipt }
    requireThat(JSON.stringify(result).length < 1799000, '结果过大，请在原任务目录查看工程。')
    return result
  } catch (e) {
    if (e instanceof NativeJobError) throw e
    throw new NativeJobError(untrusted)
  }
}

// The RPC entry point always passes os.homedir(); tests pass a private temp
// directory. This module has no dependency on a GUI or process launcher.
export async function stageNativeJob(home, request) {
  const job = compileNativeRequest(request)
  const { factor, plan, pzfx, baseId } = job
  const dataHash = hashData(factor, pzfx)
  const jobId = randomBytes(16).toString('hex')
  let lock
  try {
    const root = join(await realpath(home), 'PrismLens')
    await mkdir(root, { mode: 0o700 }).catch((e) => {
      if (e.code !== 'EEXIST') throw e
    })
    const rootStat = await directory(root)
    lock = await acquire(root, rootStat)
    const key = await localKey(root, !baseId)
    const prior = baseId ? await loadBase(root, baseId, key, dataHash, job) : null
    await unchanged(root, rootStat)
    const folder = join(root, 'lab-' + jobId)
    await mkdir(folder, { mode: 0o700 })
    const folderStat = await directory(folder)
    const ensureSafe = async () => {
      await unchanged(root, rootStat)
      await unchanged(folder, folderStat)
    }
    await lock.setFolder(folder)
    if (prior) await create(folder, 'base.prism', prior.bytes)
    if (factor) {
      const { rowTitle, colTitle, yTitle } = factor
      await create(folder, 'factor.json', JSON.stringify({ rowTitle, colTitle, yTitle }))
    }
    await create(folder, 'plans.json', JSON.stringify(prior ? [prior.plan, plan] : [plan]))
    await create(folder, 'sim.pzfx', pzfx)
    await ensureSafe()
    return {
      folder,
      release: lock.release,
      async finish() {
        await ensureSafe()
        const { projectHash, ...out } = await inspect(folder, job)
        const response = { jobId, folder, ...out, reused: !!prior }
        addSimpleTests(response, factor, plan)
        requireThat(JSON.stringify(response).length < 1799000, '结果超过面板回传限制，请在本机任务目录核对。')
        const record = {
          format: 1,
          jobId,
          baseId,
          dataHash,
          projectHash,
          plan,
          revision: prior ? (prior.record.revision ?? 1) + 1 : 1,
          outputHash: payloadHash(out),
        }
        await ensureSafe()
        await create(folder, receiptFile, JSON.stringify({ record, mac: sign(record, key).toString('hex') }))
        return response
      },
    }
  } catch (e) {
    if (lock) await lock.release()
    if (e instanceof NativeJobError) throw e
    throw new NativeJobError('无法准备本机原生任务，请检查 PrismLens 目录是否可读写。')
  }
}
