// 界面语言：默认随浏览器，可在阅读设置中切换并保留；英文界面各页没有遗漏的中文，各种宽度都不溢出、不裁切
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'
import { launchOptions } from './browser.mjs'

const base = pathToFileURL(path.resolve('.cache/fixture-data/local-site', 'index.html')).href
const PAGES = ['#/', '#/progress', '#/footprint', '#/computer-networks', '#/computer-networks/security', '#/computer-networks/security/ipsec-vpn', '#/computer-networks/link-layer/introduction', '#/nope']
const HAN = '[\\u3000-\\u303f\\u3400-\\u9fff\\uff00-\\uffef]'

let en, zh
before(async () => {
  ;[en, zh] = await Promise.all([puppeteer.launch(launchOptions({ lang: 'en-US' })), puppeteer.launch(launchOptions())])
})
after(() => Promise.all([en?.close(), zh?.close()]))

const ready = (page) => page.waitForFunction(() => document.querySelector('.lod-main > *') && !document.querySelector('.lod-loading'), { timeout: 5000 })
async function open(browser, hash = '#/', width = 1280) {
  const ctx = await browser.createBrowserContext()
  const page = await ctx.newPage()
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
  await page.setViewport({ width, height: 860 })
  await page.goto(base + hash)
  await ready(page)
  return page
}
const go = async (page, hash) => {
  await page.evaluate((h) => (location.hash = h), hash)
  await new Promise((r) => setTimeout(r, 120))
  await ready(page)
}

test('界面语言随浏览器；阅读设置中切换后立即生效，刷新后保留', async () => {
  const page = await open(en)
  assert.equal(await page.title(), 'Courses | Learn on Demand')
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en')
  await page.click('.lod-set-btn')
  await page.evaluate(() => document.querySelector('input[name="lang"][value="zh"]').click())
  await page.waitForFunction(() => document.title === '全部课程 | 按需学习')
  assert.equal(await page.$eval('.lod-brand', (e) => e.textContent), '按需学习')
  await page.reload()
  await ready(page)
  assert.equal(await page.title(), '全部课程 | 按需学习')
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'zh-CN')
  await page.browserContext().close()
  const p2 = await open(zh)
  assert.equal(await p2.$eval('.lod-brand', (e) => e.textContent), '按需学习')
  await p2.browserContext().close()
})

test('英文界面：各页与各面板中，除书的内容外没有中文', async () => {
  const page = await open(en)
  const left = () =>
    page.evaluate((re) => {
      const han = new RegExp(re)
      // 书的内容：课程、章、节、知识点的标题与正文，提问的原话与标题
      const content = [...document.querySelectorAll('.lod-doc, [lang="zh-CN"]')]
      const out = []
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const e = walker.currentNode.parentElement
        if (!han.test(walker.currentNode.data) || /SCRIPT|STYLE/.test(e.tagName) || content.some((c) => c.contains(e))) continue
        out.push(walker.currentNode.data.trim())
      }
      for (const e of document.querySelectorAll('[aria-label],[data-tip],[placeholder]'))
        if (!content.some((c) => c.contains(e))) for (const a of ['aria-label', 'data-tip', 'placeholder']) if (han.test(e.getAttribute(a) || '')) out.push(`${a}: ${e.getAttribute(a)}`)
      return [...new Set(out)]
    }, HAN)
  // 界面文案中的中文词；书的标题中不会整句出现
  const UI = /全部课程|学习概况|学习足迹|搜索|已编写|未编写|已学会|已掌握|知识点|继续学习|更新于|第 \d+ 章|提问|今天|今日|周[一二三四五六日]|月 \d+ 日|关闭|展开|收起|分享|导出|导入|修订|设置|目录$|上一|下一|尚未|暂无|综合解答|解答|前置|追问|勘误/
  for (const h of PAGES) {
    await go(page, h)
    for (const s of await left()) assert.doesNotMatch(s, UI, `${h}: ${s}`)
  }
  await go(page, '#/computer-networks/security/ipsec-vpn')
  for (const btn of ['.lod-set-btn', '.lod-search-btn', '.lod-top-tools button']) {
    await page.click(btn)
    await new Promise((r) => setTimeout(r, 150))
    for (const s of await left()) if (s !== '简体中文') assert.doesNotMatch(s, UI, `${btn}: ${s}`)
    await page.keyboard.press('Escape')
  }
  const raw = await page.evaluate(() => document.getElementById('app').innerHTML.includes('lod-ui:'))
  assert.equal(raw, false, '构建时留下的按钮名称都已换成文字')
  await page.browserContext().close()
})

test('中英文界面在各种宽度下：顶栏与各页不溢出，封面与卡片的内容不被裁切', async () => {
  await Promise.all(
    [en, zh].flatMap((b) =>
      [320, 390, 481, 560, 641, 768, 901, 1024, 1280].map(async (w) => {
        const page = await open(b, '#/', w)
        for (const h of PAGES.slice(0, 7)) {
          await go(page, h)
          const bad = await page.evaluate(() => {
            const W = document.documentElement.clientWidth
            const out = document.documentElement.scrollWidth > W ? [`页面宽 ${document.documentElement.scrollWidth} > ${W}`] : []
            for (const e of document.querySelectorAll('.lod-top *, .lod-band *, .lod-main .lod-index *'))
              if (e.checkVisibility() && e.getBoundingClientRect().right > W + 1) out.push(`溢出 ${e.getAttribute('class')}`)
            for (const e of document.querySelectorAll('.lod-card, .lod-cover, .lod-stat, .lod-seg span')) if (e.scrollWidth > e.clientWidth + 1) out.push(`裁切 ${e.getAttribute('class')}`)
            const t = [...document.querySelectorAll('.lod-top a, .lod-top button')].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect())
            for (let i = 1; i < t.length; i++) if (t[i].left < t[i - 1].right - 0.5) out.push(`顶栏的项目挤在一起 ${t.map((r) => Math.round(r.left) + '-' + Math.round(r.right))}`)
            // 普通单词不得从中间断开（例如 Writt / en）
            const walk = document.createTreeWalker(document.querySelector('#app'), NodeFilter.SHOW_TEXT)
            while (walk.nextNode()) {
              const n = walk.currentNode
              if (n.parentElement.closest('.lod-doc, svg') || !n.parentElement.checkVisibility()) continue
              for (const m of n.data.matchAll(/(?<![\w/.-])[A-Za-z]{3,16}(?![\w/.-])/g)) {
                const r = document.createRange()
                r.setStart(n, m.index)
                r.setEnd(n, m.index + m[0].length)
                if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) out.push(`单词断开 ${m[0]}`)
              }
            }
            return out.slice(0, 4)
          })
          assert.deepEqual(bad, [], `${await page.title()} 宽 ${w}`)
        }
        await page.click('.lod-set-btn')
        const seg = await page.$$eval('.lod-settings .lod-seg label, .lod-settings .lod-set-option', (e) => e.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent))
        assert.deepEqual(seg, [], `阅读设置 宽 ${w}`)
        await page.browserContext().close()
      }),
    ),
  )
})

test('顶栏标志落在整像素上，当前页以横线标出，切换页面时导航文字不移动', async () => {
  const page = await open(zh)
  const xs = () => page.$$eval('.lod-top-link', (e) => e.map((x) => x.getBoundingClientRect().left))
  const a = await xs()
  assert.equal(await page.$eval('.lod-top-link.is-current', (e) => e.textContent), '全部课程')
  await go(page, '#/footprint')
  assert.deepEqual(await xs(), a)
  const m = await page.$eval('.lod-brand .lod-mark', (e) => e.getBoundingClientRect().toJSON())
  assert.deepEqual([m.width, m.height, m.left % 1, m.top % 1], [26, 26, 0, 0])
  await page.browserContext().close()
})

test('课程进度两部分之间可以换行：卡片很窄时也不超出', async () => {
  const page = await open(en)
  const over = await page.evaluate(() => {
    const el = document.querySelector('.lod-card-meta')
    el.style.width = Math.ceil(Math.max(...[...el.querySelectorAll('.lod-level-part')].map((e) => e.getBoundingClientRect().width))) + 4 + 'px'
    return el.scrollWidth - el.clientWidth
  })
  await page.close()
  assert.ok(over <= 0, `超出 ${over}px`)
})
