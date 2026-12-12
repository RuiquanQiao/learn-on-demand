// 问题页（综合解答）与多级小标题的网页测试：用无头浏览器打开 local-site/index.html（file://）。
// 运行：npm run test:local（先构建）。不调用 AI，不操作真实的鼠标和键盘。
// 示例数据：questions/ipsec-tunnel-capture.md 回答「隧道模式下……」这个提问，组成解答的两节为 8.2（前置知识，step 1）与 8.7（解答，step 2）。
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'
import { launchOptions } from './browser.mjs'

const base = pathToFileURL(path.resolve('.cache/fixture-data/local-site', 'index.html')).href
const QPAGE = '#/questions/ipsec-tunnel-capture'

let browser
before(async () => {
  browser = await puppeteer.launch(launchOptions())
})
after(async () => browser && browser.close())

async function open(hash, { width = 1280, height = 900, dark = false } = {}) {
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
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'load' })
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  return { page, errors }
}
const until = (page, fn, arg) => page.waitForFunction(fn, { timeout: 3000 }, arg)
const overflow = (page) =>
  page.evaluate(() => {
    const w = document.documentElement.clientWidth
    return [...document.querySelectorAll('.lod-main *, .lod-subbar *')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.right > w + 1
      })
      .map((el) => el.className || el.tagName)
  })

test('问题页：标题、提问原话、正文、知识点状态按钮与按学习顺序列出的学习路径', async () => {
  const { page, errors } = await open(QPAGE)
  await page.waitForSelector('.lod-qpage .lod-doc')
  const info = await page.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('.lod-qpage h1').textContent,
    crumb: document.querySelector('.lod-qpage .lod-crumb').textContent,
    ask: document.querySelector('.lod-qpage-ask blockquote').textContent,
    when: document.querySelector('.lod-qpage-ask figcaption').textContent,
    chips: document.querySelectorAll('.lod-kp-rail .lod-kp-chip').length,
    roles: [...document.querySelectorAll('.lod-qpage .lod-qt-path .lod-qt-role')].map((e) => e.textContent),
    links: [...document.querySelectorAll('.lod-qpage .lod-qt-path a')].map((a) => a.getAttribute('href')),
    note: document.querySelector('.lod-qpage-note').textContent,
  }))
  assert.equal(info.title, '隧道模式下两层 IP 首部的来源与 ESP 载荷不可读的原因 | 按需学习')
  assert.equal(info.h1, '隧道模式下两层 IP 首部的来源与 ESP 载荷不可读的原因')
  assert.match(info.crumb, /学习足迹.*综合解答/)
  assert.match(info.ask, /^隧道模式下外层 IP 首部/)
  assert.equal(info.when, '2026 年 12 月 6 日的提问')
  assert.equal(info.chips, 2, '两个二级小标题各一个状态按钮')
  assert.deepEqual(info.roles, ['前置知识', '解答'])
  assert.deepEqual(info.links, ['#/computer-networks/security/cryptography', '#/computer-networks/security/ipsec-vpn#ipsec-overview'])
  assert.match(info.note, /此提问尚未开始，已学会 0\/7 个知识点/)

  // 标为已学会：记录键为 questions:<知识点 ID>，学习路径上方的进度随之更新
  await page.click('.lod-kp-sec[data-kp="tunnel-capture-answer"] .lod-kp-chip')
  await until(page, () => document.querySelector('.lod-menu'))
  await page.evaluate(() => [...document.querySelectorAll('.lod-menu [role^="menuitem"]')].find((e) => e.textContent.trim() === '已学会').click())
  await until(page, () => document.querySelector('.lod-qpage-note').textContent.includes('学习中，已学会 1/7'))
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('lod-progress')).points['questions:tunnel-capture-answer'].s), 'learned')
  assert.deepEqual(errors, [])
  await page.close()
})

test('学习足迹：有问题页的提问，综合解答排在学习路径最前；节末的提问记录给出综合解答的入口', async () => {
  const { page, errors } = await open('#/footprint')
  await page.waitForSelector('.lod-qt-item')
  const item = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.lod-qt-item')].find((e) => e.querySelector('.lod-qt-q').textContent.startsWith('隧道模式'))
    return { roles: [...el.querySelectorAll('.lod-qt-role')].map((r) => r.textContent), links: [...el.querySelectorAll('.lod-qt-path a')].map((a) => a.getAttribute('href')) }
  })
  assert.deepEqual(item.roles, ['综合解答', '前置知识', '解答'])
  assert.equal(item.links[0], QPAGE)
  await page.goto(base + '#/computer-networks/security/ipsec-vpn', { waitUntil: 'load' })
  await until(page, () => document.querySelector('.lod-qpage-link'))
  const link = await page.$eval('.lod-qpage-link', (a) => [a.getAttribute('href'), a.textContent])
  assert.deepEqual(link, [QPAGE, '综合解答：隧道模式下两层 IP 首部的来源与 ESP 载荷不可读的原因'])
  assert.deepEqual(errors, [])
  await page.close()
})

test('多级小标题：三级编号 1.1，四级及以下不编号；本节目录中四级及以下只在正在读的知识点之下展开', async () => {
  const { page, errors } = await open(QPAGE)
  await page.waitForSelector('.lod-aside .lod-outline-list')
  const nums = await page.$$eval('.lod-doc :is(h2, h3, h4, h5)', (hs) => hs.map((h) => [h.tagName, h.querySelector('.lod-hnum')?.textContent || '']))
  assert.deepEqual(nums, [['H2', '1'], ['H3', '1.1'], ['H4', ''], ['H5', ''], ['H3', '1.2'], ['H2', '2']])
  const shown = () => page.$$eval('.lod-aside .lod-outline-list li', (ls) => ls.map((l) => l.className))
  assert.deepEqual(await shown(), ['lod-outline-l2', 'lod-outline-l3', 'lod-outline-l4', 'lod-outline-l5', 'lod-outline-l3', 'lod-outline-l2'])
  // 读到第二个知识点时，第一个知识点下的四级、五级小标题收起
  await page.evaluate(() => {
    document.body.style.paddingBottom = '2000px'
    document.getElementById('tunnel-capture-why-parts').scrollIntoView()
  })
  await until(page, () => document.querySelectorAll('.lod-aside .lod-outline-list li').length === 4)
  assert.deepEqual(await shown(), ['lod-outline-l2', 'lod-outline-l3', 'lod-outline-l3', 'lod-outline-l2'])
  // 直接打开五级小标题的链接时滚动到该处
  await page.goto(base + QPAGE + '#inner-address-example', { waitUntil: 'load' })
  await until(page, () => {
    const el = document.getElementById('inner-address-example')
    return el && el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().top < innerHeight / 2
  })
  assert.deepEqual(errors, [])
  await page.close()
})

test('问题页：窄屏与深色下不横向溢出，本节目录与状态按钮移到副栏；不存在的问题页显示未找到', async () => {
  for (const opts of [{ width: 1024, height: 800 }, { width: 375, height: 760 }, { width: 320, height: 640, dark: true }]) {
    const { page, errors } = await open(QPAGE, opts)
    await page.waitForSelector('.lod-qpage .lod-doc')
    await page.evaluate(() => document.querySelector('.lod-qt-path').scrollIntoView({ block: 'center' }))
    assert.deepEqual(await overflow(page), [], `宽 ${opts.width}`)
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= opts.width, `宽 ${opts.width} 横向滚动`)
    assert.equal(await page.$eval('.lod-subbar', (e) => getComputedStyle(e).display), 'flex', `宽 ${opts.width} 副栏`)
    assert.ok(await page.$('.lod-outline-dd-btn'), `宽 ${opts.width} 副栏中的本节目录`)
    assert.equal(await page.$('.lod-drawer-btn'), null, '问题页不属于课程，没有课程目录按钮')
    // 副栏中的本节目录展开后不超出屏幕
    await page.click('.lod-outline-dd-btn')
    await until(page, () => document.querySelector('.lod-outline-dd-panel'))
    const r = await page.$eval('.lod-outline-dd-panel', (e) => e.getBoundingClientRect().toJSON())
    assert.ok(r.left >= 0 && r.right <= opts.width + 1, `宽 ${opts.width} 目录面板 ${JSON.stringify(r)}`)
    assert.deepEqual(errors, [])
    await page.close()
  }
  const { page, errors } = await open('#/questions/not-here')
  assert.equal(await page.$eval('.lod-missing h1', (h) => h.textContent), '未找到此页面')
  assert.deepEqual(errors, [])
  await page.close()
})
