// 分部（章的 part）与课程改名、合并（课程的 formerly）的网页测试。
// 在示例数据之外另建一个数据目录 .cache/parts-data：加一门由 job-search 合并而成、分为三部的课程 job-guide，
// 单独构建后用无头浏览器打开 local-site/index.html（file://）。不调用 AI，不操作真实的鼠标和键盘。
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'
import { launchOptions } from './browser.mjs'

const DATA = path.resolve('.cache/parts-data')
const base = pathToFileURL(path.join(DATA, 'local-site', 'index.html')).href
const LONG = '第三部分 · 行业与雇主：从世界五百强出发研究上下游产业链与代表性企业的招聘渠道 Supercalifragilisticexpialidociousindustrylandscapeemployers'
const PARTS = ['第一部分 · 方法', '第二部分 · 岗位', LONG]

function makeData() {
  fs.rmSync(DATA, { recursive: true, force: true })
  fs.cpSync(path.resolve('test/fixtures/data'), DATA, { recursive: true })
  const files = {
    'index.md': '---\ntitle: 求职指南\ndescription: 由两门求职课程合并而成，分为三部。\nformerly: [job-search, industry-landscape]\n---\n',
    'methods/index.md': `---\ntitle: 求职方法\norder: 1\npart: "${PARTS[0]}"\n---\n`,
    'methods/resume.md': '---\ntitle: 简历\norder: 1\nstatus: stub\n---\n',
    'interviews/index.md': `---\ntitle: 面试\norder: 2\npart: "${PARTS[0]}"\n---\n`,
    'interviews/rounds.md': '---\ntitle: 面试轮次\norder: 1\nstatus: stub\n---\n',
    'fde/index.md': `---\ntitle: 前沿部署工程师\norder: 3\npart: "${PARTS[1]}"\n---\n`,
    'fde/role.md': '---\ntitle: 岗位定义\norder: 1\nstatus: written\n---\n\n## 岗位定义 {#fde-role}\n\n前沿部署工程师驻在客户现场交付软件。\n\n## 与实施工程师的区别 {#fde-vs-impl}\n\n正文。\n',
    'fde/markup.md': '---\ntitle: 标题中的特殊字符\norder: 2\nstatus: written\n---\n\n## Why "attack move" & kiting {#fde-quotes}\n\n正文。\n\n## 标签 `<script>` 与 `<!--` {#fde-tags}\n\n正文。\n',
    'banks/index.md': `---\ntitle: 银行\norder: 4\npart: "${LONG}"\n---\n`,
    'banks/overview.md': '---\ntitle: 概况\norder: 1\nstatus: stub\n---\n',
  }
  for (const [rel, text] of Object.entries(files)) {
    const f = path.join(DATA, 'courses', 'job-guide', rel)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, text)
  }
  // 节有两个版本，修订记录（与已读版本 lod-seen）才会出现
  const git = (...args) => execFileSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: DATA, stdio: 'ignore' })
  const role = path.join(DATA, 'courses', 'job-guide', 'fde', 'role.md')
  const final = fs.readFileSync(role, 'utf8')
  fs.writeFileSync(role, final.replace('正文。', '第一版正文。'))
  git('init', '-q', '-b', 'main')
  git('add', '-A')
  git('commit', '-qm', 'v1')
  fs.writeFileSync(role, final)
  git('commit', '-qam', 'v2')
  execFileSync(process.execPath, ['bin/lod.mjs', 'build', '--data', DATA], { stdio: ['ignore', 'ignore', 'pipe'] })
}

let browser
before(async () => {
  makeData()
  browser = await puppeteer.launch(launchOptions())
})
after(async () => browser && browser.close())

async function open(hash, { width = 1440, height = 900, dark = false, storage = null } = {}) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }])
  await page.setViewport({ width, height })
  if (storage) {
    // 先打开首页写入浏览器存储，再打开要测的页面
    await page.goto(base + '#/', { waitUntil: 'load' })
    await page.evaluate((s) => {
      localStorage.clear()
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v))
    }, storage)
    await page.goto('about:blank')
  }
  await page.goto(base + hash, { waitUntil: 'load' })
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  return { page, errors }
}
const until = (page, fn, arg) => page.waitForFunction(fn, { timeout: 3000 }, arg)

/** 部名在目录与侧栏中的位置与尺寸：是否超出所在容器、是否横向溢出 */
const measure = (page) =>
  page.evaluate(() => {
    const box = (sel, inside) =>
      [...document.querySelectorAll(sel)].map((e) => {
        const r = e.getBoundingClientRect()
        const c = e.closest(inside).getBoundingClientRect()
        return { text: e.textContent, next: e.nextElementSibling?.textContent || '', h: r.height, over: r.right - c.right > 0.5 || r.left < c.left - 0.5, sw: e.scrollWidth - e.clientWidth }
      })
    return {
      toc: box('.lod-toc-part', '.lod-toc'),
      sb: box('.lod-sb-part', '.lod-sidebar'),
      docOver: document.documentElement.scrollWidth - innerWidth,
      sbOver: (() => {
        const s = document.querySelector('.lod-sidebar')
        return s ? s.scrollWidth - s.clientWidth : 0
      })(),
    }
  })

test('课程目录与侧栏：每一部的第一章之前显示部名，章号跨部连续；长部名换行不溢出', async () => {
  const { page, errors } = await open('#/job-guide')
  const m = await measure(page)
  assert.deepEqual(m.toc.map((x) => x.text), PARTS)
  assert.deepEqual(m.sb.map((x) => x.text), PARTS)
  // 部名之后紧接这一部的第一章
  assert.match(m.toc[0].next, /^1求职方法/)
  assert.match(m.toc[1].next, /^3前沿部署工程师/)
  assert.match(m.toc[2].next, /^4银行/)
  assert.match(m.sb[2].next, /4银行/)
  assert.deepEqual(await page.$$eval('.lod-toc-row.is-chapter .lod-toc-num', (e) => e.map((x) => x.textContent)), ['1', '2', '3', '4'])
  for (const x of [...m.toc, ...m.sb]) {
    assert.equal(x.over, false, `部名「${x.text.slice(0, 8)}」超出容器`)
    assert.ok(x.sw <= 0, `部名「${x.text.slice(0, 8)}」横向溢出 ${x.sw} 像素`)
  }
  assert.ok(m.toc[2].h > m.toc[0].h * 1.5, '长部名应折行')
  assert.ok(m.sb[2].h > m.sb[0].h * 1.5, '侧栏中的长部名应折行')
  assert.equal(m.docOver <= 0 && m.sbOver <= 0, true, '页面与侧栏不应横向滚动')
  // 部名的字号大于章名（目录），在侧栏中小于章名
  const fs = await page.evaluate(() => {
    const px = (sel) => parseFloat(getComputedStyle(document.querySelector(sel)).fontSize)
    return { tocPart: px('.lod-toc-part'), tocChapter: px('.lod-toc-row.is-chapter'), sbPart: px('.lod-sb-part'), sbChapter: px('.lod-sb-chlink') }
  })
  assert.ok(fs.tocPart > fs.tocChapter && fs.sbPart < fs.sbChapter, JSON.stringify(fs))
  assert.deepEqual(errors, [])
  await page.close()
})

test('小标题含引号、&、尖括号：本节目录、窄屏目录与学习概况都显示原字符，不当作标签执行', async () => {
  const want = ['Why "attack move" & kiting', '标签 <script> 与 <!--']
  for (const width of [1440, 390]) {
    const { page, errors } = await open('#/job-guide/fde/markup', { width, storage: { 'lod-progress': { v: 1, points: { 'job-guide:fde-quotes': { s: 'learning', t: '2026-12-23T10:00:00.000Z' }, 'job-guide:fde-tags': { s: 'learning', t: '2026-12-23T10:00:00.000Z' } }, log: [] } } })
    if (width === 390) await page.click('.lod-outline-dd-btn')
    const sel = width === 390 ? '.lod-outline-dd-panel .lod-outline-text' : '.lod-aside .lod-outline-text'
    assert.deepEqual(await page.$$eval(sel, (e) => e.map((x) => x.textContent)), want, `宽 ${width}`)
    assert.equal(await page.$$eval('.lod-doc script', (e) => e.length), 0)
    await page.close()
    assert.deepEqual(errors, [])
  }
  const { page, errors } = await open('#/progress')
  const text = await page.evaluate(() => document.body.innerText)
  for (const t of want) assert.ok(text.includes(t), `学习概况缺少「${t}」`)
  assert.ok(!/&(quot|amp|lt|gt);/.test(text))
  assert.deepEqual(errors, [])
  await page.close()
})

test('没有分部的课程：目录与侧栏中没有部名', async () => {
  const { page } = await open('#/computer-networks')
  assert.equal(await page.$$eval('.lod-toc-part, .lod-sb-part', (e) => e.length), 0)
  assert.ok((await page.$$eval('.lod-toc-group', (e) => e.length)) > 0)
  await page.close()
})

test('窄屏 375 与深色：部名换行不溢出，文字与背景有足够对比；目录抽屉中同样显示部名', async () => {
  const { page, errors } = await open('#/job-guide', { width: 375, height: 812, dark: true })
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), true)
  let m = await measure(page)
  assert.equal(m.toc.length, 3)
  assert.ok(m.docOver <= 0, `页面横向可滚动 ${m.docOver} 像素`)
  for (const x of m.toc) assert.equal(x.over, false)
  // 深色下部名颜色与背景颜色不同（不是继承了浅色的墨色）
  const colors = await page.evaluate(() => {
    const lum = (c) => {
      const [r, g, b] = c.match(/[\d.]+/g).map(Number)
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const bg = getComputedStyle(document.body).backgroundColor
    return { part: lum(getComputedStyle(document.querySelector('.lod-toc-part')).color), bg: lum(bg) }
  })
  assert.ok(colors.part - colors.bg > 100, JSON.stringify(colors))
  await page.click('.lod-drawer-btn')
  await until(page, () => document.querySelector('.lod-sidebar').getBoundingClientRect().left >= 0)
  m = await measure(page)
  assert.equal(m.sb.length, 3)
  for (const x of m.sb) assert.equal(x.over, false, `抽屉中的部名「${x.text.slice(0, 8)}」超出`)
  assert.ok(m.sbOver <= 0)
  assert.deepEqual(errors, [])
  await page.close()
})

test('旧网址跳转：#/job-search/… 换成 #/job-guide/… 的同一页面与小标题，不多出历史记录', async () => {
  // 对照：直接打开新网址时的历史记录条数
  const ctl = await open('#/job-guide/fde/role#fde-vs-impl')
  const expected = await ctl.page.evaluate(() => history.length)
  await ctl.page.close()
  const { page, errors } = await open('#/job-search/fde/role#fde-vs-impl')
  await until(page, () => location.hash === '#/job-guide/fde/role#fde-vs-impl')
  assert.equal(await page.evaluate(() => history.length), expected, '跳转应替换当前记录，不多出一条')
  // 跳到了旧网址中的小标题
  await until(page, () => {
    const r = document.getElementById('fde-vs-impl')?.getBoundingClientRect()
    return r && r.top >= 0 && r.bottom <= innerHeight
  })
  assert.equal(await page.$eval('.lod-sec-title', (e) => e.textContent), '3.1岗位定义')
  // 打开页面后再输入旧网址
  await page.evaluate(() => (location.hash = '#/industry-landscape/banks'))
  await until(page, () => location.hash === '#/job-guide/banks')
  await until(page, () => document.title.startsWith('第 4 章 银行'))
  assert.deepEqual(errors, [])
  await page.close()
})

test('学习记录与已读版本：旧课程名的键在打开网页时改为新课程名并写回', async () => {
  const progress = {
    v: 1,
    points: {
      'job-search:fde-role': { s: 'learned', t: '2026-12-20T10:00:00.000Z' },
      'industry-landscape:§banks/overview': { s: 'known', t: '2026-12-20T11:00:00.000Z' },
      'computer-networks:vpn-goals': { s: 'learning', t: '2026-12-20T12:00:00.000Z' },
    },
    log: [
      { k: 'job-search:fde-role', s: 'learned', t: '2026-12-20T10:00:00.000Z' },
      { k: 'industry-landscape:§banks/overview', s: 'known', t: '2026-12-20T11:00:00.000Z' },
    ],
  }
  const { page, errors } = await open('#/job-guide', { storage: { 'lod-progress': progress, 'lod-seen': { 'job-search/fde/role': 'abcdef0123' } } })
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lod-progress')))
  assert.deepEqual(Object.keys(stored.points).sort(), ['computer-networks:vpn-goals', 'job-guide:fde-role', 'job-guide:§banks/overview'])
  assert.deepEqual(stored.log.map((e) => e.k), ['job-guide:fde-role', 'job-guide:§banks/overview'])
  // 目录中的状态按新键显示
  const right = await page.$$eval('.lod-toc-row', (rows) => Object.fromEntries(rows.map((r) => [r.querySelector('.lod-toc-text').textContent, r.querySelector('.lod-toc-right').textContent])))
  assert.equal(right['概况'], '已掌握')
  // 已读版本在打开节时读取
  await page.evaluate(() => (location.hash = '#/job-guide/fde/role'))
  await page.waitForSelector('.lod-sec-title')
  const seen = await page.evaluate(() => JSON.parse(localStorage.getItem('lod-seen') || '{}'))
  assert.equal(seen['job-search/fde/role'], undefined)
  assert.ok(seen['job-guide/fde/role'], JSON.stringify(seen))
  assert.deepEqual(errors, [])
  await page.close()
})
