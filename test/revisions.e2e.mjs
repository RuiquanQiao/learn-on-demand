// 修订标记的网页测试：用无头浏览器打开 local-site/index.html（file://）。
// 依赖 Git 历史中 ipsec-vpn 一节的以往版本（CI 中须 fetch-depth: 0）。不调用 AI，不操作真实的鼠标和键盘。
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'
import { launchOptions } from './browser.mjs'

const base = pathToFileURL(path.resolve('.cache/fixture-data/local-site', 'index.html')).href
const ROUTE = 'computer-networks/security/ipsec-vpn'
const VPN = '#/' + ROUTE
const MARKS = '.lod-rev-add, .lod-rev-mod, .lod-rev-old'

let browser
before(async () => {
  browser = await puppeteer.launch(launchOptions())
})
after(async () => browser && browser.close())

const count = (page, sel) => page.$$eval(sel, (e) => e.length)
const until = (page, fn, arg) => page.waitForFunction(fn, { timeout: 3000 }, arg)

async function openPanel(page) {
  if (!(await page.$('.lod-rev-panel'))) await page.click('.lod-rev-btn-top')
  await page.waitForSelector('.lod-rev-panel')
}

/** 打开本节；seen 为「上次阅读时的版本」：'fresh' 表示从未打开过，'oldest' 表示最早的以往版本 */
async function open({ seen = 'fresh', width = 1440, height = 900 } = {}) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.setViewport({ width, height })
  await page.goto(base + VPN, { waitUntil: 'load' })
  // 节的正文按需加载（app/content.js），等加载完成
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.evaluate(() => localStorage.clear())
  if (seen === 'oldest') {
    await page.reload({ waitUntil: 'load' })
    // 节的正文按需加载（app/content.js），等加载完成
    await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
    await openPanel(page)
    const h = await page.$$eval('.lod-rev-item[data-h]', (e) => e.at(-1).dataset.h)
    await page.evaluate((r, h) => localStorage.setItem('lod-seen', JSON.stringify({ [r]: h })), ROUTE, h)
  }
  await page.reload({ waitUntil: 'load' })
  // 节的正文按需加载（app/content.js），等加载完成
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-rev-btn-top')
  return { page, errors }
}
/** 面板中所选版本的说明「此后新增 a 处，修改 b 处，删除 c 处」中的数 */
const reported = async (page, label) =>
  Number((new RegExp(`${label} (\\d+) 处`).exec(await page.$eval('.lod-rev-item[aria-pressed="true"]', (e) => e.textContent)) || [, 0])[1])

test('首次打开：记下当前版本，不提示、不标记；在修订记录面板中可选任一以往版本对比', async () => {
  const { page, errors } = await open()
  assert.equal(await count(page, '.lod-rev-notice'), 0)
  assert.equal(await count(page, '.lod-rev-btn-top .lod-dot'), 0)
  assert.equal(await count(page, MARKS), 0)
  const seen = await page.evaluate((r) => JSON.parse(localStorage.getItem('lod-seen'))[r], ROUTE)
  assert.match(seen, /^[0-9a-f]{10}$/)

  await openPanel(page)
  assert.ok((await count(page, '.lod-rev-item[data-h]')) >= 1, '应至少有一个以往版本')
  assert.match(await page.$eval('.lod-rev-item[aria-pressed="true"]', (e) => e.textContent), /不标出修改/)
  await page.$$eval('.lod-rev-item[data-h]', (e) => e.at(-1).click())
  await until(page, (s) => document.querySelectorAll(s).length > 0, MARKS)
  await page.click('.lod-rev-item:not([data-h])')
  await until(page, (s) => document.querySelectorAll(s).length === 0, MARKS)

  // 面板打开时可继续阅读：点击正文不关闭；按 Esc 关闭，焦点回到顶栏按钮
  await page.click('.lod-sec-title')
  assert.equal(await count(page, '.lod-rev-panel'), 1)
  // 面板打开时再打开状态菜单：Esc 只关闭最上层的菜单，面板保留
  await page.click('.lod-kp-chip')
  await page.waitForSelector('.lod-kp-chip-wrap .lod-menu')
  await page.keyboard.press('Escape')
  await until(page, () => !document.querySelector('.lod-kp-chip-wrap .lod-menu'))
  assert.equal(await count(page, '.lod-rev-panel'), 1, 'Esc 同时关闭了修订记录面板')
  await page.keyboard.press('Escape')
  await until(page, () => !document.querySelector('.lod-rev-panel'))
  assert.ok(await page.evaluate(() => document.activeElement.classList.contains('lod-rev-btn-top')))
  assert.deepEqual(errors, [])
  await page.close()
})

test('上次阅读后有修订：标题下提示、顶栏按钮带圆点、正文即标出修改；可显示原文；标为已读后不再提示', async () => {
  const { page, errors } = await open({ seen: 'oldest' })
  await page.waitForSelector('.lod-rev-notice')
  assert.match(await page.$eval('.lod-rev-notice', (e) => e.textContent), /本节自上次阅读后有 \d+ 处修改，已在正文中标出/)
  assert.equal(await count(page, '.lod-rev-btn-top .lod-dot'), 1)

  await page.click('.lod-rev-notice .lod-link-btn')
  await page.waitForSelector('.lod-rev-panel')
  assert.match(await page.$eval('.lod-rev-item[aria-pressed="true"]', (e) => e.textContent), /上次阅读时/)
  const mod = await reported(page, '修改')
  const add = await reported(page, '新增')
  assert.ok(mod + add > 0)
  // 首次渲染就要标出，不能等到再次渲染（曾因在正文挂载前加标记而失效）
  await until(page, (n) => document.querySelectorAll('.lod-doc .lod-rev-mod').length === n, mod)
  assert.equal(await count(page, '.lod-doc .lod-rev-add'), add)

  if (mod > 0) {
    await page.$$eval('.lod-rev-mode button', (b) => b.find((x) => x.textContent === '同时显示原文').click())
    await until(page, (n) => document.querySelectorAll('.lod-doc .lod-rev-old.is-was').length === n, mod)
    // 修改前的原文紧挨在修改后的块之前，且不带 id，正文中的 id 不重复
    assert.ok(await page.$$eval('.lod-doc .lod-rev-old.is-was', (e) => e.every((x) => x.nextElementSibling.classList.contains('lod-rev-mod'))))
    const ids = await page.$$eval('.lod-doc [id]', (e) => e.map((x) => x.id))
    assert.equal(new Set(ids).size, ids.length)
    // 状态标签仍然每个小标题一个
    assert.equal(await count(page, '.lod-kp-chip'), await count(page, '.lod-doc h2[id]'))
  }

  await page.click('.lod-rev-read')
  await until(page, (s) => !document.querySelector('.lod-rev-notice, .lod-rev-btn-top .lod-dot, ' + s), MARKS)
  await page.reload({ waitUntil: 'load' })
  // 节的正文按需加载（app/content.js），等加载完成
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-rev-btn-top')
  assert.equal(await count(page, '.lod-rev-notice, .lod-rev-btn-top .lod-dot, ' + MARKS), 0)
  assert.deepEqual(errors, [])
  await page.close()
})

test('窄屏（320 宽、矮屏）：修订记录为底部面板，滚动到中间时标题行仍固定在顶部；提示与标记不超出屏幕', async () => {
  const { page, errors } = await open({ seen: 'oldest', width: 320, height: 420 })
  await page.waitForSelector('.lod-rev-notice')
  await page.click('.lod-rev-btn-top')
  await page.waitForSelector('.lod-rev-panel')
  await page.$$eval('.lod-rev-mode button', (b) => b.find((x) => x.textContent === '同时显示原文')?.click())
  const r = await page.$eval('.lod-rev-panel', (p) => {
    p.scrollTop = (p.scrollHeight - p.clientHeight) / 2
    const pr = p.getBoundingClientRect()
    const head = p.querySelector('.lod-panel-head').getBoundingClientRect()
    const out = [...p.querySelectorAll('button, p, span')].filter((x) => {
      const q = x.getBoundingClientRect()
      return q.width > 0 && (q.left < pr.left - 0.5 || q.right > pr.right + 0.5)
    })
    return { scrolls: p.scrollHeight > p.clientHeight, headGap: Math.abs(head.top - pr.top - p.clientTop), bottom: pr.bottom, left: pr.left, right: pr.right, out: out.length, h: innerHeight, w: innerWidth }
  })
  assert.ok(r.scrolls, '矮屏下面板应可滚动')
  assert.ok(r.headGap < 1, `滚动后标题行未固定在顶部：${JSON.stringify(r)}`)
  assert.ok(r.left >= 0 && r.right <= r.w && Math.abs(r.bottom - r.h) < 1, `面板未贴底或超出屏幕：${JSON.stringify(r)}`)
  assert.equal(r.out, 0, '面板内容超出面板')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)

  const notice = await page.$eval('.lod-rev-notice', (n) => [...n.children].every((c) => c.getBoundingClientRect().right <= innerWidth))
  assert.ok(notice, '提示中的按钮超出屏幕')
  // 左侧竖条在屏幕内
  const left = await page.$$eval('.lod-doc .lod-rev-mod, .lod-doc .lod-rev-old', (e) =>
    Math.min(...e.map((x) => x.getBoundingClientRect().left + parseFloat(getComputedStyle(x, '::before').left))),
  )
  assert.ok(left >= 0, `竖条位于屏幕外：${left}`)
  assert.deepEqual(errors, [])
  await page.close()
})
