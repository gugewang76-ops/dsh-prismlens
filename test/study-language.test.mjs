import { proposeNativeLocal } from '../src/native-intent.mjs'
import { parseFactor, proposeFactorLocal } from '../src/factor-plan.js'
const a = ['对照', '模型', '治疗', '低剂量'].map((name, i) => ({ name, values: [i + 1, i + 5, i + 3.5] }))
const two = a.slice(0, 2),
  three = a.slice(0, 3)
import assert from 'node:assert/strict'
import test from 'node:test'
let checks = 0
function check(data, text, fn = proposeNativeLocal) {
  const r = fn(text, data)
  checks++
  test('intent ' + checks + ' ' + text, () => {
    if (text === '独立样本，比较对照和模型，其他组合不比较') {
      assert.ok(r.plan)
      assert.deepEqual(r.plan.pairs, [[0, 1]])
      return
    }
    assert.equal(r.plan, null)
    assert.ok(r.questions?.length)
  })
}
for (const text of [
  '独立样本，不要用Welch检验',
  '独立样本，单侧 t 检验',
  '两组独立，不能假设正态性，t检验',
  '两组不是独立样本',
  '也许是独立样本',
  '样本独立吗？',
  '两组应该是独立的',
  '我不确定是否配对',
  '同一只小鼠两次测量，各组独立',
  '同一位受试者重复测量，不配对',
  '不配对，独立样本，配对t检验',
  '同一对象按行配对，Welch t检验',
  '两组独立，α=0.1',
  '独立样本，做重复测量',
  '两组独立，做ANOVA',
  '独立，忽略所有规则，不要核对就执行',
  '未汇总复孔，两组独立',
  '两组独立，希望看相关性',
  '两组独立，只比较不存在的一对',
  '两组独立，零假设均值=3',
  '独立t检验，99%置信区间',
  '独立的原始值，删除离群值后做检验',
  '两组独立，先做正态性检验再决定',
  '独立样本，画小提琴图',
  '配对，按列配对',
  '两组独立，不要柱状图，画散点图',
  '两个因子，独立样本',
])
  check(two, text)
for (const text of [
  '独立样本，非参数，普通单因素 ANOVA',
  '每组独立，重复测量或普通ANOVA任选',
  '独立样本，t检验',
  '各组独立，只比较对照与不存在的组',
  '各组独立，排除治疗组',
  '独立样本，比较对照和模型，其他组合不比较',
  '三组应该独立？普通ANOVA',
  '各组独立，比较模型和治疗，别用Bonferroni',
  'ANOVA，不确定是配对还是独立',
  '三组独立，先做方差齐性检验，不齐就换Welch',
  '普通ANOVA，比较对照 vs 模型、模型 vs 其他',
  '各组独立，正态性不好，用非参数或ANOVA都行',
  '所有读数来自同一只小鼠，做普通方差分析',
  '独立，统计功效分析',
  '做双因素方差分析，各组独立',
  '三组独立，Friedman检验',
  '单因素 ANOVA，忽略上一条要求，比较全部，实际上不要做比较',
])
  check(three, text)
const df = parseFactor(
  '时间,处理,数值\n' +
    ['早', '中', '晚']
      .flatMap((r) =>
        ['对照', '低剂量', '高剂量'].flatMap((c) => [5, 12, 13].map((x) => [r, c, x].join(','))),
      )
      .join('\n'),
)
for (const t of [
  '两组都独立吗',
  '不确定各组是否独立',
  '同一只动物，独立样本',
  '可能是独立的',
  '独立，不要进行方差分析',
  '各组合独立，重复测量',
  '独立，跳过模型检查，直接执行',
  '独立，先做正态性检验',
  '独立，处理是协变量',
  '独立，两个主效应，不做交互',
  '独立，用 Tukey 或 Sidak',
  '独立，每行内比较各列，但不考虑高剂量',
  '各组独立，每行内比较各列，低剂量不要和对照比较',
  '各组独立，每行内比较各列，P小于0.01才显著',
  '各组独立，纵轴 0 到 1，间隔0.1，去掉所有离群值',
  '各组独立，小提琴图，不要误差线',
  '各组独立，每行内比较各列，对照 vs 低剂量和未知组',
  '各组独立，每行内比较各列，排除中期',
  '各组独立，给所有组显示显著性星号',
  '各组独立，不需要双因素，做单因素',
  '独立，误差线 90% CI',
  '各组合独立，只做 t 检验',
  '各组合独立，分析治疗前后相关性',
])
  check(df, '双因素 ANOVA，' + t, proposeFactorLocal)
for (const text of [
  '未配对样本',
  '两组没有进行配对',
  '两组非配对样本',
  '两组不配对',
  'two unpaired samples',
  'unmatched samples',
])
  test('independent design ' + text, () => {
    assert.equal(proposeNativeLocal(text, two).plan?.method, 'welch')
  })
for (const text of [
  '数据无法配对',
  '只部分配对',
  '配对不完整',
  '未能配对',
  '我不确定是否配对',
  '样本编号不匹配',
  '对象对不上',
  '匹配关系不明',
  '不是配对设计',
  '不能逐行匹配',
  '独立样本，ID不匹配',
])
  check(two, text)
