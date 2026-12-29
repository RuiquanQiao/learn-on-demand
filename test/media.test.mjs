// 图片与原始手稿：渲染、导出、检查、照片整理、skill 同步
import './zh.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import sharp from 'sharp'
import { renderSection } from '../lib/render.mjs'
import { sectionMarkdown, setSite, SITE_URL } from '../lib/export.mjs'
import { checkCourses } from '../lib/check.mjs'
import { prepareImage } from '../lib/image.mjs'

const opts = { route: 'net/sec/vpn', number: '8.7' }

function tmpDir() {
  const base = path.resolve('.cache', 'test-tmp')
  fs.mkdirSync(base, { recursive: true })
  return fs.mkdtempSync(path.join(base, 'm-'))
}

test('单独成段的图片：路径改为相对路径，带图注与出处，可点击放大，不留 title 属性', () => {
  const r = renderSection('![一块 CPU](/images/cpu.jpg "作者甲，CC BY-SA 4.0")\n', opts)
  assert.match(r.html, /<figure class="lod-figure"><button type="button" class="lod-zoom" data-view="images\/cpu\.jpg"/)
  assert.match(r.html, /<img src="images\/cpu\.jpg" alt="一块 CPU" loading="lazy">/)
  assert.match(r.html, /<figcaption>一块 CPU<span class="lod-credit">作者甲，CC BY-SA 4.0<\/span><\/figcaption>/)
  assert.doesNotMatch(r.html, /\stitle=/)
  assert.deepEqual(r.files, ['images/cpu.jpg'])
})

test('行内图片与外部图片不改为 figure；外部图片路径不变', () => {
  const r = renderSection('文字 ![a](/images/a.png) 文字\n\n![b](https://x.org/b.png)\n', opts)
  assert.match(r.html, /文字 <img src="images\/a\.png" alt="a"> 文字/)
  assert.match(r.html, /data-view="https:\/\/x\.org\/b\.png"/)
  assert.deepEqual(r.files, ['images/a.png'])
})

test('Scan 标签渲染为原始手稿按钮：缩略图、说明、日期，并记入引用的文件', () => {
  const r = renderSection('推导。\n\n<Scan src="/scans/a-1.jpg" title="特征值的推导" date="2026-12-08" />\n\n后文', opts)
  assert.match(r.html, /<div class="lod-scan-row"><button type="button" class="lod-scan" data-view="scans\/a-1\.jpg" data-caption="原始手稿　特征值的推导　2026-12-08">/)
  assert.match(r.html, /<img class="lod-scan-thumb" src="scans\/a-1\.jpg" alt="" loading="lazy">/)
  assert.match(r.html, /<span class="lod-scan-title">特征值的推导<\/span><span class="lod-scan-date">2026-12-08<\/span>/)
  assert.match(r.html, /<p>后文<\/p>/)
  assert.deepEqual(r.files, ['scans/a-1.jpg'])
})

test('Scan 的说明中含引号与尖括号时被转义', () => {
  const r = renderSection('<Scan src="/scans/x.jpg" title="a<b>&amp;" />\n', opts)
  assert.doesNotMatch(r.html, /<b>/)
})

test('导出 Markdown：原始手稿改为指向线上照片的链接，带出处的图片改为线上网址并保留出处', () => {
  setSite('https://example.github.io/learning/')
  const md = sectionMarkdown(
    '![一块 CPU](/images/cpu.jpg "作者甲")\n\n<Scan src="/scans/a.jpg" title="推导" date="2026-12-08" />\n',
    { route: 'net/sec/vpn', number: '8.7', title: '甲', courseTitle: '网', chapterNumber: 8, chapterTitle: '安全' },
  )
  assert.ok(md.includes(`![一块 CPU](${SITE_URL}images/cpu.jpg "作者甲")`))
  assert.ok(md.includes(`[原始手稿：推导：2026-12-08](${SITE_URL}scans/a.jpg)`))
  assert.doesNotMatch(md, /<Scan/)
})

test('check：正文引用的图片、手稿、演示文件不存在时报告', () => {
  const dir = tmpDir()
  const c = path.join(dir, 'net')
  fs.mkdirSync(path.join(c, 'sec'), { recursive: true })
  fs.writeFileSync(path.join(c, 'index.md'), '---\ntitle: 网络\n---\n')
  fs.writeFileSync(path.join(c, 'sec', 'index.md'), '---\ntitle: 安全\norder: 10\n---\n')
  fs.writeFileSync(
    path.join(c, 'sec', 'vpn.md'),
    '---\ntitle: VPN\norder: 10\nstatus: written\n---\n\n## 甲 {#a}\n\n![图](/images/ok.jpg)\n\n<Scan src="/scans/missing.jpg" />\n',
  )
  fs.mkdirSync(path.join(dir, 'public', 'images'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'public', 'images', 'ok.jpg'), 'x')
  const { problems } = checkCourses(dir)
  assert.deepEqual(problems, ['net/sec/vpn.md: 引用的文件 /scans/missing.jpg 不存在，应放在 courses/public/scans/missing.jpg'])
})

test('prepareImage：按 EXIF 方向摆正，长边缩到上限，去掉元数据，透明处补白', async () => {
  const dir = tmpDir()
  const src = path.join(dir, 'in.png')
  // 宽 3000、高 1000，EXIF 方向 6（需顺时针转 90°），带透明通道
  await sharp({ create: { width: 3000, height: 1000, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .png()
    .withMetadata({ orientation: 6 })
    .toFile(src)
  const dest = path.join(dir, 'out', 'a.jpg')
  const r = await prepareImage(src, dest, { max: 600 })
  assert.deepEqual([r.width, r.height], [200, 600])
  const meta = await sharp(dest).metadata()
  assert.equal(meta.format, 'jpeg')
  assert.equal(meta.orientation, undefined)
  assert.equal(meta.exif, undefined)
  const { data } = await sharp(dest).raw().toBuffer({ resolveWithObject: true })
  assert.ok(data[0] > 240, '透明处应补为白色')
})

test('prepareImage：小图不放大；源文件不存在时给出中文错误', async () => {
  const dir = tmpDir()
  const src = path.join(dir, 's.jpg')
  await sharp({ create: { width: 300, height: 200, channels: 3, background: '#888' } }).jpeg().toFile(src)
  const r = await prepareImage(src, path.join(dir, 'o.jpg'))
  assert.deepEqual([r.width, r.height], [300, 200])
  await assert.rejects(prepareImage(path.join(dir, 'none.jpg'), path.join(dir, 'x.jpg')), /找不到文件/)
})

test('lod image 存到 courses/public 下并统一为 .jpg；lod skill 把 skill 复制进数据目录，内容相同时不重写', async () => {
  const dir = tmpDir()
  const lod = (...a) => execFileSync(process.execPath, ['bin/lod.mjs', ...a, '--data', dir], { encoding: 'utf8' })
  fs.writeFileSync(path.join(dir, 'lod.config.json'), '{}')
  fs.mkdirSync(path.join(dir, 'courses'))
  const src = path.join(dir, 'photo.png')
  await sharp({ create: { width: 100, height: 80, channels: 3, background: '#fff' } }).png().toFile(src)
  const out = lod('image', src, 'scans/x-1.png')
  assert.ok(fs.existsSync(path.join(dir, 'courses', 'public', 'scans', 'x-1.jpg')))
  assert.match(out, /正文中引用：\/scans\/x-1\.jpg/)

  assert.match(lod('skill'), /已更新/)
  const copied = fs.readFileSync(path.join(dir, '.claude', 'skills', 'learn-on-demand', 'SKILL.md'), 'utf8')
  assert.equal(copied, fs.readFileSync('skills/learn-on-demand/SKILL.md', 'utf8'))
  assert.match(lod('skill'), /已是最新版本/)
})
