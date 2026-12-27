// Headless renderer test. Only planning RPCs are accepted. No native calls or network.
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { handle } from '../index.js'
const data = await readFile('examples/both-complete.tsv', 'utf8')
const entry = `import React from 'react'
import {createRoot} from 'react-dom/client'
import {App} from './src/app.jsx'
createRoot(document.getElementById('app')).render(<App session={{}} rpc={window.fixtureRpc}/>)`
const script = await build({
  stdin: { contents: entry, resolveDir: process.cwd(), loader: 'jsx' },
  platform: 'browser',
  write: false,
  bundle: true,
  format: 'iife',
  target: 'es2022',
  loader: { '.css': 'text', '.svg': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
})
const browser = await chromium.launch({
  executablePath: process.env.PL_CHROME || '/usr/bin/google-chrome',
  headless: true,
  args: ['--disable-background-networking', '--disable-dev-shm-usage'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1350, height: 945 }, locale: 'zh-CN' })
  await page.route('**/*', (r) => r.abort())
  page.setDefaultTimeout(30000)
  const errors = [],
    calls = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.exposeFunction('fixtureRpc', async (req) => {
    if (req.op === 'status') return { windows: true, model: true, version: 'test' }
    calls.push(req.op)
    if (!['factorPropose', 'nativePropose'].includes(req.op)) throw Error('Unexpected operation')
    const patch =
      req.op === 'factorPropose'
        ? { simple: 'columns', chart: 'groupedBar', annotations: 'stars', spread: 'sem' }
        : { method: 'anova', chart: 'box' }
    const services = {
      agentDefaultModel: { currentSelection: () => ({ provider: 'mock', model: 'mock' }) },
      llm: {
        prepareCall: async () => ({
          config: {},
          async *stream() {
            yield {
              type: 'block-end',
              block: {
                type: 'text',
                text: JSON.stringify({ reply: '仅用于冲突测试。', questions: [], warnings: [], patch }),
              },
            }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        }),
      },
    }
    return handle(req, services)
  })
  await page.setContent('<!doctype html><meta charset="utf-8"><div id="app"></div>')
  await page.addScriptTag({ content: script.outputFiles[0].text })
  const button = (s, r = page) => r.getByRole('button', { name: s, exact: true }).first()
  for (const grouped of [true, false]) {
    await button(grouped ? '双因素' : '原生分析').click()
    const r = page.locator(grouped ? '.pl-factor' : '.pln2')
    await r.waitFor()
    if (grouped) {
      await r.getByLabel('双因素配对方向').selectOption('both')
      await r.getByLabel('双因素长表').fill(data)
    }
    const use = r.getByLabel(grouped ? '使用 DSH 双因素建议' : '使用 DSH 模型建议', { exact: true })
    await use.check()
    const prompt = r.getByLabel(grouped ? '双因素对话指令' : '原生对话指令', { exact: true })
    const text = grouped
      ? '同一个受试者行列都重复测量，双因素 ANOVA，每行内比较各列，全部两两比较，Šídák 校正，分组柱图叠加散点，均值±SEM，标注星号。'
      : '四组独立样本，普通单因素 ANOVA，只做总体检验，画散点图。'
    await prompt.fill(text)
    await button(grouped ? '生成双因素草案' : '生成原生草案', r).click()
    const error = r.getByRole('alert')
    await error.waitFor()
    assert.match(await error.innerText(), /模型建议的图型与指令不符/)
    const confirm = r.getByLabel(grouped ? '确认运行双因素工程' : '确认运行原生工程')
    assert.equal(await confirm.count(), 0)
    const count = calls.length
    await button('用本地规则重新生成', r).click()
    await confirm.waitFor()
    assert.equal(await prompt.inputValue(), text)
    assert.equal(await use.isChecked(), true)
    assert.equal(await confirm.isChecked(), false)
    assert.equal(await button(grouped ? '在本机运行双因素分析' : '在本机运行 Prism', r).isDisabled(), true)
    assert.equal(calls.length, count)
    assert.equal(await error.count(), 0)
    assert.match(
      await r.locator(grouped ? '.pf-review' : '.pn-review').innerText(),
      grouped ? /柱状图叠加散点/ : /散点图/,
    )
    for (const width of [1024, 760, 480, 360]) {
      await page.setViewportSize({ width, height: 850 })
      const bounds = await r.evaluate((el) => [el.clientWidth, el.scrollWidth, document.body.scrollWidth])
      assert.ok(bounds[0] + 1 >= bounds[1] && bounds[2] <= width, JSON.stringify(bounds))
      console.log('layout', grouped, width, bounds)
    }
    await page.setViewportSize({ width: 1350, height: 945 })
    await confirm.check()
    await prompt.fill(text + ' ')
    assert.equal(await confirm.count(), 0)
    console.log(
      'PASS',
      grouped ? 'grouped' : 'column',
      'blocked conflicting chart, one local retry, no extra model or Prism call, confirmation not retained',
    )
  }
  assert.deepEqual(calls, ['factorPropose', 'nativePropose'])
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
