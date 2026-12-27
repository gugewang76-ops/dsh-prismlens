import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, open, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { buildFiles } from './prism.js'

const exec = promisify(execFile)
const maxTemplate = 8 * 1024 * 1024
const zipSignature = Buffer.from([80, 75, 3, 4])

export function decodeTemplate(base64) {
  if (
    typeof base64 !== 'string' ||
    base64.length > 4 * Math.ceil(maxTemplate / 3) ||
    /[^A-Za-z0-9+/=]/.test(base64)
  )
    throw new Error('请选择不超过 8 MiB 的可信 .prism 工程。')
  const bytes = Buffer.from(base64, 'base64')
  if (
    bytes.length > maxTemplate ||
    !bytes.subarray(0, 4).equals(zipSignature) ||
    bytes.toString('base64') !== base64
  )
    throw new Error('请选择完整的 Prism 10+ .prism 工程，不支持路径、压缩包或旧格式。')
  return bytes
}

// Static command only. User text stays in the job files. Metadata checks are
// read-only, via built-in .NET archive support. Never extract uploaded paths.
const command = [
  "$ErrorActionPreference = 'Stop'",
  '$folder = (Get-Location).Path',
  "if (Test-Path -LiteralPath 'template.prism') {",
  '  Add-Type -AssemblyName System.IO.Compression.FileSystem',
  "  $zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $folder 'template.prism'))",
  '  try {',
  '    if ($zip.Entries.Count -gt 4096) { exit 21 }',
  '    $total = 0L',
  '    $seen = @{}',
  '    foreach ($entry in $zip.Entries) {',
  '      $total += $entry.Length',
  "      if ($entry.FullName -match '(^/|\\.\\.|[:\\\\\\x00-\\x1f])' -or $total -gt 64MB -or $seen.ContainsKey($entry.FullName)) { exit 21 }",
  '      $seen[$entry.FullName] = $true',
  '    }',
  '    function Read-PrismMetadata([string]$key) {',
  '      $entry = $zip.GetEntry($key)',
  '      if ($null -eq $entry -or $entry.Length -gt 2MB) { exit 21 }',
  '      $reader = [IO.StreamReader]::new($entry.Open())',
  '      try {',
  '        $buffer = New-Object char[] 2097153',
  '        $count = $reader.ReadBlock($buffer, 0, $buffer.Length)',
  '        if ($count -ge $buffer.Length) { exit 21 }',
  '        return (ConvertFrom-Json -InputObject ([string]::new($buffer, 0, $count)))',
  '      } finally { $reader.Dispose() }',
  '    }',
  "    $sheets = (Read-PrismMetadata 'document.json').sheets",
  '    if (!$sheets.data -or !$sheets.analyses -or !$sheets.graphs) { exit 22 }',
  "    $table = (Read-PrismMetadata ('data/sheets/' + $sheets.data[0] + '/sheet.json')).table",
  "    $names = (Get-Content -LiteralPath 'plan.json' -Raw -Encoding UTF8 | ConvertFrom-Json).columns",
  "    if ($table.format -ne 'column' -or $table.dataFormat -ne 'y_single' -or $table.dataSets.Count -ne $names.Count) { exit 23 }",
  '    for ($i=0; $i -lt $names.Count; $i++) {',
  "      $col = Read-PrismMetadata ('data/sets/' + $table.dataSets[$i] + '.json')",
  "      if ($col.title -cne $names[$i] -or $col.format -ne 'y_single') { exit 23 }",
  '    }',
  '  } finally { $zip.Dispose() }',
  '}',
  // Prism 10.6 can treat a UTF-8 BOM as part of Open on a CP936 desktop.
  // Write a lossless native script for this host only. PZFX and CSV stay UTF-8.
  "$scriptFile = Join-Path $folder 'run.pzc'",
  '$codePage = [Text.Encoding]::Default.CodePage',
  'if ($codePage -eq 936) {',
  '  $text = [IO.File]::ReadAllText($scriptFile,[Text.UTF8Encoding]::new($false,$true))',
  '  try {',
  '    $enc = [Text.Encoding]::GetEncoding(936,[Text.EncoderExceptionFallback]::new(),[Text.DecoderExceptionFallback]::new())',
  '    $bytes = $enc.GetBytes($text)',
  '    if (![string]::Equals($text,$enc.GetString($bytes),[StringComparison]::Ordinal)) { exit 25 }',
  '  } catch { exit 25 }',
  "  [IO.File]::WriteAllText((Join-Path $folder 'commands-utf8.txt'),$text,[Text.UTF8Encoding]::new($false))",
  '  [IO.File]::WriteAllBytes($scriptFile,$bytes)',
  '}',
  '$before = @(Get-Process -Name prism -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })',
  "try { $prism = New-Object -ComObject 'Prism.Command' } catch { exit 24 }",
  '$created = @(Get-Process -Name prism -ErrorAction SilentlyContinue | Where-Object { $before -notcontains $_.Id })',
  '$null = $prism.SetPath($folder)',
  "$null = $prism.RunCommand((Join-Path $folder 'run.pzc'))",
  "if ($created.Count -eq 1 -and (Test-Path 'version.txt') -and (Test-Path 'readback.csv') -and (Test-Path 'project.prism')) {",
  '  try { $null = $prism.Quit() } catch {}',
  '}',
  '$prism = $null',
].join('\r\n')

// A column sheet has a one-line header and numeric data only.
function header(line) {
  const fields = []
  let field = '',
    quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"' && quoted && line[i + 1] === '"') {
      field += '"'
      i++
    } else if (c === '"') quoted = !quoted
    else if (c === ',' && !quoted) {
      fields.push(field)
      field = ''
    } else field += c
  }
  if (quoted) throw new Error('Prism 回读表头格式异常。')
  fields.push(field)
  return fields
}

export function verifyReadback(csv, groups) {
  const rows = csv.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)
  const labels = header(rows.shift())
  if (labels.length !== groups.length || groups.some((g, i) => labels[i] !== g.name))
    throw new Error('Prism 回读的列名或顺序不一致，请核对原表、编码和区域设置。')
  const height = Math.max(rows.length, ...groups.map((g) => g.values.length))
  let observations = 0
  for (let i = 0; i < height; i++) {
    const row = (rows[i] ?? '').split(',')
    if (row.length > groups.length) throw new Error('Prism 回读有多余列。')
    for (let j = 0; j < groups.length; j++) {
      const expected = groups[j].values[i] ?? null
      const raw = (row[j] ?? '').trim()
      if (expected === null && raw === '') continue
      if (
        expected === null ||
        !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(raw) ||
        Number(raw) !== expected
      )
        throw new Error(
          'Prism 回读与原表不符，请检查第 ' + (i + 1) + ' 行第 ' + (j + 1) + ' 列的数值精度或空值。',
        )
      observations++
    }
  }
  return observations
}

const errors = {
  21: '工程内部结构异常或过大，请使用精简的可信 .prism 工程。',
  22: '复用需要已有数据表、分析和图形，请在 Prism 内完成首次配置。',
  23: '第一张表须为 Column 单列格式，组名及顺序须与当前数据完全一致。',
  25: '当前 Prism 脚本编码无法完整表示标题，请更换特殊符号。未启动 Prism，数据未修改。',
  24: '无法启动 Prism.Command，请检查本机 Prism 的安装与激活状态。',
}

// Read only the registered local Prism directory for the optional Portfolio demo.
// Never execute a command from the registry or use a user-supplied location.
export function prismInstallDir(value) {
  if (typeof value !== 'string') return null
  const path =
    /^(?:"([a-z]:\\[^"\r\n]+\\prism\.exe)"|([a-z]:\\[^"\r\n]+\\prism\.exe))(?:\s+[/\-]automation)?$/i.exec(
      value.trim(),
    )
  if (!path) return null
  const exe = path[1] ?? path[2]
  if (/[:*?<>|\x00-\x1f]/.test(exe.slice(2)) || exe.split('\\').some((c) => !c || c === '.' || c === '..'))
    return null
  return exe.slice(0, exe.lastIndexOf('\\'))
}
async function portfolioLocations() {
  const folders = [10, 11].map((v) =>
    join(process.env.ProgramFiles || 'C:\\Program Files', 'GraphPad', 'Prism ' + v),
  )
  if (process.platform === 'win32') {
    const powershell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const query = [
      "$ErrorActionPreference='Stop'",
      '[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)',
      "$type=[type]::GetTypeFromProgID('Prism.Command',$false)",
      "if($type){$key='HKEY_CLASSES_ROOT\\CLSID\\'+$type.GUID.ToString('B')+'\\';foreach($k in 'LocalServer32','LocalServer'){$val=[Microsoft.Win32.Registry]::GetValue($key+$k,'',$null);if($val){[Console]::Write($val);break}}}",
    ].join(';')
    try {
      const { stdout } = await exec(
        powershell,
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', query],
        { windowsHide: true, shell: false, maxBuffer: 4096, timeout: 12000 },
      )
      const dir = prismInstallDir(stdout)
      if (dir) folders.unshift(dir)
    } catch {}
  }
  return [...new Set(folders)]
}
export async function localExample() {
  const expected = '1917d619e082ad4d83ed5a7307841fce80e7fa9aea178b445b96a294c5322f29'
  for (const dir of await portfolioLocations()) {
    const path = join(dir, 'Portfolio', 'Graphs to explore', 'Box and whiskers with asterisks.pzt')
    try {
      if ((await stat(path)).size !== 22416) continue
      const data = await readFile(path)
      if (createHash('sha256').update(data).digest('hex') === expected) return data
    } catch {}
  }
  throw Error('本机未找到已验证的 Prism 自带示例。可下载脚本包并按说明提供示例副本。')
}
async function execute(folder, groups, reuse, preset) {
  const powershell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const deadline = Date.now() + 60000
  const timeout = '等待超时。请检查 Prism 欢迎页、弹窗和 run.log，确认旧任务结束后再试。'
  try {
    await exec(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command], {
      cwd: folder,
      windowsHide: true,
      timeout: 59000,
      maxBuffer: 16384,
    })
  } catch (e) {
    const report = await readFile(join(folder, 'run.log'), 'utf8').catch(() => '')
    if (/STOPPED|ERROR!|FAILED|PROBLEM!|not completed/i.test(report)) {
      throw Error('Prism 已中止脚本，请关闭对应提示并检查 run.log。不要重复提交。')
    }
    throw new Error(
      e.killed
        ? timeout
        : (errors[e.code] ?? '工程检查或 Prism 调用失败。请确认 PowerShell 和工程可用，并检查任务日志。'),
    )
  }
  const read = (name) => readFile(join(folder, name), 'utf8')
  const size = async (name) => (await stat(join(folder, name))).size
  while (Date.now() < deadline) {
    const log = await read('run.log').catch(() => '')
    if (/STOPPED|ERROR!|FAILED|PROBLEM!|not completed/i.test(log))
      throw new Error('Prism 脚本中止，请检查 run.log 和 Prism 弹窗。')
    if (/COMPLETE!\s*No Errors\./i.test(log)) {
      const version = (await read('version.txt')).trim()
      if (!/^Prism \d/.test(version) || version.length > 128 || !(await size('project.prism')))
        throw new Error('Prism 版本或工程文件缺失。')
      const observations = verifyReadback(await read('readback.csv'), groups)
      if ((reuse || preset) && (!(await size('results.csv')) || !(await size('graph.png'))))
        throw new Error('Prism 结果或图形为空，请核对工程关系。')
      let output = {}
      if (reuse || preset) {
        const results = (await read('results.csv')).slice(0, 6000)
        const comparisons = preset ? (await read('comparisons.csv')).slice(0, 6000) : ''
        if (
          preset &&
          (!/Dunnett/i.test(comparisons) ||
            !groups.slice(1).every((g) => comparisons.includes(groups[0].name + ' vs. ' + g.name + ',')))
        )
          throw Error('未在结果中核实三对 Dunnett 比较，请打开原生工程检查。')
        const warn = preset && groups.some((g) => g.values.some((x) => x != null && (x < 50 || x > 80)))
        let png = ''
        if (!warn && (await size('graph.png')) < 1000000) {
          const image = await readFile(join(folder, 'graph.png'))
          if (image.readUInt32BE(0) === 0x89504e47) png = image.toString('base64')
        }
        output = { results, comparisons, png, warn }
      }
      return {
        ok: true,
        folder,
        version,
        observations,
        ...output,
        message: preset
          ? '已核对数据和三对 Dunnett 比较名称。见 results.csv、comparisons.csv 和原生工程。'
          : reuse
            ? '数据回读一致，R1 当前页及 G1 已导出。请在原生工程核对分析设置、比较和图形。'
            : '已另存原生数据工程并通过回读。请在 Prism 中首次建立分析与图形。',
      }
    }
    await delay(350)
  }
  throw new Error(timeout)
}

export async function runPrism(spec, templateBase64 = null) {
  if (process.platform !== 'win32')
    throw new Error('请在安装了 Prism 的 Windows 本机 DSH 中运行，或下载脚本包。')
  const reuse = spec?.reuse === true
  if (!reuse && templateBase64) throw new Error('新建数据模式不接收已有工程。')
  const files = buildFiles(spec)
  const preset = spec.preset === true
  const sample = preset ? await localExample() : null
  const template = reuse ? decodeTemplate(templateBase64) : null
  const root = join(homedir(), 'PrismLens')
  await mkdir(root, { recursive: true, mode: 0o700 })
  const lockPath = join(root, '.running')
  const lock = await open(lockPath, 'wx', 0o600).catch((e) => {
    throw new Error(
      e.code === 'EEXIST'
        ? '已有 Prism 任务。若上次意外退出，请先确认任务已结束，再清理 PrismLens 目录的 .running 文件。'
        : '无法创建 PrismLens 任务锁。',
    )
  })
  let folder = ''
  try {
    folder = await mkdtemp(
      join(root, 'job-' + new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '-'),
    )
    await lock.writeFile(folder)
    if (template) files['template.prism'] = template
    if (sample) files['example.pzt'] = sample
    for (const [name, data] of Object.entries(files)) {
      await writeFile(join(folder, name), data, { flag: 'wx', mode: 0o600 })
    }
    return await execute(folder, spec.groups, reuse, preset)
  } catch (e) {
    const message = e.code ? '无法读写任务文件，请检查任务目录和运行日志。' : e.message
    throw new Error(message + (folder ? ' 任务目录 ' + folder : ''))
  } finally {
    await lock.close()
    await unlink(lockPath)
  }
}
