// 学习足迹与「已掌握」的网页测试：用无头浏览器打开 local-site/index.html（file://）。
// 运行：npm run test:local（先构建）。不调用 AI，不操作真实的鼠标和键盘。
// 示例数据的 Git 历史：12 月 1 日新建计算机网络课程并编写 8.7 节，12 月 4 日新增第 6 章（链路层）。
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'
import { launchOptions } from './browser.mjs'

const base = pathToFileURL(path.resolve('.cache/fixture-data/local-site', 'index.html')).href
const STUB = '#/computer-networks/link-layer/introduction'

let browser
before(async () => {
  browser = await puppeteer.launch(launchOptions())
})
after(async () => browser && browser.close())

// 学习记录：12 月 3 日学会 8.7 的第一个知识点，12 月 5 日把 6.1 标为已掌握
const SEED = {
  v: 1,
  points: {
    'computer-networks:vpn-goals': { s: 'learned', t: '2026-12-03T12:00:00Z' },
    'computer-networks:§link-layer/introduction': { s: 'known', t: '2026-12-05T12:00:00Z' },
  },
  log: [
    { k: 'computer-networks:vpn-goals', s: 'learned', t: '2026-12-03T12:00:00Z' },
    { k: 'computer-networks:§link-layer/introduction', s: 'known', t: '2026-12-05T12:00:00Z' },
  ],
}

async function open(hash, { width = 1280, height = 900, seed = SEED, dark = false, motion = false } = {}) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.emulateMediaFeatures([
    { name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' },
    { name: 'prefers-reduced-motion', value: motion ? 'no-preference' : 'reduce' },
  ])
  await page.setViewport({ width, height })
  await page.goto(base + hash, { waitUntil: 'load' })
  // 节的正文按需加载（app/content.js），等加载完成
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.evaluate((s) => {
    localStorage.clear()
    if (s) localStorage.setItem('lod-progress', JSON.stringify(s))
  }, seed)
  await page.reload({ waitUntil: 'load' })
  // 节的正文按需加载（app/content.js），等加载完成
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-top', { timeout: 5000 })
  return { page, errors }
}
const until = (page, fn, arg) => page.waitForFunction(fn, { timeout: 3000 }, arg)

/** 页面上超出视口右边界的元素（横向溢出） */
const overflowing = (page) =>
  page.evaluate(() => {
    const w = document.documentElement.clientWidth
    const out = []
    for (const el of document.querySelectorAll('.lod-footprint *')) {
      const r = el.getBoundingClientRect()
      if (r.width && r.right > w + 1) out.push(`${el.className || el.tagName} → ${Math.round(r.right)} > ${w}`)
    }
    if (document.documentElement.scrollWidth > w + 1) out.push(`页面横向滚动 ${document.documentElement.scrollWidth} > ${w}`)
    return out.slice(0, 5)
  })

test('学习足迹：顶栏入口、全程汇总、每天的新增 / 编写 / 学会，最近的日子在前', async () => {
  const { page, errors } = await open('#/')
  await page.click('a.lod-top-link[href="#/footprint"]')
  await page.waitForSelector('.lod-fp-map')
  assert.equal(await page.title(), '学习足迹 | 按需学习')
  const sub = await page.$eval('.lod-page-sub', (e) => e.textContent)
  assert.match(sub, /自 12 月 1 日起，涉猎 1 门课程、\d+ 节，编写 1 节，学会 1 个知识点，另有 1 节已掌握、无需编写/)
  const days = await page.$$eval('.lod-fp-dayhead', (hs) => hs.map((h) => h.firstChild.textContent))
  const order = days.map((d) => Number(/(\d+) 日/.exec(d)[1]))
  assert.deepEqual(order, [...order].sort((a, b) => b - a), '最近的日子在前')
  const entry = (day) => page.$$eval('.lod-fp-entry', (es, d) => es.find((e) => e.querySelector('.lod-fp-dayhead').textContent.startsWith(d))?.innerText || '', day)
  assert.match(await entry('12 月 1 日'), /新开 1 门课程：计算机网络/)
  assert.match(await entry('12 月 1 日'), /编写 1 节/)
  assert.match(await entry('12 月 4 日'), /在计算机网络中新增 7 节/)
  assert.match(await entry('12 月 3 日'), /学会 1 个知识点/)
  assert.match(await entry('12 月 5 日'), /1 节标为已掌握，无需编写/)
  assert.deepEqual(errors, [])
  await page.close()
})

test('学习足迹：明细展开后列出节与知识点的链接，可收起；按钮报告展开状态', async () => {
  const { page } = await open('#/footprint')
  const btn = await page.evaluateHandle(() =>
    [...document.querySelectorAll('.lod-fp-entry')].find((e) => e.textContent.includes('12 月 4 日')).querySelector('.lod-fp-more'),
  )
  await btn.click()
  await until(page, () => document.querySelector('.lod-fp-detail'))
  assert.equal(await btn.evaluate((b) => b.getAttribute('aria-expanded')), 'true')
  const links = await page.$$eval('.lod-fp-detail a', (as) => as.map((a) => a.getAttribute('href')))
  assert.ok(links.includes('#/computer-networks/link-layer/introduction'), links.join(' '))
  await btn.click()
  await until(page, () => !document.querySelector('.lod-fp-detail'))
  await page.close()
})

test('版图回放：拖到 12 月 1 日时第 6 章尚未出现、8.7 已编写；方向键逐日移动；回放到最后一天', async () => {
  const { page } = await open('#/footprint')
  const track = await page.$('.lod-fp-track')
  await track.focus()
  await page.keyboard.press('Home')
  await until(page, () => document.querySelector('.lod-fp-date').textContent.startsWith('12 月 1 日'))
  const absent = await page.$$eval('.lod-fp-cell.is-absent', (c) => c.length)
  assert.equal(absent, 7, '第 6 章的 7 节在 12 月 4 日才新增')
  assert.ok((await page.$$eval('.lod-fp-cell.is-written, .lod-fp-cell.is-learned', (c) => c.length)) >= 1)
  await page.keyboard.press('ArrowRight')
  await until(page, () => document.querySelector('.lod-fp-date').textContent.startsWith('12 月 2 日'))
  assert.equal(await track.evaluate((t) => t.getAttribute('aria-valuetext')), '12 月 2 日 星期三')
  // 用鼠标点时间轴的最右端（puppeteer 的模拟点击，不操作真实鼠标）
  const box = await track.boundingBox()
  await page.mouse.click(box.x + box.width - 2, box.y + box.height / 2)
  await until(page, () => document.querySelector('.lod-fp-week').textContent === '今天')
  assert.equal(await page.$$eval('.lod-fp-cell.is-absent', (c) => c.length), 0)
  // 减少动态效果时，「回放」直接跳到最后一天
  await page.keyboard.press('Home')
  await page.click('.lod-fp-play')
  await until(page, () => document.querySelector('.lod-fp-week').textContent === '今天')
  await page.close()
})

test('版图回放：按发生的时刻逐帧播放，显示时刻，版图从无到有；播完停在今天，中途可暂停', async () => {
  const { page, errors } = await open('#/footprint', { motion: true })
  const frames = []
  await page.exposeFunction('__frame', (f) => frames.push(f))
  await page.evaluate(() => {
    const read = () => window.__frame({
      week: document.querySelector('.lod-fp-week').textContent,
      absent: document.querySelectorAll('.lod-fp-cell.is-absent').length,
      cells: document.querySelectorAll('.lod-fp-cell').length,
    })
    new MutationObserver(read).observe(document.querySelector('.lod-fp-map'), { subtree: true, childList: true, characterData: true, attributes: true })
  })
  await page.click('.lod-fp-play')
  assert.equal(await page.$eval('.lod-fp-play', (b) => b.getAttribute('aria-pressed')), 'true')
  await page.waitForFunction(() => document.querySelector('.lod-fp-play').getAttribute('aria-pressed') === 'false', { timeout: 15000 })
  assert.equal(await page.$eval('.lod-fp-week', (e) => e.textContent), '今天')
  assert.equal(await page.$$eval('.lod-fp-cell.is-absent', (c) => c.length), 0)
  const timed = frames.filter((f) => /^\d\d:\d\d$/.test(f.week))
  assert.ok(timed.length >= 3, `回放中显示时刻：${frames.map((f) => f.week).join(' ')}`)
  const absents = [...new Set(timed.map((f) => f.absent))]
  assert.ok(absents.length >= 3, `版图逐步出现：${absents.join(' ')}`)
  assert.deepEqual(absents, [...absents].sort((a, b) => b - a), '只增不减')
  // 暂停：停在当时所在的那一天
  await page.click('.lod-fp-play')
  await until(page, () => /^\d\d:\d\d$/.test(document.querySelector('.lod-fp-week').textContent))
  await page.click('.lod-fp-play')
  await until(page, () => document.querySelector('.lod-fp-play').getAttribute('aria-pressed') === 'false')
  assert.doesNotMatch(await page.$eval('.lod-fp-week', (e) => e.textContent), /^\d\d:\d\d$/)
  assert.deepEqual(errors, [])
  await page.close()
})

test('学习足迹：滚动到中间时版图与日志正常；窄屏与深色模式下展开全部明细也不横向溢出', async () => {
  for (const opts of [{ width: 1280 }, { width: 375, height: 760 }, { width: 375, height: 760, dark: true }, { width: 320, height: 640 }]) {
    const { page, errors } = await open('#/footprint', opts)
    for (const b of await page.$$('.lod-fp-more')) await b.click()
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2))
    assert.deepEqual(await overflowing(page), [], `宽 ${opts.width}${opts.dark ? '，深色' : ''}`)
    // 时间轴在窄屏上仍可操作：至少 44 像素高，且整条在视口之内
    const t = await page.$eval('.lod-fp-track', (e) => e.getBoundingClientRect().toJSON())
    assert.ok(t.height >= 44 && t.left >= 0 && t.right <= opts.width, JSON.stringify(t))
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('学习足迹：没有任何课程时显示说明，不报错', async () => {
  // 用空记录打开：示例数据仍有课程，所以只检查学习记录为空时页面正常
  const { page, errors } = await open('#/footprint', { seed: null })
  assert.match(await page.$eval('.lod-page-sub', (e) => e.textContent), /学会 0 个知识点。/)
  assert.deepEqual(errors, [])
  await page.close()
})

test('未编写的节：可标为已掌握，目录显示「已掌握」，学习足迹当天记一笔；再点一次取消', async () => {
  const { page } = await open(STUB, { seed: null })
  const btn = await page.waitForSelector('.lod-known-btn')
  assert.equal(await btn.evaluate((b) => b.getAttribute('aria-pressed')), 'false')
  assert.match(await btn.evaluate((b) => b.textContent), /标为已掌握/)
  await btn.click()
  await until(page, () => document.querySelector('.lod-stub-note.is-known'))
  assert.match(await page.$eval('.lod-stub-note', (e) => e.textContent), /已标为已掌握（\d{4} 年 \d+ 月 \d+ 日），本节无需编写/)

  await page.goto(base + '#/computer-networks/link-layer', { waitUntil: 'load' })

  // 节的正文按需加载（app/content.js），等加载完成

  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-toc-row')
  const right = await page.$$eval('.lod-toc-row', (rs) => rs.find((r) => r.textContent.includes('链路层概述'))?.querySelector('.lod-toc-right').textContent)
  assert.equal(right, '已掌握')

  await page.goto(base + '#/footprint', { waitUntil: 'load' })

  // 节的正文按需加载（app/content.js），等加载完成

  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-fp-entry')
  assert.match(await page.$eval('.lod-fp-entry', (e) => e.innerText), /1 节标为已掌握，无需编写/)

  await page.goto(base + STUB, { waitUntil: 'load' })

  // 节的正文按需加载（app/content.js），等加载完成

  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await (await page.waitForSelector('.lod-known-btn')).click()
  await until(page, () => !document.querySelector('.lod-stub-note.is-known'))
  await page.close()
})

test('知识点的状态菜单中没有「已掌握」（只用于整节）', async () => {
  const { page } = await open('#/computer-networks/security/ipsec-vpn', { seed: null })
  const trigger = await page.waitForSelector('.lod-kp-chip')
  await trigger.click()
  await page.waitForSelector('[role="menu"]')
  const items = await page.$$eval('[role="menu"] [role^="menuitem"]', (is) => is.map((i) => i.textContent))
  assert.ok(!items.some((t) => t.includes('已掌握')), items.join('|'))
  assert.ok(items.some((t) => t.includes('已学会')))
  await page.close()
})

test('窄屏：顶栏只留「学习概况」，学习概况与学习足迹页顶部的切换可互相到达', async () => {
  const { page } = await open('#/progress', { width: 375, height: 760, seed: null })
  assert.equal(await page.$eval('.lod-top-fp', (a) => getComputedStyle(a).display), 'none')
  await page.click('.lod-ptabs a[href="#/footprint"]')
  await page.waitForSelector('.lod-fp-map')
  assert.equal(await page.$eval('.lod-ptabs a.is-current', (a) => a.textContent), '学习足迹')
  await page.click('.lod-ptabs a[href="#/progress"]')
  await page.waitForSelector('.lod-stats')
  await page.close()
})

/** 提问追踪中原话以 prefix 开头的那一条 */
const item = (page, prefix) =>
  page.$$eval(
    '.lod-qt-item',
    (els, p) => {
      const el = els.find((e) => e.querySelector('.lod-qt-q').textContent.startsWith(p))
      return el && { cls: el.className, text: el.innerText, roles: [...el.querySelectorAll('.lod-qt-role')].map((r) => r.textContent), links: [...el.querySelectorAll('.lod-qt-path a')].map((a) => a.getAttribute('href')), btn: el.querySelector('.lod-qt-btn')?.textContent }
    },
    prefix,
  )

/** 打开原话以 prefix 开头的提问的状态菜单，选择 label */
async function chooseStatus(page, prefix, label) {
  await page.evaluate((p) => [...document.querySelectorAll('.lod-qt-item')].find((e) => e.querySelector('.lod-qt-q').textContent.startsWith(p)).querySelector('.lod-qt-status button').click(), prefix)
  await until(page, () => document.querySelector('.lod-qt-status .lod-menu'))
  const items = await page.$$eval('.lod-qt-status .lod-menu [role^="menuitem"]', (els) => els.map((e) => e.textContent.trim()))
  await page.evaluate((l) => [...document.querySelectorAll('.lod-qt-status .lod-menu [role^="menuitem"]')].find((e) => e.textContent.trim() === l).click(), label)
  await until(page, () => !document.querySelector('.lod-qt-status .lod-menu'))
  return items
}

test('提问追踪：每个提问列出引出的各节（先前置知识，后解答）与学习进度；状态只有一个按钮，外观与知识点的状态按钮一致', async () => {
  const { page, errors } = await open('#/footprint')
  await page.waitForSelector('.lod-qt-item')
  // 提问追踪在版图之前
  assert.ok(await page.evaluate(() => document.querySelector('.lod-qt').compareDocumentPosition(document.querySelector('.lod-fp-map')) & Node.DOCUMENT_POSITION_FOLLOWING))
  const vpn = await item(page, 'VPN 是什么')
  assert.match(vpn.cls, /is-learning/)
  assert.match(vpn.text, /已学会 1\/5 个知识点/)
  assert.deepEqual(vpn.roles, ['解答'])
  assert.deepEqual(vpn.links, ['#/computer-networks/security/ipsec-vpn'])
  const tun = await item(page, '隧道模式')
  // 这个提问有问题页（test/fixtures/data/questions），综合解答排在最前
  assert.deepEqual(tun.roles, ['综合解答', '前置知识', '解答'])
  assert.deepEqual(tun.links, ['#/questions/ipsec-tunnel-capture', '#/computer-networks/security/cryptography', '#/computer-networks/security/ipsec-vpn#ipsec-overview'])
  assert.match(tun.text, /未编写/)
  // 每个提问恰好一个状态控件：状态按钮（与知识点相同的 lod-kp-chip），没有另外的标签或按钮
  const controls = await page.$$eval('.lod-qt-item', (els) => els.map((e) => [e.querySelectorAll('button:not(.lod-qclamp-toggle)').length, e.querySelectorAll('.lod-qt-meta .lod-kp-chip').length]))
  assert.deepEqual(controls, controls.map(() => [1, 1]))
  assert.equal(await page.$eval('.lod-qt-item .lod-kp-chip', (b) => b.textContent.trim()), '学习中')

  // 标为已解决：移入「已解决的提问」，学习日志当天记一笔
  assert.deepEqual(await chooseStatus(page, 'VPN 是什么', '已解决'), ['已解决', '暂时搁置'], '未手动标记时没有「按学习进度判断」')
  await until(page, () => ![...document.querySelectorAll('.lod-qt > .lod-qt-list .lod-qt-item')].some((e) => e.textContent.includes('VPN 是什么')))
  assert.match(await page.$eval('.lod-qt-sum', (e) => e.textContent), /待解决 1 个，已解决 1 个/)
  await page.click('[aria-controls="lod-qt-done"]')
  await until(page, () => document.querySelector('#lod-qt-done .lod-qt-item.is-resolved'))
  assert.equal(await page.$eval('#lod-qt-done .lod-kp-chip', (b) => b.className), 'lod-kp-chip is-learned')
  assert.match(await page.$eval('.lod-fp-entry', (e) => e.innerText), /解决 1 个提问/)
  const saved = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('lod-progress')).points).filter((p) => p.s === 'resolved').length)
  assert.equal(saved, 1, '保存在学习记录中，可随备份导出')

  // 改为暂时搁置，再改回按学习进度判断
  assert.deepEqual(await chooseStatus(page, 'VPN 是什么', '暂时搁置'), ['已解决', '暂时搁置', '按学习进度判断'])
  await until(page, () => document.querySelector('.lod-qt-sum').textContent.includes('暂时搁置 1 个'))
  await page.click('[aria-controls="lod-qt-shelved"]')
  await until(page, () => document.querySelector('#lod-qt-shelved .lod-qt-item.is-shelved'))
  await chooseStatus(page, 'VPN 是什么', '按学习进度判断')
  await until(page, () => !document.querySelector('[aria-controls="lod-qt-shelved"]') && !document.querySelector('[aria-controls="lod-qt-done"]'))
  assert.match((await item(page, 'VPN 是什么')).text, /学习中/)
  assert.deepEqual(errors, [])
  await page.close()
})

test('提问追踪：状态菜单可用键盘操作，Esc 关闭后焦点回到按钮；滚动到中间、窄屏下菜单不超出屏幕', async () => {
  for (const opts of [{ width: 1280 }, { width: 320, height: 640 }]) {
    const { page, errors } = await open('#/footprint', opts)
    await page.waitForSelector('.lod-qt-status button')
    await page.evaluate(() => document.querySelectorAll('.lod-qt-status button')[1].scrollIntoView({ block: 'center' }))
    await page.focus('.lod-qt-item:nth-child(2) .lod-qt-status button')
    await page.keyboard.press('Enter')
    await until(page, () => document.querySelector('.lod-qt-status .lod-menu'))
    const r = await page.$eval('.lod-qt-status .lod-menu', (m) => m.getBoundingClientRect().toJSON())
    assert.ok(r.left >= 0 && r.right <= opts.width && r.bottom <= (opts.height || 900), JSON.stringify(r))
    await page.keyboard.press('Escape')
    await until(page, () => !document.querySelector('.lod-qt-status .lod-menu'))
    assert.equal(await page.evaluate(() => document.activeElement.closest('.lod-qt-status') !== null), true)
    assert.deepEqual(errors, [])
    await page.close()
  }
})

test('提问追踪：超过两行的提问原话只显示两行，可展开全文与收起；不足两行的没有展开按钮', async () => {
  for (const opts of [{ width: 375, height: 760 }, { width: 320, height: 640, dark: true }]) {
    const { page, errors } = await open('#/footprint', opts)
    await page.waitForSelector('.lod-qt-item')
    const state = (prefix) =>
      page.evaluate((p) => {
        const el = [...document.querySelectorAll('.lod-qt > .lod-qt-list > .lod-qt-item')].find((e) => e.querySelector('.lod-qt-q').textContent.startsWith(p))
        const q = el.querySelector('.lod-qt-q')
        const b = el.querySelector('.lod-qclamp-toggle')
        const lh = parseFloat(getComputedStyle(q).lineHeight)
        return { lines: Math.round(q.getBoundingClientRect().height / lh), cut: q.scrollHeight > q.clientHeight + 1, btn: b && b.textContent, expanded: b && b.getAttribute('aria-expanded') }
      }, prefix)
    const click = (prefix) =>
      page.evaluate((p) => [...document.querySelectorAll('.lod-qt-item')].find((e) => e.querySelector('.lod-qt-q').textContent.startsWith(p)).querySelector('.lod-qclamp-toggle').click(), prefix)
    let s = await state('隧道模式')
    assert.deepEqual(s, { lines: 2, cut: true, btn: '展开全文', expanded: 'false' }, `宽 ${opts.width}`)
    await click('隧道模式')
    await until(page, () => document.querySelector('.lod-qclamp-toggle[aria-expanded="true"]'))
    s = await state('隧道模式')
    assert.ok(s.lines > 2 && !s.cut && s.btn === '收起', JSON.stringify(s))
    await click('隧道模式')
    await until(page, () => !document.querySelector('.lod-qclamp-toggle[aria-expanded="true"]'))
    assert.equal((await state('隧道模式')).lines, 2)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, '没有横向滚动')
    assert.deepEqual(errors, [])
    await page.close()
  }
  const { page } = await open('#/footprint', { width: 1280 })
  await page.waitForSelector('.lod-qt-item')
  const vpn = await page.evaluate(() => [...document.querySelectorAll('.lod-qt-item')].find((e) => e.querySelector('.lod-qt-q').textContent.startsWith('VPN')).querySelector('.lod-qclamp-toggle'))
  assert.equal(vpn, null, '一行能放下的提问没有展开按钮')
  await page.close()
})

test('节末的提问记录：只列真正的提问，同一问题只列一次', async () => {
  const { page, errors } = await open('#/computer-networks/security/ipsec-vpn')
  const rows = await page.$$eval('.lod-qlist li', (ls) => ls.map((l) => l.querySelector('.lod-qtext').textContent))
  assert.equal(rows.length, new Set(rows).size, rows.join('\n'))
  assert.ok(!rows.some((r) => r.includes('批量')), rows.join('\n'))
  assert.match(await page.$eval('.lod-qlist li', (l) => l.querySelector('.lod-qmeta').textContent), /^2026-12-06　补写；2026-12-09　修订$/)
  assert.deepEqual(errors, [])
  await page.close()
})

test('提问追踪：学习概况页列出待解决的提问与继续学习的节；窄屏下超长提问不横向溢出', async () => {
  const { page, errors } = await open('#/progress')
  const titles = await page.$$eval('.lod-psec h2', (hs) => hs.map((h) => h.textContent))
  assert.ok(titles.includes('待解决的提问'), titles.join('、'))
  const go = await page.$$eval('.lod-qt-go', (as) => as.map((a) => a.getAttribute('href')))
  assert.ok(go.includes('#/questions/ipsec-tunnel-capture'), '有问题页的提问先读综合解答，其末尾列出各部分的学习路径')
  assert.equal(await page.$$eval('.lod-qt-item button:not(.lod-qclamp-toggle)', (b) => b.length), 0, '概况页只列出状态，不在此处更改')
  await page.close()
  for (const opts of [{ width: 375, height: 760 }, { width: 320, height: 640, dark: true }]) {
    for (const hash of ['#/footprint', '#/progress']) {
      const { page: p, errors: e } = await open(hash, opts)
      await p.waitForSelector('.lod-qt-item')
      await p.evaluate(() => document.querySelector('.lod-qt-item').scrollIntoView({ block: 'center' }))
      const over = await p.evaluate(() => {
        const w = document.documentElement.clientWidth
        return [...document.querySelectorAll('.lod-qt-item, .lod-qt-item *')].filter((el) => el.getBoundingClientRect().right > w + 1).map((el) => el.className || el.tagName)
      })
      assert.deepEqual(over, [], `${hash} 宽 ${opts.width}`)
      assert.ok((await p.evaluate(() => document.documentElement.scrollWidth)) <= opts.width, `${hash} 宽 ${opts.width} 横向滚动`)
      assert.deepEqual(e, [])
      await p.close()
    }
  }
  assert.deepEqual(errors, [])
})

test('学习日志：批量新开的课程合为一行「批量编写」，不列为学习目标', async () => {
  const { page, errors } = await open('#/footprint')
  const goals = await page.$$eval('.lod-fp-entry', (es) => {
    const e = es.find((x) => x.querySelector('.lod-fp-dayhead').textContent.startsWith('12 月 1 日'))
    return [...e.querySelectorAll('.lod-fp-goals li')].map((li) => li.innerText.replace(/\s+/g, ' '))
  })
  assert.deepEqual(goals, ['批量编写 批量新开 1 门课程：计算机网络'])
  assert.deepEqual(errors, [])
  await page.close()
})

test('提问追踪：点开写了 at 的一节，网页打开该节并滚动到这个知识点（正文按需加载完成后）', async () => {
  const { page, errors } = await open('#/footprint')
  await page.waitForSelector('.lod-qt-item')
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('.lod-qt-item')].find((e) => e.querySelector('.lod-qt-q').textContent.startsWith('隧道模式'))
    el.querySelector('.lod-qt-path a[href$="#ipsec-overview"]').click()
  })
  await until(page, () => document.getElementById('ipsec-overview') && !document.querySelector('.lod-loading'))
  // 滚动在下一帧进行
  await until(page, () => {
    const top = document.getElementById('ipsec-overview').getBoundingClientRect().top
    return top >= 0 && top < innerHeight / 2
  })
  assert.ok(await page.evaluate(() => scrollY > 0), '页面已滚动，未停在节首')
  assert.deepEqual(errors, [])
  await page.close()
})
