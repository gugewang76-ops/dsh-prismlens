import { chromium } from 'playwright-core'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'
import { unzipSync, strFromU8 } from 'fflate'
import { demoText } from '../src/model.js'
const host = !!process.env.PL_URL
const dest = process.env.PL_QA || resolve(process.env.HOME||process.env.USERPROFILE, 'workspace/dsh-prismlens/qa')
const prefix = host ? 'DSH' : 'PrismLens'
await mkdir(dest, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.PL_CHROME || '/usr/bin/google-chrome',
  headless: true,
  args: [
    '--disable-dev-shm-usage',
    '--disable-background-networking',
    '--proxy-server=http://127.0.0.1:1',
    '--proxy-bypass-list=127.0.0.1;localhost',
  ],
})
const page = await browser.newPage({
  viewport: { width: host ? 1560 : 1320, height: 1070 },
  locale: 'zh-CN',
  acceptDownloads: true,
})
const errors = [],
  requests = []
page.on('pageerror', (e) => {
  console.error('page error', e.message.slice(0, 180))
  errors.push(e.message)
})
page.on('console', (m) => {
  if (m.type() === 'error') console.error(m.text().slice(0, 160))
})
await page.route('**/*', (r) => {
  const url = new URL(r.request().url())
  if (['file:', 'blob:', 'data:'].includes(url.protocol) || (host && url.hostname === '127.0.0.1'))
    return r.continue()
  requests.push(url.host)
  return r.abort()
})
page.setDefaultTimeout(24000)
const area = page.locator('.pl-root')
const btn = (t, el = area) => el.getByRole('button', { name: t, exact: true }).first()
const click = (t, el) => btn(t, el).click()
const img = async (suffix) => {
  await page.mouse.move(2, 2)
  await page.waitForTimeout(150)
  await page.screenshot({ timeout: 45000, path: dest + '/' + prefix + suffix + '.png' })
}
const save = async (t) => {
  const wait = page.waitForEvent('download')
  await click(t)
  const file = await wait
  const path = dest + '/' + prefix + '-' + file.suggestedFilename()
  await file.saveAs(path)
  return path
}
const paste = async (raw) =>
  area
    .locator('.pl-grid input')
    .first()
    .evaluate((el, raw) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', raw)
      el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData }))
    }, raw)
try {
  await page.goto(process.env.PL_URL || pathToFileURL(resolve('build/PrismLens.html')).href)
  if (host) {
    const next = page.getByRole('button', { name: /^(继续|Continue)$/ }).first()
    if (
      await next.waitFor({ timeout: 25000 }).then(
        () => true,
        () => false,
      )
    )
      await next.click()
    await page
      .getByText('开始使用', { exact: true })
      .first()
      .waitFor({ timeout: 7000 })
      .catch(() => {})
    await page.keyboard.press('Escape')
    if (await btn('添加工作区', page).isVisible()) {
      await click('添加工作区', page)
      await click('打开', page)
    }
    await page.getByText('统计绘图助手', { exact: true }).first().click()
  }
  await area.locator('svg').first().waitFor()
  if (host)
    await area
      .getByText(/DSH 已连接/)
      .first()
      .waitFor({ timeout: 18000 })
  assert.match(await area.innerText(), /41\.857/)
  const values = await area.locator('.pl-nums tbody').innerText()
  assert.match(values, /0\.005587/)
  assert.equal(await area.locator('.pl-nums tbody tr').count(), 4)
  if (host)
    await page
      .getByText(/无法创建默认工作区/)
      .waitFor({ state: 'hidden', timeout: 9000 })
      .catch(() => {})
  await img('')
  if (host && process.env.PL_MOCK === '1') {
    await area.getByLabel('使用 DSH 模型').check()
    await area.getByLabel('实验目的或改图要求').fill('改标题为蓝色测试')
    await click('发送给模型')
    await area.getByText('模拟模型建议已返回').waitFor()
    await click('应用建议')
    await area.getByText('蓝色测试', { exact: true }).first().waitFor()
    await click('撤销')
    console.log('PASS simulated DSH model proposal, review and undo')
  }
  const saved = await save('保存方案')
  await save('SVG')
  await save('PNG')
  await save('导出 CSV')
  for (const command of ['只标一对', '改颜色与轴']) {
    await click(command)
    await click('生成建议')
    await click('应用建议')
    assert.equal(await area.locator('.pl-nums tbody').innerText(), values)
  }
  assert.match(
    await area
      .locator('svg')
      .first()
      .innerText()
      .catch(() => area.locator('svg').first().textContent()),
    /相对表达量/,
  )
  await click('图形')
  await click('柱状图')
  await img('-Style')
  await click('撤销')
  assert.equal(await btn('散点图').getAttribute('aria-pressed'), 'true')
  await click('重做')
  assert.equal(await btn('柱状图').getAttribute('aria-pressed'), 'true')
  await click('Prism')
  if (host) await area.getByText(/已连接非 Windows 主机/).waitFor()
  const pack = unzipSync(await readFile(await save('下载脚本包')))
  assert.match(strFromU8(pack['run.pzc']), /Save "project.prism"/)
  assert.match(strFromU8(pack['input.pzfx']), /相对|不同处理/)
  assert.equal(JSON.parse(strFromU8(pack['plan.json'])).pairs.length, 4)
  await click('复用已有工程')
  const package2 = unzipSync(await readFile(await save('下载脚本包')))
  assert.match(strFromU8(package2['run.pzc']), /SetAxisLimits Y Top 35/)
  await click('新建数据工程')
  await click('数据')
  await click('清空')
  await paste('治疗前\t治疗后\n0\t1\n2\t4\n3\t7\n5\t10')
  await area.locator('.pl-test').getByText('仅描述统计', { exact: true }).waitFor()
  await click('统计')
  await area.getByLabel('样本关系', { exact: true }).selectOption('paired')
  await area.locator('.pl-test').getByText('配对 t 检验', { exact: true }).waitFor()
  await click('图形')
  await click('配对图')
  await click('数据')
  await area.getByLabel('第 2 行第 1 列', { exact: true }).fill('')
  await area.getByText(/逐行完整/).waitFor()
  assert.ok(await btn('SVG').isDisabled())
  await paste(demoText)
  await click('统计')
  await area.getByLabel('样本关系', { exact: true }).selectOption('independent')
  await click('两两比较')
  assert.equal(await area.locator('.pl-nums tbody tr').count(), 6)
  await area.locator('header input[type=file]').setInputFiles(saved)
  await area.getByText('模拟数据', { exact: true }).waitFor()
  assert.equal(await area.locator('.pl-nums tbody').innerText(), values)
  await click('统计')
  await area.getByLabel('多重比较校正', { exact: true }).selectOption('dunnett')
  await click('前往 Prism 运行')
  const native = unzipSync(await readFile(await save('下载脚本包')))
  assert.match(strFromU8(native['run.pzc']), /GoTo R, 1, V2/)
  assert.equal(JSON.parse(strFromU8(native['plan.json'])).pairs.length, 3)
  await click('载入原生演示 · 四组 Dunnett')
  await area.getByText('四组独立样本演示', { exact: true }).first().waitFor()
  await img('-Native')
  if (!host) {
    await page.setViewportSize({ width: 391, height: 900 })
    await img('-Mobile')
    assert.ok(await area.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    assert.deepEqual(requests, [])
  }
  assert.deepEqual(errors, [])
  console.log(
    'PASS',
    prefix,
    'data entry, paired safety, subset, styling, stats, history, restore, exports, script packages',
  )
} catch (e) {
  console.error((await page.locator('body').innerText()).slice(-1250))
  await img('-Fail')
  throw e
} finally {
  await browser.close()
}
