// 为 README 生成示例网页的截图（docs/images/）。用无头浏览器打开示例数据构建出的本地网页，不操作真实的鼠标和键盘。
// 用法：npm run build && node scripts/screenshots.mjs
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import puppeteer from 'puppeteer-core'
import sharp from 'sharp'
import { launchOptions } from '../test/browser.mjs'

const site = pathToFileURL(path.resolve('.cache/fixture-data/local-site/index.html')).href
const out = path.resolve('docs/images')
fs.mkdirSync(out, { recursive: true })
const VPN = '#/computer-networks/security/ipsec-vpn'

// 示例学习记录：近两周陆续学会了几个知识点，另有一个正在学
const day = (n) => new Date(Date.now() - n * 86400000).toISOString()
const log = [
  ['computer-networks:vpn-goals', 'learned', 9],
  ['computer-networks:tunneling', 'learning', 6],
  ['computer-networks:tunneling', 'learned', 3],
  ['computer-networks:ipsec-overview', 'learning', 1],
].map(([k, s, d]) => ({ k, s, t: day(d) }))
const points = Object.fromEntries(log.map((e) => [e.k, { s: e.s, t: e.t }]))
const progress = JSON.stringify({ v: 1, points, log })

const browser = await puppeteer.launch(launchOptions())
try {
  async function shot(name, hash, { width = 1440, height = 900, dark = false, prepare } = {}) {
    const page = await browser.newPage()
    await page.setViewport({ width, height, deviceScaleFactor: 2 })
    await page.evaluateOnNewDocument(
      (p, dark) => {
        localStorage.setItem('lod-progress', p)
        localStorage.setItem('lod-settings', JSON.stringify({ theme: dark ? 'dark' : 'light' }))
        // 本节已读过旧版本，因此显示修订标记
      },
      progress,
      dark,
    )
    await page.goto(site + hash, { waitUntil: 'load' })
    await page.waitForSelector('.lod-top')
    await page.evaluate(() => document.querySelectorAll('img[loading=lazy]').forEach((i) => (i.loading = 'eager')))
    if (prepare) await prepare(page)
    await new Promise((r) => setTimeout(r, 700))
    const png = await page.screenshot()
    await sharp(png).resize({ width: width * 1.5 > 2000 ? 1600 : Math.round(width * 1.5) }).png({ compressionLevel: 9, palette: true, quality: 90 }).toFile(path.join(out, name + '.png'))
    await page.close()
    console.log('已生成', name + '.png')
  }

  await shot('gallery', '#/', { height: 760 })
  await shot('section', VPN + '#tunneling', {
    prepare: (p) => p.evaluate(() => window.scrollBy(0, -60)),
  })
  await shot('revisions', VPN, {
    prepare: async (p) => {
      await p.click('.lod-rev-btn-top')
      await p.waitForSelector('.lod-rev-panel')
      await p.evaluate(() => document.querySelectorAll('.lod-rev-item')[1].click())
      await p.waitForSelector('.lod-rev-mod, .lod-rev-add')
      await p.evaluate(() => document.querySelector('.lod-rev-mod, .lod-rev-add').scrollIntoView({ block: 'center' }))
    },
  })
  await shot('progress', '#/progress', { height: 820 })
  await shot('mobile-dark', VPN + '#tunneling', { width: 390, height: 844, dark: true })
} finally {
  await browser.close()
}
