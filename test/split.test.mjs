// 网页内容按需加载：index.html 只内联课程结构，各课程正文与搜索索引写成单独的脚本
import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { splitContent } from '../lib/split.mjs'

const sample = () => ({
  courses: [
    { slug: 'net', title: '网络', chapters: [] },
    { slug: 'net-sec', title: '网络安全', chapters: [] },
  ],
  pages: {
    'net/a/x': { html: '<p>甲</p>', outline: [], md: '甲', rev: null },
    'net-sec/b/y': { html: '<p>乙</p>', outline: [], md: '乙', rev: null },
  },
  search: [{ t: '甲', r: 'net/a/x', c: '', stub: false, s: [] }],
  glyphs: { 'mjg-1': 'M0 0' },
  site: 'https://example.com/',
})

/** 运行生成的脚本，取回它交给 window.__lodData 的键与数据 */
function run(source) {
  const got = []
  vm.runInNewContext(source, { window: { __lodData: (k, v) => got.push([k, v]) } })
  return got
}

test('splitContent：内联部分只有课程结构；每门课程一个文件，只含本课程的节（前缀相同的课程不混入）；搜索索引单独一个文件', () => {
  const { main, files } = splitContent(sample())
  assert.deepEqual(Object.keys(main).sort(), ['courses', 'files', 'glyphs', 'lang', 'questions', 'site'])
  assert.equal(files.length, 4) // 两门课程、标题索引、一门课程（net）的搜索正文
  const byName = Object.fromEntries(files.map((f) => [f.name, f.source]))

  const net = run(byName[main.files.courses.net])
  assert.deepEqual(net.map(([k]) => k), ['course:net'])
  assert.deepEqual(Object.keys(net[0][1]), ['net/a/x'])
  const sec = run(byName[main.files.courses['net-sec']])
  assert.deepEqual(Object.keys(sec[0][1]), ['net-sec/b/y'])
  const search = run(byName[main.files.search])
  assert.equal(search[0][0], 'search')
  assert.equal(search[0][1][0].t, '甲')

  for (const name of Object.values(main.files.courses).concat(main.files.search)) assert.match(name, /^content\/[\w-]+-[0-9a-f]{10}\.js$/)
})

test('splitContent：文件名含内容摘要，内容不变时文件名不变，内容改变时文件名随之改变', () => {
  const a = splitContent(sample()).main.files
  assert.deepEqual(splitContent(sample()).main.files, a)
  const changed = sample()
  changed.pages['net/a/x'].html = '<p>甲（修订）</p>'
  const b = splitContent(changed).main.files
  assert.notEqual(b.courses.net, a.courses.net)
  assert.equal(b.courses['net-sec'], a.courses['net-sec'])
  assert.equal(b.search, a.search)
})

// ---------- 搜索索引拆为标题索引与按课程的正文 ----------
import { splitSearch, mergeSearch } from '../lib/split.mjs'
import { search } from '../lib/search-index.mjs'

const index = () => [
  { t: '网络', r: 'net', c: '课程', stub: false, s: [{ h: '', a: '', x: '计算机网络导论' }] },
  { t: 'IPsec', r: 'net/sec/ipsec', c: '网络 › 8.7', stub: false, s: [{ h: '', a: '', x: '开头' }, { h: '安全关联', a: 'sa', x: 'SA 是单向的逻辑连接' }] },
  { t: '拥塞控制', r: 'net/tcp/cc', c: '网络 › 3.6', stub: true, s: [{ h: '', a: '', x: '' }] },
  { t: '网络安全', r: 'net-sec', c: '课程', stub: false, s: [{ h: '', a: '', x: undefined }] },
  { t: '防火墙', r: 'net-sec/a/fw', c: '网络安全 › 1.1', stub: false, s: [{ h: '包过滤', a: 'pf', x: '按规则检查网络分组，SA 无关' }] },
]

test('splitSearch：标题索引不含正文；正文按课程分开，前缀相同的课程不混入', () => {
  const { titles, text } = splitSearch(index())
  assert.ok(titles.every((p) => p.s.every((s) => !('x' in s))))
  assert.deepEqual(titles[1].s, [{ h: '', a: '' }, { h: '安全关联', a: 'sa' }])
  assert.deepEqual(Object.keys(text), ['net', 'net-sec'])
  assert.deepEqual(text.net, [['计算机网络导论'], ['开头', 'SA 是单向的逻辑连接'], ['']])
  assert.equal(text['net-sec'].length, 2)
})

test('mergeSearch：正文全部并回后，任何查询的结果与完整索引的结果相同（含顺序）', () => {
  const { titles, text } = splitSearch(index())
  const merged = mergeSearch(titles, (c) => text[c])
  for (const q of ['网络', 'SA', '安全', '分组 规则', '拥塞', '不存在', 'sa 连接', ''])
    assert.deepEqual(
      search(merged, q).map((r) => [r.page.r, r.sec.a, r.score]),
      search(index(), q).map((r) => [r.page.r, r.sec.a, r.score]),
      q,
    )
})

test('mergeSearch：只加载了部分课程的正文时，其余课程只按标题与小标题命中', () => {
  const { titles, text } = splitSearch(index())
  const merged = mergeSearch(titles, (c) => (c === 'net' ? text[c] : undefined))
  assert.deepEqual(search(merged, '分组').map((r) => r.page.r), []) // net-sec 的正文尚未加载
  assert.deepEqual(search(merged, '包过滤').map((r) => r.page.r), ['net-sec/a/fw']) // 小标题已在标题索引中
  assert.deepEqual(search(merged, '单向').map((r) => r.page.r), ['net/sec/ipsec'])
})

test('splitContent：每门课程一个搜索正文文件；只改一门课程的正文时，其他课程的正文文件名不变', () => {
  const s = () => ({ ...sample(), search: index() })
  const a = splitContent(s()).main.files
  assert.deepEqual(Object.keys(a.searchText), ['net', 'net-sec'])
  for (const n of Object.values(a.searchText)) assert.match(n, /^content\/search-[\w-]+-[0-9a-f]{10}\.js$/)
  const changed = s()
  changed.search[4].s[0].x = '按规则检查网络分组（修订）'
  const b = splitContent(changed).main.files
  assert.equal(b.searchText.net, a.searchText.net)
  assert.notEqual(b.searchText['net-sec'], a.searchText['net-sec'])
  assert.equal(b.search, a.search, '正文改动不影响标题索引')
})
