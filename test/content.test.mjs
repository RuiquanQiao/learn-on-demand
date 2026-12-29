import './zh.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { usedGlyphs } from '../lib/math.mjs'
import { renderSection, slugify } from '../lib/render.mjs'
import { buildContent } from '../lib/content.mjs'
import { search, snippet, splitByHeadings } from '../lib/search-index.mjs'
import { parseHash, resolve, href } from '../app/route.js'
import { scaffold } from '../lib/scaffold.mjs'

function tmpDir() {
  const base = path.resolve('.cache', 'test-tmp')
  fs.mkdirSync(base, { recursive: true })
  return fs.mkdtempSync(path.join(base, 'r-'))
}

const opts = { route: 'net/sec/vpn', number: '8.7' }

test('二级标题按节号编号，并生成本节目录', () => {
  const r = renderSection('## 隧道：把分组装进分组\n\n正文\n\n### 细节\n\n## 第二个', opts)
  assert.deepEqual(
    r.outline.map((h) => [h.level, h.num, h.text]),
    [
      [2, '8.7.1', '隧道：把分组装进分组'],
      [3, '8.7.1.1', '细节'],
      [2, '8.7.2', '第二个'],
    ],
  )
  assert.match(
    r.html,
    /<h2 id="隧道-把分组装进分组"><span class="lod-hnum">8\.7\.1<\/span>隧道：把分组装进分组<\/h2>/,
  )
})

test('小标题含引号、&、尖括号时，目录文本是原字符而不是 HTML 实体（不重复还原），正文仍转义', async () => {
  const r = renderSection('## Why "attack move" matters {#a}\n\n## A & B\n\n## `<script>` 与 `<!--`\n\n### 写作 `&quot;` 与 `&#39;`\n', opts)
  assert.deepEqual(
    r.outline.map((h) => h.text),
    ['Why "attack move" matters', 'A & B', '<script> 与 <!--', '写作 &quot; 与 &#39;'],
  )
  assert.ok(!r.html.includes('<script>') && r.html.includes('&lt;script&gt;'))
  // 目录与搜索结果中的小标题一致
  assert.deepEqual(
    splitByHeadings(r.html).slice(1).map((s) => s.h.replace(/^[\d.]+\s*/, '')),
    r.outline.map((h) => h.text),
  )
  // 以往按标题文字生成的锚点（legacy，用于迁移旧学习记录）与渲染出的锚点相同
  assert.equal(slugify(r.outline[1].text), r.outline[1].id)
  // 内联进网页的 JSON 中没有会改变脚本解析状态的字符，且解析后与原值相同
  const { inlineJson } = await import('../lib/split.mjs')
  const v = { t: '<script> <!-- </script> <b>' }
  assert.doesNotMatch(inlineJson(v), /<\/?script|<!--/i)
  assert.deepEqual(JSON.parse(inlineJson(v)), v)
})

test('小标题可用二至六级：三级编号 8.7.1.1，四级及以下不编号；各级都有锚点、进本节目录；二级之前的三级不编号', () => {
  const r = renderSection('### 引言中的小标题\n\n## 甲 {#a}\n\n### 甲一\n\n#### 甲一一 {#a11}\n\n##### 五级\n\n###### 六级\n\n### 甲二\n\n## 乙\n\n### 乙一', opts)
  assert.deepEqual(
    r.outline.map((h) => [h.level, h.num, h.text]),
    [
      [3, '', '引言中的小标题'],
      [2, '8.7.1', '甲'],
      [3, '8.7.1.1', '甲一'],
      [4, '', '甲一一'],
      [5, '', '五级'],
      [6, '', '六级'],
      [3, '8.7.1.2', '甲二'],
      [2, '8.7.2', '乙'],
      [3, '8.7.2.1', '乙一'],
    ],
  )
  assert.match(r.html, /<h4 id="a11">甲一一<\/h4>/)
  assert.match(r.html, /<h6 id="六级">六级<\/h6>/)
  assert.match(r.html, /<h3 id="甲一"><span class="lod-hnum">8\.7\.1\.1<\/span>甲一<\/h3>/)
  // 搜索可直达任一级小标题
  assert.deepEqual(splitByHeadings(r.html).map((p) => p.a).filter(Boolean).length, 9)
})

test('本节目录：二级、三级始终显示，四级及以下只在正在读的知识点之下显示', async () => {
  const { visibleHeadings } = await import('../lib/outline.mjs')
  const o = [[2, 'a'], [3, 'a1'], [4, 'a11'], [5, 'a111'], [2, 'b'], [3, 'b1'], [4, 'b11']].map(([level, id]) => ({ level, id }))
  const ids = (active) => visibleHeadings(o, active).map((h) => h.id)
  assert.deepEqual(ids('a'), ['a', 'a1', 'a11', 'a111', 'b', 'b1'])
  assert.deepEqual(ids('a111'), ['a', 'a1', 'a11', 'a111', 'b', 'b1'])
  assert.deepEqual(ids('b1'), ['a', 'a1', 'b', 'b1', 'b11'])
  assert.deepEqual(ids('不存在'), ['a', 'a1', 'b', 'b1'])
})

test('导出的 Markdown：二级、三级小标题补编号，与网页一致', async () => {
  const { sectionMarkdown } = await import('../lib/export.mjs')
  const out = sectionMarkdown('## 甲 {#a}\n\n### 甲一\n\n#### 深层 {#d}\n\n## 乙\n\n### 乙一', { route: 'net/sec/vpn', number: '8.7', title: 'VPN', courseTitle: '网络', chapterNumber: 8, chapterTitle: '安全' })
  for (const h of ['## 8.7.1　甲', '### 8.7.1.1　甲一', '#### 深层', '## 8.7.2　乙', '### 8.7.2.1　乙一']) assert.ok(out.split('\n').includes(h), h + '\n' + out)
})

test('重复的小标题得到不同的锚点', () => {
  const r = renderSection('## 例子\n\n## 例子', opts)
  const ids = r.outline.map((h) => h.id)
  assert.equal(new Set(ids).size, 2)
})

test('slugify 保留中文与英文，去掉中英文标点', () => {
  assert.equal(slugify('IPsec：在网络层提供安全'), 'ipsec-在网络层提供安全')
  assert.equal(slugify('  A, B (C)  '), 'a-b-c')
  assert.equal(slugify('？？'), 'section')
})

test('站内链接改为 # 路由，页内锚点补上本节路由，失效链接被报告', () => {
  const routes = new Set(['net/sec/tls'])
  const r = renderSection('[TLS](/net/sec/tls) [锚点](#x) [外链](https://a.b/c) [坏链](/net/none)', {
    ...opts,
    routeExists: (t) => routes.has(t),
  })
  assert.match(r.html, /href="#\/net\/sec\/tls"/)
  assert.match(r.html, /href="#\/net\/sec\/vpn#x"/)
  assert.match(r.html, /href="https:\/\/a\.b\/c"/)
  assert.deepEqual(r.broken, ['/net/none'])
})

test('Demo 标签渲染为嵌入框，路径改为相对路径', () => {
  const r = renderSection('<Demo src="/demos/a.html" title="演示：甲" :height="300" />\n', opts)
  assert.match(r.html, /<iframe src="demos\/a\.html" title="演示：甲" style="height:300px"/)
  assert.match(r.html, /data-tip="lod-ui:openTab"/)
})

test('提示框、公式正常渲染', () => {
  const r = renderSection('::: tip 面试提示\n内容\n:::\n\n$$a^2$$\n\n行内 $b$', opts)
  assert.match(r.html, /<div class="lod-callout lod-callout-tip"><p class="lod-callout-title">面试提示<\/p>/)
  assert.equal((r.html.match(/<mjx-container/g) || []).length, 2)
  const plain = renderSection('::: warning\n内容\n:::', opts)
  assert.match(plain.html, /lod-callout-title">注意</)
})

test('公式：字形轮廓只定义一次，公式中用 <use> 引用；每个公式都相同的内联样式移到样式表', () => {
  const r = renderSection('$$a^2 + a$$\n\n行内 $a$ 与 [链接](#x)', opts)
  assert.doesNotMatch(r.html, /<path data-c=/)
  const ids = [...r.html.matchAll(/<use href="#(mjg-[0-9a-f]{8})"/g)].map((m) => m[1])
  assert.ok(ids.length >= 4, r.html.slice(0, 300))
  assert.ok(new Set(ids).size < ids.length, '同一字形（a）应共用一个定义')
  const glyphs = usedGlyphs()
  for (const id of ids) assert.match(glyphs[id] || '', /^M/, id)
  assert.doesNotMatch(r.html, /<mjx-(container|assistive-mml)[^>]* style=/)
  assert.match(r.html, /href="#\/[^"]*#x"/, '页内锚点照常改写')
})

test('搜索：中文词出现在句子中间也能找到，标题命中排在正文命中之前', () => {
  const index = [
    { t: '甲节', r: 'a', c: '', stub: false, s: [{ h: '', a: '', x: '这个约定称为安全关联（SA）。' }] },
    { t: '安全关联', r: 'b', c: '', stub: true, s: [{ h: '', a: '', x: '' }] },
  ]
  const res = search(index, '安全关联')
  assert.deepEqual(res.map((x) => x.page.r), ['b', 'a'])
  assert.deepEqual(search(index, '不存在'), [])
  assert.deepEqual(search(index, '   '), [])
  const parts = snippet('这个约定称为安全关联（SA）。', '安全关联')
  assert.deepEqual(parts.filter((p) => p.hit).map((p) => p.text), ['安全关联'])
})

test('按小标题切分正文，供搜索定位到小标题', () => {
  const parts = splitByHeadings('<p>开头</p><h2 id="a">甲</h2><p>一</p><h3 id="b">乙</h3><p>二</p>')
  assert.deepEqual(parts, [
    { h: '', a: '', x: '开头' },
    { h: '甲', a: 'a', x: '一' },
    { h: '乙', a: 'b', x: '二' },
  ])
})

test('路由解析：课程墙、课程、章、节、未找到，以及中文锚点', () => {
  assert.deepEqual(parseHash(''), { path: '', parts: [], anchor: '' })
  const p = parseHash('#/net/sec/vpn#%E9%9A%A7%E9%81%93')
  assert.equal(p.path, 'net/sec/vpn')
  assert.equal(p.anchor, '隧道')
  assert.equal(href('net/sec', 'x'), '#/net/sec#x')
  const courses = [{ slug: 'net', chapters: [{ slug: 'sec', sections: [{ slug: 'vpn' }] }] }]
  assert.equal(resolve(courses, []).kind, 'gallery')
  assert.equal(resolve(courses, ['net']).kind, 'course')
  assert.equal(resolve(courses, ['net', 'sec']).kind, 'chapter')
  assert.equal(resolve(courses, ['net', 'sec', 'vpn']).kind, 'section')
  assert.equal(resolve(courses, ['net', 'sec', 'nope']).kind, 'missing')
  assert.equal(resolve(courses, ['nope']).kind, 'missing')
  assert.equal(resolve(courses, ['net', 'sec', 'vpn', 'x']).kind, 'missing')
})

test('buildContent：每节都有页面数据与搜索条目，站内失效链接被收集', () => {
  const dir = tmpDir()
  scaffold(
    {
      slug: 'net',
      title: '网络',
      chapters: [{ slug: 'sec', title: '安全', sections: [{ slug: 'vpn', title: 'VPN' }, { slug: 'tls', title: 'TLS' }] }],
    },
    dir,
  )
  fs.writeFileSync(path.join(dir, 'net', 'sec', 'vpn.md'), '---\ntitle: VPN\norder: 10\n---\n\n见 [TLS](/net/sec/tls) 与 [旧页](/net/old)。\n')
  const c = buildContent(dir)
  assert.deepEqual(Object.keys(c.pages).sort(), ['net/sec/tls', 'net/sec/vpn'])
  assert.equal(c.search.length, 3)
  assert.deepEqual(c.broken, ['net/sec/vpn.md → /net/old'])
  assert.equal(c.courses[0].chapters[0].sections[0].status, 'written')
})

test('buildContent：链接指向某节中不存在的小标题时报告失效（点开会停在节首）', () => {
  const dir = tmpDir()
  scaffold({ slug: 'net', title: '网络', chapters: [{ slug: 'sec', title: '安全', sections: [{ slug: 'vpn', title: 'VPN' }, { slug: 'tls', title: 'TLS' }] }] }, dir)
  fs.writeFileSync(path.join(dir, 'net', 'sec', 'tls.md'), '---\ntitle: TLS\norder: 20\n---\n\n## 握手 {#handshake}\n\n正文。\n')
  fs.writeFileSync(path.join(dir, 'net', 'sec', 'vpn.md'), '---\ntitle: VPN\norder: 10\n---\n\n见 [握手](/net/sec/tls#handshake) 与 [旧小标题](/net/sec/tls#gone)。\n')
  assert.deepEqual(buildContent(dir).broken, ['net/sec/vpn.md → /net/sec/tls#gone（net/sec/tls 中没有小标题 #gone）'])
})

test('lod links：列出链接到某节（或其中某个小标题）的各处，带行号；本节自己的链接与公共文件不算', async () => {
  const { linksTo } = await import('../lib/links.mjs')
  const dir = tmpDir()
  scaffold({ slug: 'net', title: '网络', chapters: [{ slug: 'sec', title: '安全', sections: [{ slug: 'vpn', title: 'VPN' }, { slug: 'tls', title: 'TLS' }, { slug: 'ip', title: 'IP' }] }] }, dir)
  fs.writeFileSync(path.join(dir, 'net', 'sec', 'tls.md'), '---\ntitle: TLS\norder: 20\n---\n\n## 握手 {#handshake}\n\n见 [本节](/net/sec/tls#handshake)。\n')
  fs.writeFileSync(path.join(dir, 'net', 'sec', 'vpn.md'), '---\ntitle: VPN\norder: 10\n---\n\n第一行。\n\n见 [握手](/net/sec/tls#handshake)、[TLS](/net/sec/tls.md) 与 ![图](/images/x.png)。\n')
  fs.writeFileSync(path.join(dir, 'net', 'sec', 'ip.md'), '---\ntitle: IP\norder: 30\n---\n\n<a href="/net/sec/tls/">TLS</a>\n')
  const all = linksTo(dir, 'net/sec/tls')
  assert.deepEqual(all.map((l) => [l.from, l.anchor, l.line]).sort(), [['net/sec/ip', '', 6], ['net/sec/vpn', '', 8], ['net/sec/vpn', 'handshake', 8]])
  assert.deepEqual(linksTo(dir, 'net/sec/tls#handshake').map((l) => l.from), ['net/sec/vpn'])
})

test('真实课程内容构建无失效链接', () => {
  const c = buildContent(path.resolve('test/fixtures/data/courses'))
  assert.deepEqual(c.broken, [])
  assert.ok(Object.keys(c.pages).length > 0)
})

test('加粗以中文标点开头或结尾、外侧紧挨汉字时照常加粗（CommonMark 原规则在此失效），英文加粗不受影响', () => {
  const html = renderSection(
    '**回答思路：**先用一句话概括。\n\n只要求**“了解基本概念”**，企业预期新人。\n\n这是**重点**内容，and **bold** text.\n\n不应加粗：2 ** 3',
    opts,
  ).html
  assert.match(html, /<strong>回答思路：<\/strong>先用/)
  assert.match(html, /<strong>“了解基本概念”<\/strong>，/)
  assert.match(html, /<strong>重点<\/strong>/)
  assert.match(html, /<strong>bold<\/strong>/)
  assert.doesNotMatch(html.replace('2 ** 3', ''), /\*\*/)
  assert.match(html, /2 \*\* 3/)
})
