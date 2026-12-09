// 图片与原始手稿的端到端测试：在双击打开的 local-site/index.html（file://）中检查图片能加载、
// 查看器的打开、切换、实际大小、关闭与焦点，以及窄屏、深色、滚动到中间、打印时的表现。
// 运行：npm run test:local（先构建）。不操作真实的鼠标和键盘。
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'
import { launchOptions } from './browser.mjs'

const site = path.resolve('.cache/fixture-data/local-site')
const base = pathToFileURL(path.join(site, 'index.html')).href
const VPN = '#/computer-networks/security/ipsec-vpn'

let browser
before(async () => {
  assert.ok(fs.existsSync(path.join(site, 'index.html')), '请先运行 npm run build')
  browser = await puppeteer.launch(launchOptions())
})
after(async () => browser && browser.close())

async function open(hash = VPN, { width = 1440, height = 900, dark = false } = {}) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.emulateMediaFeatures([
    { name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' },
    { name: 'prefers-reduced-motion', value: 'reduce' },
  ])
  await page.setViewport({ width, height })
  await page.goto(base + hash, { waitUntil: 'load' })
  // 节的正文按需加载（app/content.js），等加载完成
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-scan', { timeout: 5000 })
  return { page, errors }
}
const until = (page, fn, arg) => page.waitForFunction(fn, { timeout: 3000 }, arg)
const allLoaded = (page) =>
  until(page, () => [...document.querySelectorAll('.lod-doc img, .lod-viewer img')].every((i) => i.complete && i.naturalWidth > 0))

/** 打开第 n 个原始手稿入口（从 0 起） */
async function openScan(page, n = 0) {
  await page.evaluate((n) => {
    const b = document.querySelectorAll('.lod-scan')[n]
    b.scrollIntoView({ block: 'center' })
    b.click()
  }, n)
  await page.waitForSelector('.lod-viewer')
  await until(page, () => document.querySelector('.lod-viewer img')?.complete)
}
const viewerState = (page) =>
  page.evaluate(() => {
    const v = document.querySelector('.lod-viewer')
    if (!v) return null
    const img = v.querySelector('img')
    return {
      src: img.getAttribute('src'),
      cap: v.querySelector('.lod-viewer-cap').textContent,
      count: v.querySelector('.lod-viewer-count')?.textContent,
      focus: document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent,
    }
  })

test('图片与手稿缩略图在 file:// 下能加载；图片带图注与出处；页面中没有 title 提示', async () => {
  const { page, errors } = await open()
  await page.evaluate(() => document.querySelectorAll('.lod-doc img').forEach((i) => (i.loading = 'eager')))
  await allLoaded(page)
  const info = await page.evaluate(() => ({
    imgs: document.querySelectorAll('.lod-doc img').length,
    scans: document.querySelectorAll('.lod-scan').length,
    credit: document.querySelector('.lod-figure .lod-credit')?.textContent,
    titles: document.querySelectorAll('.lod-doc [title]:not(iframe)').length,
  }))
  assert.deepEqual(info, { imgs: 3, scans: 2, credit: '示例图片，由测试脚本生成，仅用于测试', titles: 0 })
  assert.deepEqual(errors, [])
  await page.close()
})

test('查看器：打开后焦点在关闭按钮，左右键切换并循环，Esc 关闭后焦点回到入口，页面滚动恢复', async () => {
  const { page, errors } = await open()
  // 用模拟的鼠标点击打开（不是脚本 click），才能检查「点击后不自动弹出提示」
  await page.evaluate(() => document.querySelector('.lod-scan').scrollIntoView({ block: 'center' }))
  await page.click('.lod-scan')
  await page.waitForSelector('.lod-viewer')
  let s = await viewerState(page)
  assert.equal(s.src, 'scans/computer-networks-ipsec-vpn-2026-12-07-1.jpg')
  assert.equal(s.cap, '原始手稿　ESP 首部字段的手推草稿　2026-12-07')
  assert.equal(s.count, '2 / 3') // 同一节的图片与手稿为一组：实物照片、手稿 1、手稿 2
  assert.equal(s.focus, '关闭')
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflow), 'hidden')
  await new Promise((r) => setTimeout(r, 100))
  assert.equal(await page.$('.lod-tip'), null, '点击打开查看器后，不应自动弹出关闭按钮的提示')
  await page.keyboard.press('Tab')
  await page.keyboard.down('Shift')
  await page.keyboard.press('Tab')
  await page.keyboard.up('Shift')
  await page.waitForSelector('.lod-tip') // 用键盘移到关闭按钮上时显示提示

  await page.keyboard.press('ArrowRight')
  assert.equal((await viewerState(page)).count, '3 / 3')
  await page.keyboard.press('ArrowRight')
  s = await viewerState(page)
  assert.equal(s.count, '1 / 3')
  assert.equal(s.src, 'images/computer-networks-router.jpg')
  await page.keyboard.press('ArrowLeft')
  assert.equal((await viewerState(page)).count, '3 / 3')

  await page.keyboard.press('Escape')
  assert.equal(await viewerState(page), null)
  const back = await page.evaluate(() => ({
    focus: document.activeElement?.classList.contains('lod-scan'),
    overflow: document.documentElement.style.overflow,
  }))
  assert.deepEqual(back, { focus: true, overflow: '' })
  assert.deepEqual(errors, [])
  await page.close()
})

test('查看器：Tab 焦点留在查看器内；点击背景关闭，点击图片不关闭', async () => {
  const { page } = await open()
  await openScan(page, 1)
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab')
    assert.ok(await page.evaluate(() => !!document.activeElement.closest('.lod-viewer')), `第 ${i + 1} 次 Tab 后焦点离开了查看器`)
  }
  await page.click('.lod-viewer-stage img')
  assert.ok(await viewerState(page), '点击图片不应关闭查看器')
  // 点击舞台空白处（图片左侧）
  const box = await page.evaluate(() => {
    const r = document.querySelector('.lod-viewer-stage').getBoundingClientRect()
    return { x: r.left + 20, y: r.top + r.height / 2 }
  })
  await page.evaluate(() => document.querySelector('.lod-viewer-stage').classList.contains('is-actual') && document.querySelector('.lod-viewer-btn').click())
  await page.mouse.click(box.x, box.y)
  assert.equal(await viewerState(page), null)
  await page.close()
})

test('查看器：适应窗口时整张图在可见区域内；实际大小时可滚动查看，按钮文字随之切换', async () => {
  const { page } = await open(VPN, { width: 1280, height: 800 })
  await openScan(page, 1) // 1700×1200 的横向手稿
  const fit = await page.evaluate(() => {
    const r = document.querySelector('.lod-viewer-stage img').getBoundingClientRect()
    return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, w: r.width }
  })
  assert.ok(fit.inside, '适应窗口时图片超出了视口')
  assert.ok(fit.w < 1700)

  await page.evaluate(() => [...document.querySelectorAll('.lod-viewer-btn')].find((b) => b.textContent === '实际大小').click())
  const actual = await page.evaluate(() => {
    const st = document.querySelector('.lod-viewer-stage')
    return {
      w: st.querySelector('img').getBoundingClientRect().width,
      scroll: st.scrollWidth > st.clientWidth && st.scrollHeight > st.clientHeight,
      label: [...document.querySelectorAll('.lod-viewer-btn')].some((b) => b.textContent === '适应窗口'),
      pressed: document.querySelector('.lod-viewer-btn[aria-pressed]').getAttribute('aria-pressed'),
    }
  })
  assert.deepEqual(actual, { w: 1700, scroll: true, label: true, pressed: 'true' })
  // 切换到另一张时回到适应窗口
  await page.keyboard.press('ArrowLeft')
  assert.equal(await page.evaluate(() => document.querySelector('.lod-viewer-stage').classList.contains('is-actual')), false)
  await page.close()
})

test('页面滚动到中间时打开查看器，查看器铺满视口', async () => {
  const { page } = await open()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2))
  await page.evaluate(() => document.querySelectorAll('.lod-scan')[0].click())
  await page.waitForSelector('.lod-viewer')
  const r = await page.evaluate(() => {
    const b = document.querySelector('.lod-viewer').getBoundingClientRect()
    return [b.top, b.left, b.width === innerWidth, b.height === innerHeight]
  })
  assert.deepEqual(r, [0, 0, true, true])
  await page.close()
})

test('窄屏：手稿入口与超长说明不超出正文；查看器顶栏不超出屏幕，切换按钮不压住图片', async () => {
  const { page, errors } = await open(VPN, { width: 360, height: 700 })
  const row = await page.evaluate(() => {
    const doc = document.querySelector('.lod-doc').getBoundingClientRect()
    const bad = [...document.querySelectorAll('.lod-scan')].filter((b) => {
      const r = b.getBoundingClientRect()
      return r.left < doc.left - 0.5 || r.right > doc.right + 0.5
    }).length
    return { bad, hscroll: document.documentElement.scrollWidth > innerWidth }
  })
  assert.deepEqual(row, { bad: 0, hscroll: false })

  await openScan(page, 1) // 说明超长的那一张
  const v = await page.evaluate(() => {
    const out = [...document.querySelectorAll('.lod-viewer-bar > *')].filter((e) => {
      const r = e.getBoundingClientRect()
      return r.left < 0 || r.right > innerWidth
    }).length
    const img = document.querySelector('.lod-viewer-stage img').getBoundingClientRect()
    const nav = document.querySelector('.lod-viewer-nav').getBoundingClientRect()
    const cap = document.querySelector('.lod-viewer-cap').getBoundingClientRect()
    return { out, navBelowImage: nav.top >= img.bottom - 0.5, capLines: Math.round(cap.height / 21) }
  })
  assert.deepEqual(v, { out: 0, navBelowImage: true, capLines: 2 })
  assert.deepEqual(errors, [])
  await page.close()
})

test('窄屏：表格中有不能断行的长路径时，其他列不被挤成每行一两个字', async () => {
  const { page } = await open(VPN, { width: 360, height: 700 })
  const r = await page.evaluate(() => {
    const t = [...document.querySelectorAll('.lod-doc table')].find((t) => t.textContent.includes('settings.json'))
    const fs = parseFloat(getComputedStyle(t).fontSize)
    const narrowest = Math.min(...[...t.querySelectorAll('td, th')].map((c) => c.getBoundingClientRect().width))
    return { chars: narrowest / fs, hscroll: document.documentElement.scrollWidth > innerWidth }
  })
  assert.ok(r.chars >= 4, `最窄的单元格只容得下 ${r.chars.toFixed(1)} 个字`)
  assert.equal(r.hscroll, false, '表格不应撑出整页的横向滚动')
  // 窄屏正文左对齐：两端对齐会把含长数字、英文的行拉出很大的字间空隙
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.lod-doc p')).textAlign), 'left')
  await page.close()
})

test('深色模式下手稿入口可见；打印时不显示手稿入口与查看器', async () => {
  const { page } = await open(VPN, { dark: true })
  const dark = await page.evaluate(() => {
    const s = getComputedStyle(document.querySelector('.lod-scan'))
    return { bg: s.backgroundColor, color: s.color }
  })
  assert.notEqual(dark.bg, dark.color)
  assert.notEqual(dark.bg, 'rgb(255, 255, 255)')
  await page.emulateMediaType('print')
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.lod-scan-row')).display), 'none')
  await page.close()
})
