import test from 'node:test'
import assert from 'node:assert/strict'
import {
  comparisonRows,
  terms,
  termDetails,
  comparisonDetails,
  varianceNotes,
} from '../src/factor-results.js'

const f = { rowTitle: '时间', colTitle: '处理', rows: ['早期', '晚期'], cols: ['对照', '低剂量', '高剂量'] }
const p = { simple: 'columns', pairs: [[0, 2]] }
const csv = [
  "Bonferroni's multiple comparisons test,Predicted (LS) Mean diff.,95.00% CI of diff.,Below threshold?,Summary,Adjusted P Value,,,",
  '  早期:对照 vs. 早期:高剂量,-3.125,-5.044 to -1.206,Yes,**,0.0015,,,',
  '  晚期:对照 vs. 晚期:高剂量,-13.18,-14.90 to -11.46,Yes,****,<0.0001,,,',
  'Test details,Predicted (LS) Mean 1,Predicted (LS) Mean 2,Predicted (LS) Mean diff.,SE of diff.,N1,N2,t,DF',
].join('\r\n')
test('Prism Grouped reads selected pairs with least-squares and ordinary differences', () => {
  const pairs = [
    ['早期:对照 vs. 早期:高剂量', '-3.125', '0.0015'],
    ['晚期:对照 vs. 晚期:高剂量', '-13.18', '<0.0001'],
  ]
  assert.deepEqual(comparisonRows(csv, f, p), pairs)
  assert.deepEqual(comparisonRows(csv.replaceAll('Predicted (LS) ', ''), f, p), pairs)
  assert.deepEqual(comparisonRows(csv.replace('Adjusted P Value', 'Unadjusted P Value'), f, p), [])
  assert.deepEqual(comparisonRows(csv, f, { ...p, pairs: [] }), [])
})
test('Prism Grouped two levels, comparison header, GG interaction', () => {
  const two = { ...f, cols: ['对照', '实验'] }
  const pairs = 'Test,Mean diff.,Adjusted P Value\n  对照 - 实验,,\n    早期,2,0.026\n    晚期,4,<0.0001'
  assert.deepEqual(comparisonRows(pairs, two, { ...p, pairs: [] }), [
    ['对照 - 实验 · 早期', '2', '0.026'],
    ['对照 - 实验 · 晚期', '4', '<0.0001'],
  ])
  const summary = 'Fixed effects (type III),P value\n 时间,0.002\n 处理,0.03\n 时间 x 处理,0.041'
  assert.deepEqual(terms(summary, two), [
    ['交互作用', '0.041'],
    ['时间 主效应', '0.002'],
    ['处理 主效应', '0.03'],
  ])
})
test('honors commas in F degrees of freedom, GEISSER epsilon, variance display and confidence limits', () => {
  const table = [
    "Fixed effects (type III),P value,P value summary,Significant?,F (DFn, DFd),Geisser-Greenhouse's epsilon",
    '时间,0.002,**,Yes,F (1.586, 7.930) = 214.4,0.7930',
    '处理,0.03,*,Yes,"F (1.878, 9.389) = 23.34",0.9389',
    '时间 x 处理,0.041,*,Yes,F (2.542, 12.08) = 45.91,0.6355',
    ',,,',
    'Random effects,SD,Variance,,,',
    'Subject,0.000,0.000,,,',
    'Subject x 时间,0.000,0.000,,,',
    'Residual,0.5,0.25,,,',
  ].join('\n')
  assert.deepEqual(varianceNotes(table), ['Subject', 'Subject x 时间'])
  const terms0 = termDetails(table, f)
  assert.equal(terms0[0].statistic, 'F (2.542, 12.08) = 45.91')
  assert.equal(terms0[0].epsilon, '0.6355')
  assert.equal(terms0[2].value, '0.03')
  assert.deepEqual(termDetails(table.replace('F (2.542', 'H (2.542'), f), [])
  assert.deepEqual(terms(table.replace('0.041', '2.0'), f), [])
  const vs = comparisonDetails(csv, f, p)
  assert.equal(vs[0].interval, '-5.044 to -1.206')
  assert.equal(vs[1].tag, '****')
  assert.deepEqual(comparisonRows(csv.replace('0.0015', '1.4'), f, p), [])
  assert.deepEqual(comparisonDetails(csv.replace('****', 'unknown'), f, p), [])
})
