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
  assert.deepEqual(Object.keys(main).sort(), ['courses', 'files', 'glyphs', 'site'])
  assert.equal(files.length, 3)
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
