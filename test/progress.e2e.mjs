// 知识点学习状态的网页测试：用无头浏览器打开 local-site/index.html（file://）。
// 运行：npm run test:local（先构建）。不调用 AI，不操作真实的鼠标和键盘。
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'
import { launchOptions } from './browser.mjs'

const base = pathToFileURL(path.resolve('.cache/fixture-data/local-site', 'index.html')).href
const VPN = '#/computer-networks/security/ipsec-vpn'
const LEGACY = 'computer-networks/security/ipsec-vpn#虚拟专用网要解决的问题'

let browser
before(async () => {
  browser = await puppeteer.launch(launchOptions())
})
after(async () => browser && browser.close())

/** 打开页面；fresh 为真时先清空学习记录 */
async function open(hash, { width = 1440, height = 900, fresh = true } = {}) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
  await page.setViewport({ width, height })
  await page.goto(base + hash, { waitUntil: 'load' })
  // 节的正文按需加载（app/content.js），等加载完成
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  if (fresh) {
    await page.evaluate(() => localStorage.clear())
    await page.reload({ waitUntil: 'load' })
    // 节的正文按需加载（app/content.js），等加载完成
    await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  }
  await page.waitForSelector('.lod-top', { timeout: 5000 })
  return { page, errors }
}
const until = (page, fn, arg) => page.waitForFunction(fn, { timeout: 3000 }, arg)

/** 打开第 i 个知识点小标题上的状态菜单，选择 label 对应的一项 */
async function setStatus(page, i, label) {
  const chips = await page.$$('.lod-kp-chip')
  await chips[i].click()
  await page.waitForSelector('.lod-kp-chip-wrap .lod-menu')
  await page.$$eval(
    '.lod-kp-chip-wrap .lod-menu-item',
    (items, label) => items.find((x) => x.querySelector('.lod-menu-label').textContent === label).click(),
    label,
  )
  await until(page, () => !document.querySelector('.lod-kp-chip-wrap .lod-menu'))
}
const stateOf = (page, i) => page.$$eval('.lod-kp-sec', (e, i) => e[i].dataset.state ?? null, i)

test('知识点左侧的状态按钮：选择「已学会」后按钮、本节目录、课程横条同步更新并提示今日已学会数；可清除状态', async () => {
  const { page, errors } = await open(VPN)
  await page.waitForSelector('.lod-kp-chip')
  const n = await page.$$eval('.lod-kp-chip', (b) => b.length)
  assert.equal(n, await page.$$eval('.lod-doc h2[id]', (h) => h.length), '每个知识点有一个状态按钮')
  // 按钮在正文左侧的空白中，与小标题第一行对齐；不在小标题内，也不在知识点末尾
  const pos = await page.$$eval('.lod-kp-chip', (bs) => {
    const left = document.querySelector('.lod-doc').getBoundingClientRect().left
    return bs.map((b) => {
      const r = b.getBoundingClientRect()
      const h = b.closest('.lod-kp-sec').querySelector('h2').getBoundingClientRect()
      return { inH2: Boolean(b.closest('h2')), gap: left - r.right, dy: Math.abs(r.top + r.height / 2 - (h.top + Math.min(h.height, 34) / 2)) }
    })
  })
  assert.ok(pos.every((p) => !p.inH2 && p.gap >= 16 && p.dy <= 6), JSON.stringify(pos))
  assert.equal(await page.$$eval('.lod-kp-end, .lod-kp-sec .lod-link-btn', (e) => e.length), 0, '不用文字链接改状态')
  assert.equal(await page.$eval('.lod-kp-chip', (b) => b.textContent), '标注状态')

  await setStatus(page, 0, '已学会')
  await page.waitForSelector('.lod-toast')
  assert.match(await page.$eval('.lod-toast', (e) => e.textContent), /已学会 8\.7\.1.*今日已学会 1 个知识点/)
  assert.equal(await stateOf(page, 0), 'learned')
  assert.equal(await page.$eval('.lod-kp-chip', (b) => b.textContent), '已学会')
  assert.equal(await page.$eval('.lod-aside .lod-kp-dot', (d) => d.className), 'lod-kp-dot is-learned')
  assert.match(await page.$eval('.lod-band', (e) => e.textContent), /已学会 0 节，已编写 1 节，共 57 节/)

  // 菜单中当前状态带勾选；设了状态后才有「清除状态」
  await page.click('.lod-kp-chip')
  await page.waitForSelector('.lod-kp-chip-wrap .lod-menu')
  const checked = await page.$$eval('.lod-kp-chip-wrap [aria-checked="true"] .lod-menu-label', (e) => e.map((x) => x.textContent))
  assert.deepEqual(checked, ['已学会'])
  await page.keyboard.press('Escape')
  await setStatus(page, 0, '清除状态')
  assert.equal(await stateOf(page, 0), null)
  assert.equal(await page.$eval('.lod-kp-chip', (b) => b.textContent), '标注状态')
  assert.deepEqual(errors, [])
  await page.close()
})

test('滚动时状态按钮停在顶部、跟随当前知识点，知识点滚完时随之离开；左侧较窄时改为圆形按钮', async () => {
  const { page, errors } = await open(VPN)
  await page.waitForSelector('.lod-kp-chip')
  const top = await page.evaluate(() => document.querySelector('.lod-top').getBoundingClientRect().bottom)
  const at = (frac) =>
    page.evaluate((frac) => {
      const sec = document.querySelectorAll('.lod-kp-sec')[1]
      const r = sec.getBoundingClientRect()
      // 让第 2 个知识点的 frac 处位于屏幕顶部附近
      scrollBy(0, r.top + r.height * frac - 120)
      return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
    }, frac)
  const chipsInView = () =>
    page.$$eval('.lod-kp-chip', (bs) =>
      bs.map((b, i) => [i, b.getBoundingClientRect()]).filter(([, r]) => r.bottom > 0 && r.top < innerHeight).map(([i, r]) => ({ i, top: r.top, bottom: r.bottom })),
    )
  await at(0.5)
  let v = await chipsInView()
  assert.equal(v.length, 1, JSON.stringify(v))
  assert.equal(v[0].i, 1, '应显示第 2 个知识点的按钮')
  assert.ok(Math.abs(v[0].top - (top + 14)) <= 4, `按钮未停在顶栏下方：${JSON.stringify(v)} top=${top}`)
  // 滚到第 2 个知识点的末尾：按钮不超出这个知识点
  await page.evaluate(() => {
    const r = document.querySelectorAll('.lod-kp-sec')[1].getBoundingClientRect()
    scrollBy(0, r.bottom - 90)
    return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
  })
  const end = await page.evaluate(() => {
    const sec = document.querySelectorAll('.lod-kp-sec')[1]
    return { chip: sec.querySelector('.lod-kp-chip').getBoundingClientRect().bottom, sec: sec.getBoundingClientRect().bottom }
  })
  assert.ok(end.chip <= end.sec + 0.5, `按钮超出所在的知识点：${JSON.stringify(end)}`)

  // 1280 宽时左侧空白约 60 像素：圆形按钮，悬停或聚焦时用提示气泡显示状态
  await page.setViewport({ width: 1280, height: 800 })
  await until(page, () => document.documentElement.dataset.kpMode === 'icon')
  const icon = await page.$eval('.lod-kp-chip', (b) => ({ w: b.getBoundingClientRect().width, tip: b.dataset.tip, gap: document.querySelector('.lod-doc').getBoundingClientRect().left - b.getBoundingClientRect().right }))
  assert.ok(icon.w <= 30 && icon.gap >= 16, JSON.stringify(icon))
  assert.match(icon.tip, /^8\.7\.1　标注状态$/)
  assert.deepEqual(errors, [])
  await page.close()
})

test('状态菜单的键盘操作：打开时焦点在第一项，上下键移动，Enter 选择，Esc 关闭后焦点回到标签', async () => {
  const { page, errors } = await open(VPN)
  await page.waitForSelector('.lod-kp-chip')
  await page.focus('.lod-kp-chip')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.lod-kp-chip-wrap .lod-menu')
  const focused = () => page.evaluate(() => document.activeElement.querySelector('.lod-menu-label')?.textContent)
  assert.equal(await focused(), '学习中')
  await page.keyboard.press('ArrowDown')
  assert.equal(await focused(), '已学会')
  await page.keyboard.press('End')
  assert.equal(await focused(), '暂时搁置')
  await page.keyboard.press('ArrowDown')
  assert.equal(await focused(), '学习中')
  await page.keyboard.press('Enter')
  await until(page, () => document.querySelector('.lod-kp-sec').dataset.state === 'learning')
  assert.ok(await page.evaluate(() => document.activeElement.classList.contains('lod-kp-chip')), '选择后焦点回到标签')

  await page.keyboard.press('Enter')
  await page.waitForSelector('.lod-kp-chip-wrap .lod-menu')
  assert.equal(await focused(), '学习中', '打开时焦点在当前状态上')
  await page.keyboard.press('Escape')
  await until(page, () => !document.querySelector('.lod-kp-chip-wrap .lod-menu'))
  assert.ok(await page.evaluate(() => document.activeElement.classList.contains('lod-kp-chip')), 'Esc 关闭后焦点回到标签')
  // 点击别处关闭
  await page.click('.lod-kp-chip')
  await page.waitForSelector('.lod-kp-chip-wrap .lod-menu')
  await page.click('.lod-sec-title')
  await until(page, () => !document.querySelector('.lod-kp-chip-wrap .lod-menu'))
  assert.deepEqual(errors, [])
  await page.close()
})

test('状态刷新后保持；学习概况与继续学习指向最近标为学习中的知识点', async () => {
  const { page, errors } = await open(VPN)
  await page.waitForSelector('.lod-kp-chip')
  await setStatus(page, 0, '已学会')
  await setStatus(page, 2, '学习中')
  await setStatus(page, 3, '暂时搁置')
  const third = await page.$$eval('.lod-doc h2[id]', (h) => h[2].id)

  await page.evaluate(() => (location.hash = '#/progress'))
  await page.waitForSelector('.lod-stats')
  assert.equal(await page.title(), '学习概况 | 按需学习')
  const nums = await page.$$eval('.lod-stat-num', (e) => e.map((x) => x.textContent))
  assert.deepEqual(nums.slice(0, 3), ['1', '1', '1'])
  assert.match(await page.$eval('.lod-continue', (e) => e.textContent), /8\.7\.3/)
  assert.equal(await page.$$eval('.lod-chart-bar', (b) => b.length), 1)

  await page.reload({ waitUntil: 'load' })

  // 节的正文按需加载（app/content.js），等加载完成

  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-continue')
  await page.click('.lod-continue')
  await until(page, (id) => {
    const top = document.getElementById(id)?.getBoundingClientRect().top
    return top >= 0 && top < 200
  }, third)
  assert.equal(await page.$eval(`[id="${third}"]`, (h) => h.closest('.lod-kp-sec').dataset.state), 'learning')

  await page.evaluate(() => (location.hash = '#/'))
  await page.waitForSelector('.lod-gallery .lod-continue')
  assert.match(await page.$eval('.lod-card-meta', (e) => e.textContent), /已学会 0 节，已编写 1 节，共 57 节/)
  assert.deepEqual(errors, [])
  await page.close()
})

test('学习记录：导入格式错误的文件给出提示；导入备份后与现有记录合并', async () => {
  const dir = path.resolve('.cache', 'e2e-fixtures')
  fs.mkdirSync(dir, { recursive: true })
  const bad = path.join(dir, 'bad.json')
  const good = path.join(dir, 'good.json')
  fs.writeFileSync(bad, '不是 JSON')

  // 备份用的是旧版（按标题锚点记录）的键，导入时应换成「课程:ID」
  const t = new Date().toISOString()
  fs.writeFileSync(good, JSON.stringify({ v: 1, points: { [LEGACY]: { s: 'learned', t } }, log: [{ k: LEGACY, s: 'learned', t }] }))
  const { page, errors } = await open('#/progress')
  await page.waitForSelector('.lod-backup')
  const input = await page.$('.lod-backup input[type=file]')
  await input.uploadFile(bad)
  await page.waitForSelector('.lod-msg.is-error')
  assert.match(await page.$eval('.lod-msg', (e) => e.textContent), /导入失败.*JSON 格式错误/)
  await input.uploadFile(good)
  await until(page, () => /已导入/.test(document.querySelector('.lod-msg')?.textContent || ''))
  assert.equal(await page.$eval('.lod-stat-num', (e) => e.textContent), '1')
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('lod-progress')).points['computer-networks:vpn-goals']))
  assert.deepEqual(errors, [])
  await page.close()
})

test('窄屏（320 宽）：顶栏、正文、学习概况均无横向滚动；状态按钮在副栏中跟随当前知识点，菜单完整显示在屏幕内', async () => {
  for (const hash of [VPN, '#/progress', '#/']) {
    const { page, errors } = await open(hash, { width: 320, height: 640 })
    await page.waitForSelector('.lod-main > *')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, hash)
    const navOk = await page.$eval('.lod-top', (t) => [...t.querySelectorAll('a, button')].every((e) => e.getBoundingClientRect().right <= innerWidth + 0.5))
    assert.ok(navOk, `${hash} 顶栏按钮超出屏幕`)
    if (hash === VPN) {
      // 正文左侧放不下：状态按钮只出现在副栏中，显示当前读到的知识点
      assert.equal(await page.evaluate(() => document.documentElement.dataset.kpMode), 'bar')
      const goTo = (i) =>
        page.evaluate((i) => {
          const r = document.querySelectorAll('.lod-kp-sec')[i].getBoundingClientRect()
          scrollBy(0, r.top + r.height / 2 - innerHeight / 2)
          return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(ok))))
        }, i)
      const shown = () => page.$$eval('.lod-kp-chip', (bs) => bs.filter((b) => b.offsetParent).map((b) => [b.closest('#lod-subbar-kp') ? 'bar' : 'doc', b.textContent]))
      await goTo(1)
      assert.deepEqual(await shown(), [['bar', '8.7.2标注状态']])
      await goTo(3)
      assert.deepEqual(await shown(), [['bar', '8.7.4标注状态']])
      await page.click('#lod-subbar-kp .lod-kp-chip')
      await page.waitForSelector('.lod-kp-chip-wrap .lod-menu')
      const r = await page.$eval('.lod-kp-chip-wrap .lod-menu', (m) => ({ ...m.getBoundingClientRect().toJSON(), w: innerWidth, h: innerHeight, sw: document.documentElement.scrollWidth }))
      assert.ok(r.top >= 0 && r.left >= 0 && r.right <= r.w && r.bottom <= r.h, `菜单超出屏幕：${JSON.stringify(r)}`)
      assert.equal(r.sw, r.w, '打开菜单后出现横向滚动')
      await page.$$eval('.lod-kp-chip-wrap .lod-menu-item', (it) => it.find((x) => x.textContent.includes('学习中')).click())
      await until(page, () => document.querySelectorAll('.lod-kp-sec')[3].dataset.state === 'learning')
      assert.deepEqual(await shown(), [['bar', '8.7.4学习中']])
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('旧版按标题锚点保存的学习记录，打开网页时自动迁移到知识点 ID', async () => {
  const { page, errors } = await open(VPN)
  const t = new Date().toISOString()
  await page.evaluate(
    (k, t) => localStorage.setItem('lod-progress', JSON.stringify({ v: 1, points: { [k]: { s: 'learned', t } }, log: [{ k, s: 'learned', t }] })),
    LEGACY,
    t,
  )
  await page.reload({ waitUntil: 'load' })
  // 节的正文按需加载（app/content.js），等加载完成
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-kp-chip')
  assert.equal(await page.$eval('#vpn-goals', (h) => h.closest('.lod-kp-sec').dataset.state), 'learned')
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('lod-progress')))
  assert.deepEqual(Object.keys(stored.points), ['computer-networks:vpn-goals'])
  assert.deepEqual(errors, [])
  await page.close()
})

test('三级亮度：课程卡片每节一格，未编写、已编写、已学会依次变亮；课程横条按节折算', async () => {
  const { page, errors } = await open('#/')
  await page.waitForSelector('.lod-grid')
  const cells = await page.$$eval('.lod-card .lod-grid-cell', (c) => c.length)
  const cols = await page.$$eval('.lod-card .lod-grid-col', (c) => c.length)
  assert.equal(cols, 8)
  assert.equal(cells, 57)
  const opacity = (sel) => page.$eval(sel, (e) => Number(getComputedStyle(e).opacity))
  const written = '.lod-grid-cell.is-written'
  const none = '.lod-grid-cell.is-none'
  assert.equal(await page.$$eval(written, (c) => c.length), 1)
  const oNone = await opacity(none)
  const oWritten = await opacity(written)
  assert.ok(oNone < oWritten, `未编写 ${oNone} 应暗于已编写 ${oWritten}`)

  // 学会本节全部知识点后，这一格变为最亮
  await page.evaluate((h) => (location.hash = h), VPN)
  await page.waitForSelector('.lod-kp-chip')
  const n = await page.$$eval('.lod-kp-chip', (b) => b.length)
  for (let i = 0; i < n; i++) await setStatus(page, i, '已学会')
  const band = await page.$eval('.lod-band .lod-lbar', (b) => {
    // 读样式中的目标宽度，不读渲染宽度：宽度有 0.4 秒的过渡动画，渲染宽度取决于测量时机
    const w = (s) => parseFloat(b.querySelector(s).style.width) / 100
    return [w('.lod-lbar-written'), w('.lod-lbar-learned')]
  })
  assert.ok(Math.abs(band[0] - 1 / 57) < 0.005 && Math.abs(band[1] - 1 / 57) < 0.005, JSON.stringify(band))
  assert.match(await page.$eval('.lod-band', (e) => e.textContent), /已学会 1 节，已编写 1 节，共 57 节/)
  assert.doesNotMatch(await page.$eval('.lod-band', (e) => e.textContent), /个知识点/)
  await page.evaluate(() => (location.hash = '#/computer-networks'))
  await page.waitForSelector('.lod-toc-row.is-done')
  assert.equal(await page.$eval('.lod-toc-row.is-done .lod-toc-right', (e) => e.textContent), '已学会')
  assert.match(await page.$eval('.lod-meta', (e) => e.textContent), /学习进度已学会 1 节，已编写 1 节，共 57 节/)
  await page.evaluate(() => (location.hash = '#/'))
  await page.waitForSelector('.lod-grid-cell.is-learned')
  assert.ok((await opacity('.lod-grid-cell.is-learned')) > oWritten)
  assert.deepEqual(errors, [])
  await page.close()
})

test('状态按钮放进副栏时（窄屏），小标题不再上移去重叠隐藏的按钮：节标题与第一个小标题、相邻知识点之间留有间距', async () => {
  const { page } = await open(VPN, { width: 390 })
  await page.waitForFunction(() => document.documentElement.dataset.kpMode === 'bar')
  const r = await page.evaluate(() => {
    const h1 = document.querySelector('.lod-sec-title').getBoundingClientRect()
    const hs = [...document.querySelectorAll('.lod-doc .lod-kp-sec > h2')].map((h) => h.getBoundingClientRect())
    const prevEnd = [...document.querySelectorAll('.lod-doc .lod-kp-sec')].slice(1).map((s) => s.previousElementSibling.getBoundingClientRect().bottom)
    return { first: hs[0].top - h1.bottom, between: hs.slice(1).map((h, i) => h.top - prevEnd[i]) }
  })
  assert.ok(r.first >= 16, `节标题与第一个小标题之间应至少 16px，实为 ${Math.round(r.first)}px`)
  for (const g of r.between) assert.ok(g >= 24, `相邻知识点之间应至少 24px，实为 ${Math.round(g)}px`)
  await page.close()
})
