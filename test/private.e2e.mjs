// 私密课程的网页测试：用虚构的示例数据（make-private-fixture.mjs）生成加密的线上版本，经本机临时的网页服务打开
// （与 GitHub Pages 一样放在子目录下），用无头浏览器检查解锁、记住、重新锁定。不调用 AI，不操作真实的鼠标和键盘。
import './zh.mjs'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import puppeteer from 'puppeteer-core'
import { launchOptions } from './browser.mjs'
import { makePrivateFixture, markersIn, PASSWORD } from './make-private-fixture.mjs'

const DATA = path.resolve('.cache/private-data')
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png' }
const SECTION = '#/zqx-dossier/zqx-tax/zqx-return'
let browser, server, base
let broken = null // 让某些请求失败，模拟网络故障

before(async () => {
  await makePrivateFixture(DATA)
  const env = { ...process.env, LOD_PRIVATE_PASSWORD: PASSWORD, CI: '' }
  const r = spawnSync(process.execPath, ['bin/lod.mjs', 'build', '--data', DATA], { env, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  server = http.createServer((q, s) => {
    const rel = decodeURIComponent(q.url.split('?')[0]).replace(/^\/learning\//, '') || 'index.html'
    const f = path.join(DATA, 'dist', rel)
    if (broken?.test(rel) || !fs.existsSync(f)) return s.writeHead(404).end()
    s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(fs.readFileSync(f))
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  base = `http://127.0.0.1:${server.address().port}/learning/`
  browser = await puppeteer.launch(launchOptions())
})
after(async () => {
  await browser?.close()
  server?.closeAllConnections()
  server?.close()
})

/** 一位新读者：独立的浏览器会话，存储互不相通 */
async function reader(size = {}) {
  const context = await browser.createBrowserContext()
  const open = async (hash = '#/', { width = 1280, height = 860, dark = false, settings } = size) => {
    const page = await context.newPage()
    page.errors = []
    page.on('pageerror', (e) => page.errors.push(String(e)))
    await page.setViewport({ width, height })
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }])
    if (settings) await page.evaluateOnNewDocument((s) => localStorage.setItem('lod-settings', s), JSON.stringify(settings))
    await page.goto(base + hash, { waitUntil: 'load' })
    await page.waitForSelector('.lod-top')
    return page
  }
  return { open, close: () => context.close() }
}
/** 截图供人工查看：设置 LOD_SHOTS=<目录> 时保存 */
const SHOTS = process.env.LOD_SHOTS
const shot = (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
const text = (page, sel) => page.$eval(sel, (e) => e.innerText)
const bodyText = (page) => page.evaluate(() => document.body.innerText)
async function openDialog(page) {
  await page.click('.lod-lock-btn')
  await page.waitForSelector('.lod-lock-panel')
}
async function enter(page, password, { remember = false } = {}) {
  await openDialog(page)
  await page.type('#lod-lock-input', password)
  if (remember) await page.click('.lod-lock-remember')
  await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.keyboard.press('Enter')])
  await page.waitForSelector('.lod-top .lod-lock-btn')
}
const ready = (page) => page.waitForFunction(() => !document.querySelector('.lod-loading'))

test('未解锁：页面、标题、搜索中都没有私密内容，私密网址给出解锁入口', async () => {
  const r = await reader()
  const page = await r.open()
  assert.match(await bodyText(page), /园艺入门/)
  assert.match(await text(page, '.lod-locked'), /部分内容已加密/)
  assert.deepEqual(markersIn(await page.evaluate(() => document.documentElement.outerHTML + document.title)), [])
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some((e) => e.name.includes('/private/'))), false, '未解锁时不下载密文')
  for (const hash of ['#/footprint', '#/progress']) {
    await page.evaluate((h) => (location.hash = h), hash)
    await page.waitForFunction((h) => location.hash === h, {}, hash)
    await new Promise((x) => setTimeout(x, 200))
    assert.deepEqual(markersIn(await page.evaluate(() => document.body.innerHTML)), [], hash)
  }
  const secret = await r.open(SECTION)
  const t = await bodyText(secret)
  assert.match(t, /此页面可能属于已加密的内容/)
  assert.ok(!/ZQX/.test(t))
  await secret.click('.lod-missing .lod-locked .lod-btn')
  await secret.waitForSelector('.lod-lock-panel')
  assert.deepEqual([...page.errors, ...secret.errors], [])
  await r.close()
})

test('空密码与错误密码给出说明；键盘可完成全部操作；Esc 关闭后焦点回到按钮', async () => {
  const r = await reader()
  const page = await r.open()
  await page.focus('.lod-lock-btn')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.lod-lock-panel')
  const focused = () => page.evaluate(() => document.activeElement.id || document.activeElement.className)
  assert.equal(await focused(), 'lod-lock-input')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => /请输入密码/.test(document.getElementById('lod-lock-msg').innerText))
  await page.keyboard.type('not the right phrase')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => /密码不正确/.test(document.getElementById('lod-lock-msg').innerText), { timeout: 15000 })
  assert.equal(await page.$eval('#lod-lock-input', (e) => e.getAttribute('aria-invalid')), 'true')
  assert.equal(await page.evaluate(() => getSelection().toString().length || document.activeElement.selectionEnd - document.activeElement.selectionStart), 20, '出错后选中原密码，可直接重新输入')
  assert.equal(await page.evaluate(() => sessionStorage.length), 0)
  // 焦点在对话框内循环
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    assert.ok(await page.evaluate(() => !!document.activeElement.closest('.lod-lock-panel')))
  }
  // 「在此设备上记住」可用空格切换
  await page.focus('.lod-lock-remember')
  await page.keyboard.press('Space')
  assert.equal(await page.$eval('.lod-lock-remember', (e) => e.getAttribute('aria-checked')), 'true')
  assert.match(await text(page, '.lod-lock-note'), /公用设备/)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.lod-lock'))
  assert.match(await focused(), /lod-lock-btn/)
  assert.deepEqual(page.errors, [])
  await r.close()
})

test('解锁后：停留在原页面，正文、公式、修订记录、搜索、附件、演示、下载与普通课程一样可用', async () => {
  const r = await reader()
  const page = await r.open(SECTION)
  await enter(page, PASSWORD)
  await ready(page)
  assert.equal(await page.evaluate(() => location.hash), SECTION)
  assert.match(await bodyText(page), /正文ZQXbody/)
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.lod-prose mjx-container use, .lod-body mjx-container use, mjx-container use')].every((u) => document.querySelector(u.getAttribute('href') || u.getAttribute('xlink:href')))), true, '公式字形齐全')
  await page.waitForFunction(() => [...document.querySelectorAll('img[src^="blob:"]')].filter((i) => i.naturalWidth === 320).length >= 2, { timeout: 15000 })
  await page.evaluate(() => document.querySelector('iframe').scrollIntoView())
  await page.waitForFunction(() => document.querySelector('iframe').src.startsWith('blob:'))
  await page.waitForFunction(() => /演示内容ZQXdemobody/.test(document.querySelector('iframe').contentDocument?.body?.innerText || ''), { timeout: 15000 })
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('article a, main a')].some((a) => /ZQXfile/.test(a.textContent) && a.href.startsWith('blob:'))))
  assert.equal(await page.evaluate(() => document.querySelectorAll('[data-lod-src],[data-lod-href],[data-lod-view]').length), 0)
  // 修订记录：旧版本可对比
  await page.click('[aria-label^="修订记录"]')
  await page.waitForFunction(() => /ZQXhistory/.test(document.documentElement.innerHTML) || /12 月 1 日|2026-12-01/.test(document.body.innerText))
  await page.keyboard.press('Escape')
  // 搜索
  await page.keyboard.press('/')
  await page.waitForSelector('.lod-search-panel input, .lod-search input')
  await page.keyboard.type('ZQXbody')
  await page.waitForFunction(() => /ZQXsection/.test(document.querySelector('.lod-search')?.innerText || ''), { timeout: 15000 })
  await page.keyboard.press('Escape')
  for (const width of [320, 375, 480]) {
    await page.setViewport({ width, height: 700 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `解锁后的节页面在 ${width} 下不溢出`)
  }
  await page.setViewport({ width: 1280, height: 860 })
  // 目录中有私密标记，问题页可打开
  await page.evaluate(() => (location.hash = '#/'))
  await page.waitForFunction(() => /ZQXtitle/.test(document.body.innerText))
  assert.equal(await page.$$eval('.lod-private-tag', (e) => e.length), 1)
  assert.ok(await page.$eval('.lod-private-tag', (e) => e.getBoundingClientRect().width < e.parentElement.getBoundingClientRect().width * 0.6), '标记与内容同宽，不拉满整行')
  assert.equal(await page.$('.lod-locked'), null)
  await page.evaluate(() => (location.hash = '#/questions/zqx-question'))
  await page.waitForFunction(() => /综合解答ZQXsummary/.test(document.body.innerText))
  // 合并前的旧网址仍跳转
  await page.evaluate(() => (location.hash = '#/zqx-old-name/zqx-tax/zqx-notes'))
  await page.waitForFunction(() => location.hash === '#/zqx-dossier/zqx-tax/zqx-notes')
  assert.deepEqual(page.errors, [])
  await r.close()
})

test('未勾选记住：刷新仍为解锁，新开标签页须重新输入；存储中没有密码', async () => {
  const r = await reader()
  const page = await r.open()
  await enter(page, PASSWORD)
  await page.reload()
  await page.waitForFunction(() => /ZQXtitle/.test(document.body.innerText))
  assert.ok(!(await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }))).includes(PASSWORD))
  const other = await r.open()
  assert.match(await text(other, '.lod-locked'), /已加密/)
  assert.ok(!/ZQX/.test(await bodyText(other)))
  await r.close()
})

test('勾选记住：重新打开自动解锁，发布新版本（换盐）后仍有效；重新锁定后各标签页一并锁定', async () => {
  const r = await reader()
  const page = await r.open()
  await enter(page, PASSWORD, { remember: true })
  const other = await r.open()
  await other.waitForFunction(() => /ZQXtitle/.test(document.body.innerText))
  // 相同密码重新生成一次线上版本
  const build = spawnSync(process.execPath, ['bin/lod.mjs', 'build', '--data', DATA], { env: { ...process.env, LOD_PRIVATE_PASSWORD: PASSWORD, CI: 'true', GITHUB_EVENT_PATH: '' }, encoding: 'utf8' })
  assert.equal(build.status, 0, build.stdout + build.stderr)
  const third = await r.open()
  await third.waitForFunction(() => /ZQXtitle/.test(document.body.innerText), { timeout: 15000 })
  await openDialog(third)
  assert.match(await text(third, '.lod-lock-panel'), /已在此设备上记住/)
  await Promise.all([third.waitForNavigation({ waitUntil: 'load' }), third.click('.lod-lock-actions .lod-btn')])
  for (const p of [third, page, other]) {
    await p.waitForSelector('.lod-locked')
    assert.deepEqual(markersIn(await p.evaluate(() => document.documentElement.outerHTML)), [])
  }
  await third.reload()
  await third.waitForSelector('.lod-locked')
  await r.close()
})

test('密文加载失败：说明原因并可重试，公开内容照常可读', async () => {
  const r = await reader()
  const page = await r.open()
  await enter(page, PASSWORD)
  broken = /^private\//
  await page.reload()
  await page.waitForSelector('.lod-lock-panel [role="alert"]')
  assert.match(await text(page, '.lod-lock-panel'), /无法加载私密内容/)
  assert.match(await bodyText(page), /园艺入门/)
  broken = null
  await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.click('.lod-lock-actions .lod-btn')])
  await page.waitForFunction(() => /ZQXtitle/.test(document.body.innerText))
  await r.close()
})

test('各宽度下不溢出：顶栏、首页提示、对话框的各状态；矮窗口中对话框可滚动到底', async () => {
  const check = async (lang) => {
    for (const [width, height] of [[320, 568], [375, 700], [560, 700], [768, 600], [1280, 860], [700, 260]]) {
      const r = await reader({ width, height, settings: { lang } })
      const page = await r.open()
      const where = `${lang} ${width}×${height}`
      const over = () =>
        page.evaluate(() => {
          const out = []
          if (document.documentElement.scrollWidth > innerWidth) out.push('page ' + document.documentElement.scrollWidth)
          for (const e of document.querySelectorAll('.lod-top *, .lod-locked, .lod-locked *, .lod-lock-panel, .lod-lock-panel *')) {
            const b = e.getBoundingClientRect()
            if (b.width && (b.right > innerWidth + 0.5 || b.left < -0.5)) out.push(`${e.className} ${b.left}–${b.right}`)
            if (e.matches('.lod-btn, .lod-locked-text > span, .lod-lock-panel p, .lod-lock-remember') && e.scrollWidth > e.clientWidth + 1) out.push('clipped ' + e.className)
          }
          return out
        })
      await shot(page, `${lang}-${width}-home`)
      assert.deepEqual(await over(), [], where)
      await openDialog(page)
      await shot(page, `${lang}-${width}-dialog`)
      assert.deepEqual(await over(), [], where + ' dialog')
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.getElementById('lod-lock-msg').innerText.trim())
      await shot(page, `${lang}-${width}-error`)
      assert.deepEqual(await over(), [], where + ' error')
      await page.evaluate(() => document.querySelector('.lod-lock').scrollTo(0, 9999))
      const btn = await page.$eval('.lod-lock-actions .lod-btn', (e) => e.getBoundingClientRect().bottom)
      assert.ok(btn <= height, `${where} 解锁按钮可滚动到可见范围：${btn}`)
      assert.ok((await page.$eval('#lod-lock-input', (e) => parseFloat(getComputedStyle(e).fontSize))) >= 16)
      await page.evaluate((h) => (location.hash = h), '#/garden/soil/water')
      await page.keyboard.press('Escape')
      await page.waitForFunction(() => /when-to-water/.test(document.body.innerHTML))
      await shot(page, `${lang}-${width}-section`)
      assert.deepEqual(await over(), [], where + ' section')
      assert.ok(await page.$eval('.lod-lock-btn', (e) => e.getBoundingClientRect().width > 0), where + ' 节页面也能解锁')
      await r.close()
    }
  }
  await Promise.all(['zh', 'en'].map(check))
})
