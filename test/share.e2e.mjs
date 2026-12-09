// 分享与导出的网页测试：用无头浏览器打开 local-site/index.html（file://）。不调用 AI，不操作真实的鼠标和键盘。
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'
import { findBrowser } from './browser.mjs'

const base = pathToFileURL(path.resolve('.cache/fixture-data/local-site', 'index.html')).href
const VPN = '#/computer-networks/security/ipsec-vpn'
const ONLINE = 'https://example.github.io/learning/#/computer-networks/security/ipsec-vpn'

let browser
before(async () => {
  browser = await puppeteer.launch({ executablePath: findBrowser(), headless: true, args: process.env.CI ? ['--no-sandbox'] : [] })
})
after(async () => browser && browser.close())

async function open(hash, { width = 1440, height = 900 } = {}) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.setViewport({ width, height })
  await page.goto(base + hash, { waitUntil: 'load' })
  // 节的正文按需加载（app/content.js），等加载完成
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-share-btn')
  return { page, errors }
}
const until = (page, fn, arg) => page.waitForFunction(fn, { timeout: 5000 }, arg)

test('菜单：点击打开，按 Esc 或点击别处关闭；复制链接给出线上网址', async () => {
  const { page, errors } = await open(VPN)
  await page.click('.lod-share-btn')
  await page.waitForSelector('.lod-share-menu')
  assert.deepEqual(await page.$$eval('.lod-share-menu .lod-menu-label', (e) => e.map((x) => x.textContent)), ['复制链接', '导出为 Markdown', '打印或导出为 PDF'])
  await page.keyboard.press('Escape')
  await until(page, () => !document.querySelector('.lod-share-menu'))
  assert.ok(await page.evaluate(() => document.activeElement.classList.contains('lod-share-btn')), 'Esc 关闭后焦点回到按钮')
  // 打开时焦点落在第一项，上下键移动，到头后回到另一端
  await page.click('.lod-share-btn')
  await page.waitForSelector('.lod-share-menu')
  const focused = () => page.evaluate(() => document.activeElement.querySelector('.lod-menu-label')?.textContent)
  assert.equal(await focused(), '复制链接')
  await page.keyboard.press('ArrowDown')
  assert.equal(await focused(), '导出为 Markdown')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  assert.equal(await focused(), '打印或导出为 PDF')
  // 点击别处：节标题的左端（菜单在右上方，可能盖住标题中部）
  const tb = await (await page.$('.lod-sec-title')).boundingBox()
  await page.mouse.click(tb.x + 4, tb.y + tb.height / 2)
  await until(page, () => !document.querySelector('.lod-share-menu'))

  await page.click('.lod-share-btn')
  await page.click('.lod-share-menu button:first-child')
  await page.waitForSelector('.lod-toast')
  assert.equal(await page.$eval('.lod-toast', (e) => e.textContent), '已复制链接' + ONLINE)
  assert.deepEqual(errors, [])
  await page.close()
})

test('导出为 Markdown：下载本节文件，内容为本节正文；课程首页导出整门课程', async () => {
  const dir = path.resolve('.cache', 'e2e-downloads')
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const { page, errors } = await open(VPN)
  const cdp = await page.createCDPSession()
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir })
  const file = path.join(dir, '8.7 网络层安全：IPsec 和虚拟专用网.md')
  await page.click('.lod-share-btn')
  await page.click('.lod-share-menu button:nth-child(2)')
  for (let i = 0; i < 50 && !fs.existsSync(file); i++) await new Promise((r) => setTimeout(r, 100))
  const md = fs.readFileSync(file, 'utf8')
  assert.match(md, /^# 8\.7　网络层安全：IPsec 和虚拟专用网\n/)
  assert.match(md, /^## 8\.7\.1　/m)
  assert.ok(md.includes(ONLINE))

  await page.evaluate(() => (location.hash = '#/computer-networks'))
  await page.waitForSelector('.lod-course')
  await page.waitForSelector('.lod-top .lod-share-btn')
  await page.click('.lod-share-btn')
  // 课程首页没有「打印」：打印只针对当前页面上的一节
  assert.deepEqual(await page.$$eval('.lod-share-menu .lod-menu-label', (e) => e.map((x) => x.textContent)), ['复制链接', '导出为 Markdown'])
  await page.click('.lod-share-menu button:nth-child(2)')
  const whole = path.join(dir, '计算机网络.md')
  for (let i = 0; i < 50 && !fs.existsSync(whole); i++) await new Promise((r) => setTimeout(r, 100))
  const all = fs.readFileSync(whole, 'utf8')
  assert.match(all, /^### 8\.7　网络层安全/m)
  assert.match(all, /^### 1\.1　.*\n\n（本节尚未编写。）/m)
  assert.deepEqual(errors, [])
  await page.close()
})

test('打印：只保留正文，隐藏导航、顶栏按钮、学习状态标签；深色模式下也按浅色打印', async () => {
  const { page, errors } = await open(VPN)
  await page.waitForSelector('.lod-kp-chip')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await page.emulateMediaType('print')
  const sel = '.lod-top, .lod-sidebar, .lod-aside, .lod-kp-rail, .lod-pager'
  const shown = await page.$$eval(sel, (e) => e.filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.className))
  assert.deepEqual(shown, [])
  assert.ok((await page.$$(sel)).length > 5)
  assert.equal(await page.$eval('.lod-doc', (e) => getComputedStyle(e).display), 'block')
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)')
  assert.equal(await page.$eval('.lod-doc p', (e) => getComputedStyle(e).color), 'rgb(0, 0, 0)')
  assert.deepEqual(errors, [])
  await page.close()
})

test('窄屏（320 宽）：顶栏按钮都在屏幕内，菜单完整显示在屏幕内，无横向滚动', async () => {
  for (const hash of [VPN, '#/computer-networks']) {
    const { page, errors } = await open(hash, { width: 320, height: 640 })
    await page.click('.lod-share-btn')
    await page.waitForSelector('.lod-share-menu')
    const r = await page.evaluate(() => {
      const m = document.querySelector('.lod-share-menu').getBoundingClientRect()
      const b = document.querySelector('.lod-share-btn').getBoundingClientRect()
      const top = [...document.querySelectorAll('.lod-top button, .lod-top a')].filter((x) => x.offsetParent)
      const out = top.filter((x) => x.getBoundingClientRect().right > innerWidth || x.getBoundingClientRect().left < 0).map((x) => x.className)
      return { m: [m.left, m.right], b: [b.left, b.right], out, w: innerWidth, sw: document.documentElement.scrollWidth }
    })
    assert.ok(r.m[0] >= 0 && r.m[1] <= r.w, `${hash} 菜单超出屏幕：${JSON.stringify(r)}`)
    assert.ok(r.b[1] <= r.w, `${hash} 按钮超出屏幕`)
    assert.deepEqual(r.out, [], `${hash} 顶栏按钮超出屏幕`)
    assert.equal(r.sw, r.w, `${hash} 出现横向滚动`)
    assert.deepEqual(errors, [])
    await page.close()
  }
})
