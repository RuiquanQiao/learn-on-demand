import './zh.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { splitBlocks, contentBlocks, diffBlocks, versionOf } from '../lib/history.mjs'
import { buildContent } from '../lib/content.mjs'

test('splitBlocks 按最外层元素拆分：嵌套、空元素、自闭合的 SVG 路径、块间文字', () => {
  const html = '<p>a<br>b</p>\n<ul><li><p>x</p></li></ul>\n<hr>\n<figure><svg><path d="M0"/><g><path/></g></svg></figure>\n文字\n<!-- 注释 --><h2 id="a">标题</h2>'
  assert.deepEqual(splitBlocks(html), [
    '<p>a<br>b</p>',
    '<ul><li><p>x</p></li></ul>',
    '<hr>',
    '<figure><svg><path d="M0"/><g><path/></g></svg></figure>',
    '文字',
    '<h2 id="a">标题</h2>',
  ])
  assert.deepEqual(contentBlocks('<p>a</p><div class="lod-kp-slot" data-kp="x"></div><p>b</p>'), ['<p>a</p>', '<p>b</p>'])
})

test('diffBlocks：新增、删除、修改分开标出；忽略小标题编号与 id 的变化', () => {
  const old = ['<h2 id="x"><span class="lod-hnum">1.1</span>甲</h2>', '<p>一</p>', '<p>二</p>', '<p>三</p>', '<p>四</p>']
  const cur = ['<h2 id="new-id"><span class="lod-hnum">1.2</span>甲</h2>', '<p>一</p>', '<p>二（改）</p>', '<p>新</p>', '<p>四</p>', '<p>末尾新增</p>']
  // 「二、三」换成「二（改）、新」：两两配对为两处修改
  assert.deepEqual(diffBlocks(old, cur), {
    added: [5],
    modified: [
      { i: 2, old: '<p>二</p>' },
      { i: 3, old: '<p>三</p>' },
    ],
    deleted: [],
  })
  // 删除的块记录原来的位置，旧块中的 id 去掉，以免与正文重复
  assert.deepEqual(diffBlocks(['<p>一</p>', '<h3 id="t">删</h3>', '<p>二</p>'], ['<p>一</p>', '<p>二</p>']), {
    added: [],
    modified: [],
    deleted: [{ at: 1, old: ['<h3>删</h3>'] }],
  })
  assert.deepEqual(diffBlocks(['<p>一</p>', '<p>二</p>'], ['<p>一</p>']).deleted, [{ at: 1, old: ['<p>二</p>'] }])
  assert.deepEqual(diffBlocks([], []), { added: [], modified: [], deleted: [] })
  assert.deepEqual(diffBlocks([], ['<p>一</p>']).added, [0])
})

test('versionOf 只看内容：换行符与首尾空白不同视为同一版本', () => {
  assert.equal(versionOf('a\r\nb\n'), versionOf('a\nb'))
  assert.notEqual(versionOf('a'), versionOf('b'))
})

test('构建时为已编写的节生成修订记录：显示效果相同的版本视同当前版本，提问记录的变化不算修订', () => {
  const file = path.resolve('test/fixtures/data/courses/computer-networks/security/ipsec-vpn.md')
  const now = fs.readFileSync(file, 'utf8')
  const [, fm, body] = /^(---[\s\S]*?---\n)([\s\S]*)$/.exec(now.replace(/\r\n/g, '\n'))
  const paras = body.split('\n\n')
  const i = paras.findIndex((p) => p.startsWith('许多机构'))
  const changed = [...paras]
  changed[i] = '许多机构的网络资源只对内部开放。'
  const removed = paras.filter((_, k) => k !== i + 1)
  const history = (f) =>
    path.resolve(f) === file
      ? [
          { date: '2026-12-06T10:00:00Z', text: now }, // 与当前相同
          { date: '2026-12-05T10:00:00Z', text: fm.replace('questions:', 'questions:\n  - q: 旧的提问\n    date: 2026-12-01') + body }, // 只改了提问记录
          { date: '2026-12-04T10:00:00Z', text: fm + body.replace(/ \{#[a-z0-9-]+\}/g, '') }, // 只少了小标题 ID
          { date: '2026-12-03T10:00:00Z', text: fm + changed.join('\n\n') },
          { date: '2026-12-02T10:00:00Z', text: fm + removed.join('\n\n') },
        ]
      : []
  const { pages } = buildContent('test/fixtures/data/courses', { history })
  const rev = pages['computer-networks/security/ipsec-vpn'].rev
  assert.equal(rev.same.length, 1, '只少了小标题 ID 的版本视同当前版本')
  assert.equal(rev.versions.length, 2)
  const [v1, v2] = rev.versions
  assert.equal(v1.date, '2026-12-03T10:00:00Z')
  assert.deepEqual([v1.added, v1.modified.length, v1.deleted], [[], 1, []])
  assert.match(v1.modified[0].old, /只对内部开放/)
  // 旧版本少了一段，相对旧版本当前多出一段
  assert.deepEqual([v2.added.length, v2.modified.length, v2.deleted.length], [1, 0, 0])
  // 未编写的节没有修订记录
  assert.ok(pages['computer-networks/security/cryptography'])
  assert.equal(pages['computer-networks/security/cryptography'].rev, null)
})

test('contentBlocks 把知识点外层的 section 展开为其中的块；旧版（无 section、无状态标签位置）与新版比较不算修改', async () => {
  const { renderSection } = await import('../lib/render.mjs')
  const md = '引言\n\n## 甲 {#a}\n\n正文一\n\n## 乙 {#b}\n\n正文二\n'
  const now = renderSection(md, { route: 'c/ch/s', number: '1.1' }).html
  const blocks = contentBlocks(now)
  assert.equal(blocks.length, 5)
  assert.ok(blocks.every((b) => !b.startsWith('<section') && !b.includes('lod-kp-')))
  // 旧版构建产物：小标题直接位于正文中，没有状态标签位置与 data-kp
  const old = '<p>引言</p>\n<h2 id="a"><span class="lod-hnum">1.1.1</span>甲</h2>\n<p>正文一</p>\n<h2 id="b"><span class="lod-hnum">1.1.2</span>乙</h2>\n<p>正文二</p>'
  assert.deepEqual(diffBlocks(contentBlocks(old), blocks), { added: [], modified: [], deleted: [] })
})
