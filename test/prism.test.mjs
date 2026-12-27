import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildFiles } from '../src/prism.js'
import { decodeTemplate, runPrism, verifyReadback } from '../src/windows.js'

const groups = [
  { name: 'Control', values: [12, 14, 11, 13, 10, 15] },
  { name: 'Model', values: [24, 23, 27, 22, 26, 25] },
  { name: 'Low', values: [19, 23, 17, 22, 20, 21] },
  { name: 'High', values: [15, 18, 14, 16, 17, 19] },
]
const input = {
  groups,
  title: 'Simulated response',
  yTitle: 'Response (%)',
  yMax: 40,
  method: 'anova',
  correction: 'bonferroni',
  alpha: 0.05,
  pairs: [
    [0, 1],
    [1, 2],
    [1, 3],
    [2, 3],
  ],
}
const csv =
  'Control,Model,Low,High\r\n12,24,19,15\r\n14,23,23,18\r\n11,27,17,14\r\n13,22,22,16\r\n10,26,20,17\r\n15,25,21,19\r\n'

test('data-only script opens, saves, closes, reopens and reads back without missing sheets', () => {
  const files = buildFiles(input)
  const pzc = files['run.pzc']
  assert.doesNotMatch(pzc, /GoTo [RG]|DeleteAll|Quit|Import /i)
  assert.match(
    pzc,
    /^Open "input\.pzfx"\r\nGoTo D 1\r\nSave "project\.prism"\r\nClose\r\nOpen "project\.prism"/,
  )
  assert.match(
    pzc,
    /GoTo D 1\r\nExportTable "readback.csv"\r\nClose\r\nOpenOutput "version.txt"\r\nWVersion\r\nCloseOutput\r\nCloseScriptDialog\r\n$/,
  )
  assert.equal(files['input.pzfx'].match(/<d>/g).length, 24)
  assert.equal(files['input.pzfx'].match(/<YColumn /g).length, 4)
  assert.deepEqual(JSON.parse(files['plan.json']).pairs, [
    ['Control', 'Model'],
    ['Model', 'Low'],
    ['Model', 'High'],
    ['Low', 'High'],
  ])
  assert.equal(verifyReadback(csv, groups), 24)
})

test('safe text encoding, decimal precision and null positions', () => {
  const cols = [
    { name: 'A & B, 1', values: [0, 1.25, null, 3] },
    { name: 'C<2', values: [1e-7, 2] },
  ]
  const files = buildFiles({ groups: cols, reuse: true, title: '激活 25% < %F' })
  assert.match(files['input.pzfx'], /A &amp; B, 1/)
  assert.match(files['input.pzfx'], /Decimals="7".+C&lt;2/)
  assert.match(files['input.pzfx'], /<d>1.25<\/d><d\/><d>3<\/d>/)
  assert.match(files['run.pzc'], /SetGraphTitle "激活 25%% < %%F"/)
  assert.equal(files['values.txt'], '0\t1e-7\r\n1.25\t2\r\n\t\r\n3\t\r\n')
  assert.equal(verifyReadback('\uFEFF"A & B, 1",C<2\n0,1E-7\n1.25,2\n,\n3,\n', cols), 5)
})

test('reuse on uploaded copy keeps native links and exports R1 current tab and G1', () => {
  const files = buildFiles({ ...input, reuse: true })
  const commands = files['run.pzc'].split('\r\n')
  assert.deepEqual(commands.slice(0, 12), [
    'Open "template.prism"',
    'GoTo D 1',
    'ClearTable 1, 1, 1',
    'Import "values.txt", 1, 1',
    'RecalcAll',
    'GoTo R 1',
    'ExportTable "results.csv"',
    'GoTo G 1',
    'SetGraphTitle "Simulated response"',
    'SetAxisTitle Y "Response (%%)"',
    'SetAxisLimits Y Top 40',
    'ExportPNG "graph.png"',
  ])
  assert.equal(files['values.txt'], csv.split('\r\n').slice(1).join('\r\n').replaceAll(',', '\t'))
  assert.ok(commands.includes('Save "project.prism"'))
  assert.ok(!commands.includes('Save "template.prism"'))
})

test('localized Prism 10.6 UTF-8 export preserves empty cells, exponents and precision', () => {
  const data = [
    { name: '对照组', values: [12, 14.25, 11.5, 13.09375, 10.125, 15.75] },
    { name: '模型组', values: [24.33333333, 23.123456789, 27.7, 22.00001, 26.55555, 25.42] },
    { name: '低剂量组', values: [19.001, null, 17.3, 22.021, 20.13, 21.999] },
    { name: '高剂量组', values: [0.0000001, 18.21, 14.5555555, -16.722, 17.88, 19.0625] },
  ]
  const text = [
    '对照组,模型组,低剂量组,高剂量组',
    '12,24.33333333,19.001,1e-007',
    '14.25,23.123456789,,18.21',
    '11.5,27.7,17.3,14.5555555',
    '13.09375,22.00001,22.021,-16.722',
    '10.125,26.55555,20.13,17.88',
    '15.75,25.42,21.999,19.0625',
    '',
  ].join('\r\n')
  assert.equal(verifyReadback(text, data), 23)
  assert.throws(() => verifyReadback(text.replace(',,', ',0,'), data))
  const files = buildFiles({ groups: data, title: '模拟响应 25% & 组间比较' })
  assert.match(files['input.pzfx'], /<Title>模拟响应 25% &amp; 组间比较<\/Title>/)
})

test('reject unsafe user text, command injection, invalid values and untrusted paths', () => {
  for (const title of ['test"\r\nQuit', 'abc\nQuit', 'abc\u2028Close', '"', '“”', 'a\\b', '   '])
    assert.throws(() => buildFiles({ ...input, reuse: true, title }))
  for (const yMax of [Infinity, NaN, '0\nQuit']) assert.throws(() => buildFiles({ ...input, yMax }))
  for (const name of ['=1+2', '@RUN', '  Name', 'Model'])
    assert.throws(() => buildFiles({ groups: [{ name, values: [1] }, groups[1]] }))
  for (const value of [NaN, Infinity, '4', undefined])
    assert.throws(() => buildFiles({ groups: [{ name: 'A', values: [value] }] }))
  assert.throws(() => buildFiles({ ...input, pairs: [[0, 4]] }))
  for (const tmpl of ['D:\\example.prism', null, 'ZmlsZQ==', 'UEsDBA==%!', 'A'.repeat(12 * 1024 * 1024)])
    assert.throws(() => decodeTemplate(tmpl))
})

test('fail closed on changed labels, reordered columns, missing, extra or rounded observations', () => {
  for (const wrong of [
    csv.replace('Control', 'ctrl'),
    csv.replace('Low,High', 'High,Low'),
    csv.replace('12', '12.0000001'),
    csv.replace('12', ''),
    csv.replace('19,', '0x13,'),
    csv + '1,,,\n',
    csv.replace('12', '12,1'),
  ])
    assert.throws(() => verifyReadback(wrong, groups))
})

test(
  'Linux never invokes desktop automation or falls back to another engine',
  { skip: process.platform === 'win32' },
  async () => {
    await assert.rejects(runPrism(input), /Windows/)
  },
)

test('four-group preset cannot silently replace an arbitrary pair family', () => {
  assert.throws(() => buildFiles({ ...input, preset: true }))
  const f = buildFiles({
    ...input,
    preset: true,
    design: 'independent',
    pairs: [
      [0, 1],
      [0, 2],
      [0, 3],
    ],
    correction: 'dunnett',
  })
  assert.match(f['values.txt'], /^Control\tModel\tLow\tHigh\r\n/)
  assert.match(f['run.pzc'], /GoTo R, 1, V2/)
  assert.doesNotMatch(f['run.pzc'], /SetAxisLimits/)
})

test('mark scripts containing short Chinese titles as UTF-8 for Prism 10.6', () => {
  const payload = buildFiles({ ...input, reuse: true, yTitle: '响应值' })
  assert.equal(payload['run.pzc'].charCodeAt(0), 0xfeff)
})
import { prismInstallDir } from '../src/windows.js'
test('optional example uses a local registered Prism executable directory only', () => {
  assert.equal(
    prismInstallDir('"E:\\Apps\\GraphPad Prism\\Prism.exe" /Automation'),
    'E:\\Apps\\GraphPad Prism',
  )
  assert.equal(prismInstallDir('C:\\应用\\Prism.exe'), 'C:\\应用')
  for (const x of [
    '\\\\server\\app\\Prism.exe',
    '"M:\\App\\Prism.exe" /other',
    'M:\\App\\Other.exe',
    'M:\\App\\..\\Other\\Prism.exe',
    'M:\\App\\Prism.exe /Automation & Command',
    'app\\Prism.exe',
    null,
  ])
    assert.equal(prismInstallDir(x), null)
})
