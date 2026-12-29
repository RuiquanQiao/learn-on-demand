// 网页的端到端测试：用无头浏览器打开双击用的 local-site/index.html（file://），逐项检查交互。
// 线上版本与它是同一个文件，因此这里通过即代表两边都通过。
// 运行：npm run test:local（先构建）。不调用 AI，不操作真实的鼠标和键盘。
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

async function open(hash = '#/', { width = 1440, height = 900, dark = false } = {}) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }])
  await page.setViewport({ width, height })
  await page.goto(base + hash, { waitUntil: 'load' })
  // 节的正文按需加载（app/content.js），等加载完成
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-top', { timeout: 5000 })
  return { page, errors }
}
const visible = (page, sel) =>
  page.evaluate((sel) => {
    const e = document.querySelector(sel)
    if (!e) return false
    const r = e.getBoundingClientRect()
    const s = getComputedStyle(e)
    return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0
  }, sel)
const until = (page, fn, arg) => page.waitForFunction(fn, { timeout: 3000 }, arg)

test('本地版与线上版是同一个文件', () => {
  const a = fs.readFileSync(path.join(site, 'index.html'))
  const b = fs.readFileSync(path.resolve('.cache/fixture-data/dist', 'index.html'))
  assert.ok(a.equals(b))
})

test('各类页面打开无脚本错误，标题正确', async () => {
  const cases = [
    ['#/', '全部课程 | 按需学习'],
    ['#/computer-networks', '计算机网络 | 按需学习'],
    ['#/computer-networks/security', '第 8 章 计算机网络中的安全 | 按需学习'],
    [VPN, '8.7 网络层安全：IPsec 和虚拟专用网 | 按需学习'],
    ['#/computer-networks/nope', '未找到此页面 | 按需学习'],
  ]
  for (const [hash, title] of cases) {
    const { page, errors } = await open(hash)
    await until(page, (t) => document.title === t, title)
    assert.deepEqual(errors, [], hash)
    await page.close()
  }
})

test('课程墙 → 课程目录 → 节，浏览器后退可返回', async () => {
  const { page } = await open('#/')
  await page.click('.lod-card')
  await until(page, () => location.hash === '#/computer-networks')
  // 网址先变、目录后渲染：等目录出现再计数
  await page.waitForSelector('.lod-toc-row')
  const rows =await page.$$eval('.lod-toc-row', (r) => r.length)
  assert.equal(rows, 57 + 8)
  await page.click('.lod-toc-row[href$="ipsec-vpn"]')
  await page.waitForSelector('.lod-sec-title')
  await page.goBack()
  await page.waitForSelector('.lod-maketitle')
  await page.close()
})

test('目录：编号对齐首行，点线紧接末行文字并延伸到状态前，状态对齐末行', async () => {
  for (const width of [420, 1440]) {
    const { page } = await open('#/computer-networks', { width, height: 900 })
    await page.waitForSelector('.lod-toc-row')
    const rows = await page.$$eval('.lod-toc-row:not(.is-chapter)', (rows) =>
      rows.map((row) => {
        const box = (s) => {
          const { left, right, top, bottom, height } = row.querySelector(s).getBoundingClientRect()
          return { left, right, top, bottom, height }
        }
        const text = row.querySelector('.lod-toc-text')
        // 标题末行最后一个字的右端
        const range = document.createRange()
        range.selectNodeContents(text.firstChild)
        const rects = [...range.getClientRects()]
        const last = rects[rects.length - 1]
        const leader = box('.lod-toc-leader')
        const t = box('.lod-toc-text')
        // 点线实际可见的部分：被标题区域裁去超出的部分
        const shown = { left: leader.left, right: Math.min(leader.right, t.right), top: leader.top, bottom: leader.bottom }
        return { name: text.textContent, wrapped: t.height > 40, num: box('.lod-toc-num').top, textTop: t.top, textBottom: t.bottom, lastRight: last.right, shown, right: box('.lod-toc-right') }
      }),
    )
    if (width === 420) assert.ok(rows.some((r) => r.wrapped), '窄屏下应有折行的目录标题')
    for (const r of rows) {
      const info = `${width}px ${JSON.stringify(r)}`
      assert.ok(Math.abs(r.num - r.textTop) < 6, `编号对齐首行：${info}`)
      assert.ok(Math.abs(r.right.bottom - r.textBottom) < 6, `状态对齐末行：${info}`)
      assert.ok(r.shown.left >= r.lastRight && r.shown.left - r.lastRight < 16, `点线紧接末行文字：${info}`)
      assert.ok(r.shown.right <= r.right.left && r.right.left - r.shown.right < 16, `点线延伸到状态前：${info}`)
      assert.ok(r.shown.right - r.shown.left >= 20, `点线至少有几个点：${info}`)
      assert.ok(r.shown.bottom <= r.textBottom && r.shown.top >= r.textBottom - 30, `点线位于末行：${info}`)
    }
    await page.close()
  }
})

test('侧栏：当前节高亮，所在章展开，其他章可折叠与展开', async () => {
  const { page } = await open(VPN)
  assert.match(await page.$eval('.lod-sb-link.is-active', (a) => a.getAttribute('href')), /ipsec-vpn$/)
  const toggles = await page.$$('.lod-sb-toggle')
  const expanded = (i) => toggles[i].evaluate((b) => b.getAttribute('aria-expanded'))
  assert.equal(await expanded(7), 'true')
  assert.equal(await expanded(0), 'false')
  await toggles[0].click()
  assert.equal(await expanded(0), 'true')
  assert.ok((await page.$$('.lod-sb-chapter:first-child .lod-sb-link')).length > 0)
  await toggles[0].click()
  assert.equal(await expanded(0), 'false')
  await page.close()
})

test('外观：切换深浅色，刷新后保持', async () => {
  const { page } = await open(VPN)
  const dark = () => page.$eval('html', (e) => e.classList.contains('dark'))
  assert.equal(await dark(), false)
  await page.click('.lod-theme-btn')
  assert.equal(await dark(), true)
  await page.reload({ waitUntil: 'load' })
  // 节的正文按需加载（app/content.js），等加载完成
  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-top')
  assert.equal(await dark(), true)
  await page.click('.lod-theme-btn')
  assert.equal(await dark(), false)
  await page.evaluate(() => localStorage.removeItem('lod-settings'))
  await page.close()
})

test('本节目录：列出全部小标题且带编号，滚动时高亮，点击跳转', async () => {
  const { page } = await open(VPN)
  const n = await page.$$eval('.lod-doc h2[id], .lod-doc h3[id]', (h) => h.length)
  assert.ok(n >= 5)
  assert.equal(await page.$$eval('.lod-aside .lod-outline-link', (a) => a.length), n)
  assert.equal(await page.$eval('.lod-aside .lod-outline-num', (e) => e.textContent), '8.7.1')
  const id = await page.$$eval('.lod-doc h2[id]', (h) => h[2].id)
  await page.$$eval('.lod-doc h2[id]', (h) => h[2].scrollIntoView())
  await until(page, (id) => document.querySelector('.lod-aside .is-active')?.getAttribute('href')?.endsWith('#' + id), id)
  const last = await page.$$eval('.lod-aside .lod-outline-link', (a) => a.at(-1).getAttribute('href'))
  await page.click(`.lod-aside .lod-outline-link[href="${last}"]`)
  await until(page, (h) => {
    const id = decodeURIComponent(h.split('#')[2])
    const top = document.getElementById(id).getBoundingClientRect().top
    return top >= 0 && top < 200
  }, last)
  await page.close()
})

test('正文中的站内链接可跳转到其他节', async () => {
  const { page } = await open(VPN)
  await page.click('.lod-doc a[href="#/computer-networks/security/integrity-signatures"]')
  await until(page, () => document.title.startsWith('8.3 '))
  await page.close()
})

test('搜索：Ctrl K 打开，中文词在句中也能搜到，回车跳到对应小标题', async () => {
  const { page } = await open('#/')
  await page.keyboard.down('Control')
  await page.keyboard.press('KeyK')
  await page.keyboard.up('Control')
  assert.equal(await visible(page, '.lod-search-panel'), true)
  await page.type('.lod-search-input', '安全关联')
  // 搜索索引在打开搜索时才加载（app/content.js）
  await page.waitForSelector('.lod-search-item', { timeout: 5000 })
  const first = await page.$eval('.lod-search-item', (a) => a.getAttribute('href'))
  assert.match(first, /ipsec-vpn#/)
  assert.ok(await page.$('.lod-search-item mark'))
  await page.keyboard.press('Enter')
  await until(page, () => location.hash.includes('ipsec-vpn#'))
  assert.equal(await page.$('.lod-search'), null)
  const anchor = await page.evaluate(() => decodeURIComponent(location.hash.split('#')[2]))
  await until(page, (id) => {
    const top = document.getElementById(id)?.getBoundingClientRect().top
    return top >= 0 && top < 200
  }, anchor)
  await page.close()
})

test('搜索：按标题找到未编写的节；无结果时给出提示；Esc 关闭', async () => {
  const { page } = await open(VPN)
  await page.click('.lod-search-btn')
  await page.type('.lod-search-input', '拥塞控制')
  await page.waitForSelector('.lod-search-item', { timeout: 5000 })
  const hrefs = await page.$$eval('.lod-search-item', (as) => as.map((a) => a.getAttribute('href')))
  assert.ok(hrefs.some((h) => /congestion-control/.test(h)))
  await page.$eval('.lod-search-input', (i) => i.select())
  await page.type('.lod-search-input', 'zzzz不存在的词')
  assert.match(await page.$eval('.lod-search-list', (e) => e.textContent), /无相关结果/)
  await page.keyboard.press('Escape')
  assert.equal(await page.$('.lod-search'), null)
  await page.close()
})

test('交互演示正常加载', async () => {
  const { page } = await open(VPN)
  const frame = await (await page.waitForSelector('.lod-demo iframe')).contentFrame()
  await frame.waitForSelector('#obs .card', { timeout: 5000 })
  await page.close()
})

test('中等宽度：章首页不出现空的副栏；节页副栏有本节目录且不遮挡侧栏', async () => {
  const { page } = await open('#/computer-networks/security', { width: 1100 })
  assert.equal(await visible(page, '.lod-subbar'), false)
  await page.evaluate((h) => (location.hash = h), VPN)
  await page.waitForSelector('.lod-sec-title')
  assert.equal(await visible(page, '.lod-subbar'), true)
  assert.equal(await visible(page, '.lod-drawer-btn'), false)
  const [subBottom, sbTop] = await page.evaluate(() => [
    document.querySelector('.lod-subbar').getBoundingClientRect().bottom,
    document.querySelector('.lod-sidebar').getBoundingClientRect().top,
  ])
  assert.ok(sbTop >= subBottom - 1, `侧栏顶部 ${sbTop} 不应被副栏（底部 ${subBottom}）遮挡`)
  await page.close()
})

test('公式：引用全站共用的字形定义，显示出来有实际大小', async () => {
  const { page, errors } = await open(VPN)
  const r = await page.evaluate(() => {
    const uses = [...document.querySelectorAll('.lod-doc mjx-container use')]
    const missing = uses.filter((u) => !document.getElementById(u.getAttribute('href').slice(1)))
    const box = uses[0]?.getBBox()
    const block = document.querySelector('.lod-doc mjx-container[display="true"]')
    return { n: uses.length, missing: missing.length, w: box?.width, h: box?.height, paths: document.querySelectorAll('.lod-doc mjx-container path[data-c]').length, center: block && getComputedStyle(block).textAlign, sr: getComputedStyle(document.querySelector('mjx-assistive-mml')).position }
  })
  assert.ok(r.n > 0, '示例数据中应有公式')
  assert.equal(r.missing, 0, '每个引用的字形都有定义')
  assert.ok(r.w > 0 && r.h > 0, JSON.stringify(r))
  assert.equal(r.paths, 0)
  assert.equal(r.center, 'center')
  assert.equal(r.sr, 'absolute', '供读屏软件使用的 MathML 不占位置')
  assert.deepEqual(errors, [])
  await page.close()
})

test('窄屏 390：参考教材中的长网址换行，不撑出横向滚动', async () => {
  const { page } = await open(VPN, { width: 390, height: 844 })
  const r = await page.evaluate(() => {
    const li = [...document.querySelectorAll('.lod-refs li')].find((x) => x.textContent.includes('datatracker.ietf.org'))
    return { found: !!li, right: li && li.getBoundingClientRect().right, sw: document.documentElement.scrollWidth, w: innerWidth }
  })
  assert.ok(r.found, '示例数据中应有含长网址的参考教材')
  assert.ok(r.sw <= r.w, `页面横向可滚动 ${r.sw - r.w} 像素`)
  await page.close()
})

test('窄屏：无横向滚动；目录抽屉、本节目录下拉均可开关；课程卡片高度适中', async () => {
  const { page, errors } = await open(VPN, { width: 375, height: 812 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  assert.equal(await visible(page, '.lod-aside'), false)
  assert.equal(await visible(page, '.lod-sidebar'), false)

  await page.click('.lod-drawer-btn')
  await until(page, () => document.querySelector('.lod-sidebar').getBoundingClientRect().left >= 0)
  assert.equal(await visible(page, '.lod-backdrop'), true)
  await page.mouse.click(365, 400)
  assert.equal(await page.$('.lod-backdrop'), null)
  // 等关闭动画结束（CI 机器较慢，动画期间抽屉仍会盖住按钮）
  await until(page, () => getComputedStyle(document.querySelector('.lod-sidebar')).visibility === 'hidden')

  await page.click('.lod-drawer-btn')
  await page.waitForSelector('.lod-backdrop')
  await until(page, () => document.querySelector('.lod-sidebar').getBoundingClientRect().left >= 0)
  await page.click('.lod-sb-link[href$="security/tls"]')
  await until(page, () => document.title.startsWith('8.6 '))
  assert.equal(await page.$('.lod-backdrop'), null, '换页后抽屉应关闭')
  await page.evaluate((h) => (location.hash = h), VPN)
  await page.waitForSelector('.lod-demo')

  assert.equal(await page.$('.lod-outline-dd-panel'), null)
  await page.click('.lod-outline-dd-btn')
  assert.ok((await page.$$('.lod-outline-dd-panel .lod-outline-link')).length >= 5)
  const [linkX, topX] = await page.$eval('.lod-outline-dd-panel', (p) =>
    ['.lod-outline-link', '.lod-outline-top'].map((s) => {
      const e = p.querySelector(s)
      return e.getBoundingClientRect().left + parseFloat(getComputedStyle(e).paddingLeft)
    }),
  )
  assert.ok(Math.abs(linkX - topX) <= 2, `目录条目应与"返回顶部"左对齐：${linkX} vs ${topX}`)
  await page.click('.lod-outline-dd-btn')
  assert.equal(await page.$('.lod-outline-dd-panel'), null)
  await page.click('.lod-outline-dd-btn')
  await page.click('.lod-outline-dd-panel .lod-outline-link')
  assert.equal(await page.$('.lod-outline-dd-panel'), null)

  assert.equal(await visible(page, '.lod-search-btn'), true)
  assert.deepEqual(errors, [])
  await page.close()

  const g = await open('#/', { width: 375, height: 812 })
  // 单列卡片：简介与进度条之间不应留出大片空白
  const gap = await g.page.$eval('.lod-card', (e) => e.querySelector('.lod-card-meta').getBoundingClientRect().top - e.querySelector('.lod-card-desc').getBoundingClientRect().bottom)
  assert.ok(gap < 60, `窄屏课程卡片空白过多：${gap}px`)
  await g.page.close()
})

const htmlState = (page) =>
  page.evaluate(() => {
    const h = document.documentElement
    return {
      scheme: h.dataset.scheme,
      font: h.dataset.font,
      fs: h.style.getPropertyValue('--fs'),
      course: h.style.getPropertyValue('--course').trim(),
      loaded: [...document.querySelectorAll('style[data-lod-font]')].map((e) => e.dataset.lodFont),
    }
  })

test('课程主题：默认跟随课程的颜色与字体，课程墙卡片使用课程颜色', async () => {
  const { page, errors } = await open(VPN)
  await until(page, () => document.querySelector('style[data-lod-font="hei"]'))
  const st = await htmlState(page)
  assert.equal(st.scheme, 'course')
  assert.equal(st.font, 'hei') // computer-networks 的 frontmatter 选定思源黑体
  assert.equal(st.course, '#2f6b55')
  assert.deepEqual(st.loaded, ['hei'], '只加载当前使用的字体')
  // 横条为课程颜色的浅底深字，颜色由课程颜色算出
  const hue = await page.$eval('.lod-band', (e) => { const [r, g, b] = getComputedStyle(e).color.match(/[\d.]+/g).map(Number); return g > b && b > r })
  assert.ok(hue, '横条文字应为课程的绿色')
  await page.evaluate(() => (location.hash = '#/'))
  await page.waitForSelector('.lod-card')
  assert.equal(await page.$eval('.lod-card-cover', (e) => getComputedStyle(e).backgroundColor), 'rgb(47, 107, 85)')
  assert.equal(await page.$('.lod-band'), null, '课程墙不显示课程横条')
  assert.deepEqual(errors, [])
  await page.close()
})

test('阅读设置：选择配色、字体、字号后立即生效，字体按需加载，刷新后保持，Esc 关闭', async () => {
  const { page, errors } = await open(VPN)
  await page.click('.lod-set-btn')
  assert.equal(await visible(page, '.lod-settings'), true)
  assert.match(await page.$eval('.lod-settings', (e) => e.textContent), /本课程为思源黑体/)
  const pick = (name, i) => page.$$eval(`.lod-settings input[name="${name}"]`, (els, i) => els[i].click(), i)
  await pick('scheme', 2) // 靛蓝与琥珀
  await pick('font', 2) // 思源宋体
  await pick('size', 3) // 特大
  await until(page, () => document.querySelector('style[data-lod-font="song"]'))
  let st = await htmlState(page)
  assert.equal(st.scheme, 'indigo')
  assert.equal(st.font, 'song')
  assert.equal(st.fs, '20px')
  assert.equal(await page.$eval('.lod-doc p', (e) => getComputedStyle(e).fontSize), '20px')
  assert.match(await page.$eval('.lod-doc p', (e) => getComputedStyle(e).fontFamily), /LOD Song/)
  assert.equal(await page.$eval('.lod-hnum', (e) => getComputedStyle(e).color), 'rgb(51, 70, 184)')
  await page.keyboard.press('Escape')
  assert.equal(await page.$('.lod-settings'), null)

  await page.reload({ waitUntil: 'load' })

  // 节的正文按需加载（app/content.js），等加载完成

  await page.waitForFunction(() => document.querySelector('#app > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
  await page.waitForSelector('.lod-top')
  await until(page, () => document.querySelector('style[data-lod-font="song"]'))
  st = await htmlState(page)
  assert.deepEqual([st.scheme, st.font, st.fs], ['indigo', 'song', '20px'])

  // 改回跟随课程
  await page.click('.lod-set-btn')
  await pick('scheme', 0)
  await pick('font', 0)
  st = await htmlState(page)
  assert.deepEqual([st.scheme, st.font], ['course', 'hei'])
  // 点击面板以外的地方关闭
  await page.mouse.click(600, 600)
  assert.equal(await page.$('.lod-settings'), null)
  assert.deepEqual(errors, [])
  await page.evaluate(() => localStorage.removeItem('lod-settings'))
  await page.close()
})

test('阅读设置：四种字体文件都能加载；窄屏下面板不超出屏幕', async () => {
  const { page, errors } = await open(VPN, { width: 375, height: 812 })
  await page.click('.lod-set-btn')
  for (const [i, key] of [[1, 'hei'], [2, 'song'], [3, 'kai'], [4, 'cmu']]) {
    await page.$$eval('.lod-settings input[name="font"]', (els, i) => els[i].click(), i)
    await until(page, (k) => document.querySelector(`style[data-lod-font="${k}"]`), key)
  }
  await page.evaluate(() => document.fonts.ready)
  const families = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')))
  for (const f of ['LOD Song', 'LOD Kai', 'LOD Hei', 'CMU Serif']) assert.ok(families.includes(f), `${f} 未加载成功`)
  const r = await page.$eval('.lod-settings', (e) => e.getBoundingClientRect().toJSON())
  assert.ok(r.left >= 0 && r.right <= 375 && r.bottom <= 812, JSON.stringify(r))
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  assert.deepEqual(errors, [])
  await page.evaluate(() => localStorage.removeItem('lod-settings'))
  await page.close()
})

test('阅读设置：面板滚动到中间时，标题行上方与两侧不露出选项', async () => {
  const { page } = await open(VPN, { width: 390, height: 600 })
  await page.click('.lod-set-btn')
  const leaks = await page.$eval('.lod-settings', async (panel) => {
    const body = panel.querySelector('.lod-set-body')
    if (body.scrollHeight <= body.clientHeight) return ['面板无需滚动，测试条件不成立']
    body.scrollTop = 60
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const p = panel.getBoundingClientRect()
    const h = panel.querySelector('.lod-set-head').getBoundingClientRect()
    const out = []
    // 在面板顶边到标题行底边之间，沿整个宽度取点：命中的元素必须属于标题行
    for (let y = p.top + 1; y < h.bottom - 1; y += 3)
      for (let x = p.left + 2; x < p.right - 12; x += 8) {
        const e = document.elementFromPoint(x, y)
        if (e && panel.contains(e) && !e.closest('.lod-set-head') && e !== panel) out.push(`${Math.round(x)},${Math.round(y)} ${e.className || e.tagName}`)
      }
    return out
  })
  assert.deepEqual(leaks.slice(0, 5), [])
  await page.close()
})

test('不使用浏览器自带外观的组件：无下拉框、无 title 提示，单选框与滚动条为自定义样式', async () => {
  const { page, errors } = await open(VPN)
  await page.waitForSelector('.lod-kp-chip')
  await page.click('.lod-set-btn')
  await page.waitForSelector('.lod-settings')
  for (const hash of [VPN, '#/computer-networks', '#/progress', '#/']) {
    await page.evaluate((h) => (location.hash = h), hash)
    await page.waitForSelector('.lod-main > *')
    const found = await page.evaluate(() => ({
      select: document.querySelectorAll('select, datalist, details').length,
      // iframe 的 title 是给读屏软件用的说明，不弹出提示
      title: [...document.querySelectorAll('[title]')].filter((e) => e.tagName !== 'IFRAME').map((e) => e.className || e.tagName),
      native: [...document.querySelectorAll('input')].filter((e) => {
        const s = getComputedStyle(e)
        const hidden = e.hidden || s.display === 'none' || s.opacity === '0'
        return !hidden && !['text', 'search'].includes(e.type) && s.appearance !== 'none'
      }).map((e) => e.type),
      scrollbar: getComputedStyle(document.documentElement).scrollbarWidth,
    }))
    assert.deepEqual(found, { select: 0, title: [], native: [], scrollbar: 'thin' }, hash)
  }
  assert.deepEqual(errors, [])
  await page.close()
})

test('提示气泡：图标按钮悬停时显示自定义提示；窄屏时同样有提示，且不超出屏幕', async () => {
  const { page, errors } = await open(VPN)
  // 状态标签在第二次渲染时才放入正文；等它出现，确保首次渲染后挂上的提示层监听已就绪
  await page.waitForSelector('.lod-kp-chip')
  await page.hover('.lod-set-btn')
  await page.waitForSelector('.lod-tip')
  assert.equal(await page.$eval('.lod-tip', (e) => e.textContent), '阅读设置')
  await page.setViewport({ width: 375, height: 700 })
  await page.mouse.move(0, 300)
  await page.hover('.lod-share-btn')
  // CI 的无头 Chrome 中，改变视口后模拟的悬停有时不触发；记录鼠标下的元素以便排查，再用键盘聚焦检查（聚焦同样显示提示）
  if (!(await page.waitForSelector('.lod-tip', { timeout: 1500 }).catch(() => null))) {
    console.log('悬停未显示提示：', await page.evaluate(() => {
      const r = document.querySelector('.lod-share-btn').getBoundingClientRect()
      const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return { innerWidth, under: e && (e.className.baseVal ?? e.className) }
    }))
    await page.mouse.move(0, 300)
    await page.keyboard.press('Shift') // 先按一次键，使随后的聚焦算作键盘操作（:focus-visible），才会显示提示
    await page.focus('.lod-share-btn')
    await page.waitForSelector('.lod-tip')
  }
  assert.equal(await page.$eval('.lod-tip', (e) => e.textContent), '分享与导出')
  const r = await page.$eval('.lod-tip', (e) => e.getBoundingClientRect().toJSON())
  assert.ok(r.left >= 0 && r.right <= 375 && r.top >= 0, JSON.stringify(r))
  assert.deepEqual(errors, [])
  await page.close()
})

test('课程首页：多条其他参考上下排列，宽屏与窄屏都不超出正文', async () => {
  for (const width of [1440, 390]) {
    const { page } = await open('#/computer-networks', { width })
    await page.waitForSelector('.lod-meta dd')
    const r = await page.evaluate(() => {
      const dds = [...document.querySelectorAll('.lod-meta div:first-child dd')].map((d) => d.getBoundingClientRect())
      const box = document.querySelector('.lod-course').getBoundingClientRect()
      return { n: dds.length, lefts: new Set(dds.map((d) => Math.round(d.left))).size, stacked: dds.every((d, i) => i === 0 || d.top >= dds[i - 1].bottom - 1), inside: dds.every((d) => d.right <= box.right + 1), scroll: document.documentElement.scrollWidth > innerWidth }
    })
    assert.ok(r.n >= 2, `其他参考应有至少 2 条，实为 ${r.n}`)
    assert.equal(r.lefts, 1, `${width}px：各条参考应左对齐在同一列`)
    assert.ok(r.stacked, `${width}px：各条参考应上下排列`)
    assert.ok(r.inside && !r.scroll, `${width}px：参考不应超出正文`)
    await page.close()
  }
})

test('英文课程：正文 lang 为 en，段首不缩进，左对齐、不断词', async () => {
  const { page } = await open('#/computer-networks/security/ipsec-vpn')
  await page.waitForSelector('.lod-doc p')
  const r = await page.evaluate(() => {
    const doc = document.querySelector('.lod-doc')
    const zh = { lang: doc.getAttribute('lang') }
    doc.lang = 'en' // 示例课程为中文，这里把正文标为英文，检查英文正文的样式
    const p = doc.querySelector('p'), s = getComputedStyle(p)
    return { zh, indent: s.textIndent, hyphens: s.hyphens, align: s.textAlign }
  })
  assert.equal(r.zh.lang, 'zh-CN', '正文总是写明自己的语言，界面语言可与之不同')
  assert.equal(r.indent, '0px')
  assert.equal(r.hyphens, 'manual')
  assert.equal(r.align, 'left')
  await page.close()
})

// ---------- 按需加载（app/content.js、lib/split.mjs） ----------

test('按需加载：index.html 不含各节正文；打开某节只加载本课程的文件，搜索索引在打开搜索时才加载', async () => {
  const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8')
  assert.ok(!html.includes('ESP 加在每个分组上的开销占比为'), 'index.html 中不应有正文')
  const files = fs.readdirSync(path.join(site, 'content'))
  assert.ok(files.some((f) => /^course-computer-networks-[0-9a-f]{10}\.js$/.test(f)), files.join(', '))
  assert.ok(files.some((f) => /^search-[0-9a-f]{10}\.js$/.test(f)), files.join(', '))

  const loaded = (page) => page.$$eval('script[src^="content/"]', (s) => s.map((x) => x.getAttribute('src').replace(/-[0-9a-f]+\.js$/, '')))
  const g = await open('#/')
  assert.deepEqual(await loaded(g.page), [], '首页不加载任何课程的正文')
  assert.deepEqual(g.errors, [])
  await g.page.close()

  const { page, errors } = await open(VPN)
  assert.deepEqual(await loaded(page), ['content/course-computer-networks'])
  assert.ok(await page.$('.lod-doc mjx-container'), '正文已显示')
  await page.click('.lod-search-btn')
  await until(page, () => !document.querySelector('.lod-search .lod-search-empty')?.textContent.includes('正在加载'))
  await page.type('.lod-search-input', 'IPsec')
  await until(page, () => document.querySelectorAll('.lod-search-item').length > 0)
  // 搜索加载标题索引与各课程的正文，不加载其他课程的节内容
  assert.deepEqual((await loaded(page)).sort(), ['content/course-computer-networks', 'content/search', 'content/search-computer-networks', 'content/search-questions'])
  assert.deepEqual(errors, [])
  await page.close()
})

test('按需加载失败：节标题照常显示，正文处提示无法加载并提供「重试」按钮；搜索同样；窄屏不溢出', async () => {
  // 复制一份本地网页，删掉课程与搜索的文件，模拟加载失败
  const copy = path.resolve('.cache', 'test-tmp', 'site-missing')
  fs.rmSync(copy, { recursive: true, force: true })
  fs.cpSync(site, copy, { recursive: true })
  for (const f of fs.readdirSync(path.join(copy, 'content'))) fs.rmSync(path.join(copy, 'content', f))
  const page = await browser.newPage()
  await page.setViewport({ width: 375, height: 812 })
  await page.goto(pathToFileURL(path.join(copy, 'index.html')).href + VPN, { waitUntil: 'load' })
  await page.waitForSelector('.lod-sec-title')
  await until(page, () => document.querySelector('.lod-load-failed'))
  const r = await page.evaluate(() => ({
    title: document.querySelector('.lod-sec-title').textContent,
    text: document.querySelector('.lod-load-failed').textContent,
    retry: document.querySelector('.lod-load-failed button.lod-btn')?.textContent,
    scroll: document.documentElement.scrollWidth > innerWidth,
  }))
  assert.match(r.title, /IPsec/)
  assert.match(r.text, /无法加载本节内容/)
  assert.equal(r.retry, '重试')
  assert.equal(r.scroll, false)

  // 文件恢复后点「重试」即显示正文
  fs.cpSync(path.join(site, 'content'), path.join(copy, 'content'), { recursive: true })
  await page.click('.lod-load-failed button')
  await until(page, () => document.querySelector('.lod-doc mjx-container'))

  fs.rmSync(path.join(copy, 'content'), { recursive: true })
  await page.goto(pathToFileURL(path.join(copy, 'index.html')).href + '#/', { waitUntil: 'load' })
  await page.reload({ waitUntil: 'load' })
  await page.waitForSelector('.lod-search-btn')
  await page.click('.lod-search-btn')
  await until(page, () => document.querySelector('.lod-search .lod-load-failed'))
  assert.match(await page.$eval('.lod-search .lod-load-failed', (e) => e.textContent), /无法加载搜索索引.*重试/)
  await page.close()
  fs.rmSync(copy, { recursive: true, force: true })
})

// ---------- 搜索：标题索引先到，各课程的正文陆续并入（lib/split.mjs、app/Search.jsx） ----------

/** 打开页面，并扣住各课程的搜索正文文件，调用 window.__release() 时才真正加载 */
async function openHeld(hash, opts) {
  const page = await browser.newPage()
  await page.evaluateOnNewDocument(() => {
    const held = []
    const append = Node.prototype.appendChild
    Node.prototype.appendChild = function (n) {
      if (n.tagName === 'SCRIPT' && /content\/search-.+-[0-9a-f]{10}\.js$/.test(n.getAttribute('src') || '')) {
        held.push(n)
        return n
      }
      return append.call(this, n)
    }
    window.__release = () => held.splice(0).forEach((n) => append.call(document.head, n))
  })
  await page.setViewport({ width: opts?.width ?? 1440, height: opts?.height ?? 900 })
  await page.goto(base + hash, { waitUntil: 'load' })
  await page.waitForSelector('.lod-search-btn')
  return page
}

test('搜索：正文加载期间先给出标题与小标题中的结果并显示进度；正文到达后补上正文结果，所选结果不变', async () => {
  const page = await openHeld('#/')
  await page.click('.lod-search-btn')
  await until(page, () => document.querySelector('.lod-search-status'))
  assert.match(await page.$eval('.lod-search-status', (e) => e.textContent), /正在加载正文（已加载 0 \/ 2）/)

  // 只出现在正文中的词：正文未到时提示仍在搜索，而不是「无相关结果」
  await page.type('.lod-search-input', '开销占比')
  assert.match(await page.$eval('.lod-search-list', (e) => e.textContent), /标题与小标题中暂无结果，正在搜索正文/)
  assert.doesNotMatch(await page.$eval('.lod-search-list', (e) => e.textContent), /无相关结果/)

  // 标题与小标题中也有的词：先给出结果；选中第二条后正文到达，所选的仍是同一条
  await page.$eval('.lod-search-input', (i) => i.select())
  await page.type('.lod-search-input', '分组') // 示例数据中：小标题命中 2 条，正文中另有 3 条
  await until(page, () => document.querySelectorAll('.lod-search-item').length >= 2)
  const before = await page.$$eval('.lod-search-item', (as) => as.map((a) => a.getAttribute('href')))
  await page.keyboard.press('ArrowDown')
  const chosen = await page.$eval('.lod-search-item.is-selected', (a) => a.getAttribute('href'))
  assert.equal(chosen, before[1])
  await page.evaluate(() => window.__release())
  await until(page, () => !document.querySelector('.lod-search-status'))
  const after = await page.$$eval('.lod-search-item', (as) => as.map((a) => a.getAttribute('href')))
  assert.ok(after.length > before.length, `正文中的结果应补上：${before.length} → ${after.length}`)
  assert.equal(await page.$eval('.lod-search-item.is-selected', (a) => a.getAttribute('href')), chosen)

  await page.$eval('.lod-search-input', (i) => i.select())
  await page.type('.lod-search-input', '开销占比')
  await until(page, () => document.querySelector('.lod-search-item'))
  assert.match(await page.$eval('.lod-search-item', (a) => a.getAttribute('href')), /ipsec-vpn/)
  await page.close()
})

test('搜索：正文加载中的状态行在窄屏、结果超长、列表滚动到中间时都不溢出、不被滚走', async () => {
  for (const width of [375, 1440]) {
    const page = await openHeld('#/', { width, height: 700 })
    await page.click('.lod-search-btn')
    await until(page, () => document.querySelector('.lod-search-status'))
    // 结果超长：一个几乎处处命中的词，再把结果列表滚动到中间
    await page.type('.lod-search-input', 'i')
    await until(page, () => document.querySelectorAll('.lod-search-item').length > 3)
    const r = await page.evaluate(() => {
      const list = document.querySelector('.lod-search-list')
      list.scrollTop = (list.scrollHeight - list.clientHeight) / 2
      const st = document.querySelector('.lod-search-status').getBoundingClientRect()
      const panel = document.querySelector('.lod-search-panel').getBoundingClientRect()
      const l = list.getBoundingClientRect()
      const bar = document.querySelector('.lod-search-progress').getBoundingClientRect()
      return {
        scrollable: list.scrollHeight > list.clientHeight,
        statusInPanel: st.left >= panel.left - 0.5 && st.right <= panel.right + 0.5 && st.top >= panel.top && st.height > 0,
        statusAboveList: st.bottom <= l.top + 0.5,
        bar: bar.width,
        hscroll: document.documentElement.scrollWidth > innerWidth || list.scrollWidth > list.clientWidth,
      }
    })
    assert.equal(r.statusInPanel, true, `宽 ${width}：状态行超出面板`)
    assert.equal(r.statusAboveList, true, `宽 ${width}：状态行被结果列表盖住或滚走`)
    assert.equal(r.bar, 0, '尚无正文到达时进度线长度为 0')
    assert.equal(r.hscroll, false, `宽 ${width}：出现横向滚动`)
    await page.close()
  }
})

test('搜索：某门课程的正文无法加载时，仍按标题搜索并提示，「重试」后补上；窄屏不溢出', async () => {
  const copy = path.resolve('.cache', 'test-tmp', 'site-search-text')
  fs.rmSync(copy, { recursive: true, force: true })
  fs.cpSync(site, copy, { recursive: true })
  const dir = path.join(copy, 'content')
  const textFile = fs.readdirSync(dir).find((f) => /^search-computer-networks-[0-9a-f]{10}\.js$/.test(f))
  const saved = fs.readFileSync(path.join(dir, textFile))
  fs.rmSync(path.join(dir, textFile))
  const page = await browser.newPage()
  await page.setViewport({ width: 375, height: 812 })
  await page.goto(pathToFileURL(path.join(copy, 'index.html')).href + '#/', { waitUntil: 'load' })
  await page.waitForSelector('.lod-search-btn')
  await page.click('.lod-search-btn')
  await until(page, () => document.querySelector('.lod-search-status.is-failed'))
  const r = await page.evaluate(() => {
    const st = document.querySelector('.lod-search-status.is-failed')
    const b = st.querySelector('button.lod-btn').getBoundingClientRect()
    const p = document.querySelector('.lod-search-panel').getBoundingClientRect()
    return { text: st.textContent, inside: b.right <= p.right + 0.5 && b.left >= p.left, hscroll: document.documentElement.scrollWidth > innerWidth }
  })
  assert.match(r.text, /1 门课程的正文无法加载，这些内容暂只搜索标题与小标题。.*重试/)
  assert.equal(r.inside, true, '「重试」按钮超出面板')
  assert.equal(r.hscroll, false)
  await page.type('.lod-search-input', '安全关联')
  await until(page, () => document.querySelector('.lod-search-item'))
  await page.$eval('.lod-search-input', (i) => i.select())
  await page.type('.lod-search-input', '开销占比')
  assert.match(await page.$eval('.lod-search-list', (e) => e.textContent), /无相关结果/)

  fs.writeFileSync(path.join(dir, textFile), saved)
  await page.click('.lod-search-status button')
  await until(page, () => !document.querySelector('.lod-search-status') && document.querySelector('.lod-search-item'))
  await page.close()
  fs.rmSync(copy, { recursive: true, force: true })
})

test('正文：公式、长代码前的词距不被拉开（各种宽度与英文正文）', async () => {
  for (const [width, lang] of [[1440, null], [1100, 'en'], [768, 'en'], [375, null], [375, 'en']]) {
    const { page } = await open(VPN, { width })
    await page.waitForSelector('.lod-doc p')
    const wide = await page.evaluate((lang) => {
      const doc = document.querySelector('.lod-doc')
      if (lang) doc.lang = lang
      // 行末放不下的长公式会整个移到下一行，两端对齐时上一行的词距随之拉大：在每段中插入一个这样的公式
      for (const p of doc.querySelectorAll('p')) p.insertAdjacentHTML('beforeend', ' as we can see here from the long result <span style="display:inline-block;width:250px">x</span> follows')
      const out = []
      const walk = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      for (let n; (n = walk.nextNode()); ) {
        if (n.parentElement.closest('pre, svg, mjx-container, table')) continue
        const size = parseFloat(getComputedStyle(n.parentElement).fontSize)
        for (const m of n.data.matchAll(/(?<=\S) (?=\S)/g)) {
          range.setStart(n, m.index)
          range.setEnd(n, m.index + 1)
          const w = range.getBoundingClientRect().width
          if (w > size * 0.5) out.push(`${Math.round(w)}px：${n.data.slice(Math.max(0, m.index - 12), m.index + 12)}`)
        }
      }
      return out
    }, lang)
    assert.deepEqual(wide.slice(0, 5), [], `宽 ${width}${lang ? ' ' + lang : ''}`)
    await page.close()
  }
})

test('正文：长公式供读屏使用的隐藏部分不把手机上的整页撑宽', async () => {
  const { page } = await open(VPN, { width: 390, height: 844 })
  const r = await page.evaluate(() => {
    const p = document.querySelector('.lod-doc p')
    const text = 'x+'.repeat(60) + 'x'
    p.insertAdjacentHTML(
      'beforeend',
      `<mjx-container class="MathJax" jax="SVG"><svg width="20ex" height="2ex"></svg><mjx-assistive-mml unselectable="on" display="inline"><math><mrow>${text.replace(/x|\+/g, (c) => (c === 'x' ? '<mi>x</mi>' : '<mo>+</mo>'))}</mrow></math></mjx-assistive-mml></mjx-container>`,
    )
    return { sw: document.documentElement.scrollWidth, w: document.documentElement.clientWidth }
  })
  assert.equal(r.sw, r.w)
  await page.close()
})

test('三线表：上、中、下三条线等长；窄屏时整页不横向滚动', async () => {
  for (const width of [1440, 768, 375]) {
    const { page } = await open(VPN, { width })
    const r = await page.evaluate(() => ({
      gaps: [...document.querySelectorAll('.lod-doc table')].map((t) => Math.round(t.scrollWidth - t.querySelector('thead tr').getBoundingClientRect().width)),
      sw: document.documentElement.scrollWidth > innerWidth,
    }))
    assert.ok(r.gaps.length > 0)
    assert.ok(r.gaps.every((g) => Math.abs(g) <= 1), `宽 ${width}：${r.gaps}`)
    assert.equal(r.sw, false)
    await page.close()
  }
})
