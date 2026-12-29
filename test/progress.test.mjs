import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyProgress,
  setStatus,
  statusOf,
  learnedOn,
  dailyCounts,
  allPoints,
  countStatuses,
  continueTarget,
  parseProgress,
  mergeProgress,
  dayKey,
  migrateKeys,
  renameCourseKeys,
  levelTotals,
} from '../lib/progress.mjs'
import { renderSection } from '../lib/render.mjs'
import zh from '../app/locales/zh.js'
import { buildContent } from '../lib/content.mjs'

const at = (s) => new Date(s)
const courses = [
  {
    slug: 'net',
    title: '网络',
    chapters: [
      {
        slug: 'sec',
        sections: [
          { slug: 'vpn', points: [{ id: 'a', num: '8.7.1', text: '甲' }, { id: 'b', num: '8.7.2', text: '乙' }] },
          { slug: 'stub', points: [] },
        ],
      },
    ],
  },
  { slug: 'math', title: '数学', chapters: [{ slug: 'c1', sections: [{ slug: 's1', points: [{ id: 'x', num: '1.1.1', text: '丙' }] }] }] },
]
const pts = allPoints(courses)

test('allPoints 按课程顺序列出知识点，键为「课程:ID」', () => {
  assert.deepEqual(pts.map((p) => p.key), ['net:a', 'net:b', 'math:x'])
  assert.equal(pts[0].courseTitle, '网络')
})

test('setStatus 设置与清除状态，不修改原记录；未知状态报错', () => {
  const p0 = emptyProgress()
  const p1 = setStatus(p0, 'k', 'learning', at('2026-12-06T09:00:00'))
  assert.equal(statusOf(p0, 'k'), null)
  assert.equal(statusOf(p1, 'k'), 'learning')
  const p2 = setStatus(p1, 'k', null, at('2026-12-06T10:00:00'))
  assert.equal(statusOf(p2, 'k'), null)
  assert.equal(p2.log.length, 2)
  assert.throws(() => setStatus(p0, 'k', 'done'))
})

test('learnedOn：同一天学会后又取消不计入；同一知识点当天多次标注只计一次', () => {
  let p = emptyProgress()
  p = setStatus(p, 'a', 'learned', at('2026-12-06T09:00:00'))
  p = setStatus(p, 'a', 'learning', at('2026-12-06T09:05:00'))
  p = setStatus(p, 'a', 'learned', at('2026-12-06T09:10:00'))
  p = setStatus(p, 'b', 'learned', at('2026-12-06T10:00:00'))
  p = setStatus(p, 'b', null, at('2026-12-06T10:01:00'))
  p = setStatus(p, 'c', 'learned', at('2026-12-05T23:59:00'))
  assert.deepEqual(learnedOn(p, '2026-12-06'), ['a'])
  assert.deepEqual(learnedOn(p, '2026-12-05'), ['c'])
  const days = dailyCounts(p, 3, at('2026-12-06T12:00:00'))
  assert.deepEqual(days, [
    { day: '2026-12-04', n: 0 },
    { day: '2026-12-05', n: 1 },
    { day: '2026-12-06', n: 1 },
  ])
})

test('dailyCounts 跨月份与空记录', () => {
  assert.deepEqual(dailyCounts(emptyProgress(), 2, at('2026-03-01T08:00:00')).map((d) => d.day), ['2026-02-28', '2026-03-01'])
  assert.equal(dayKey(at('2026-12-06T23:30:00')), '2026-12-06')
})

test('countStatuses 只统计现存知识点，可按课程筛选', () => {
  let p = emptyProgress()
  p = setStatus(p, 'net:a', 'learned')
  p = setStatus(p, 'net:b', 'shelved')
  p = setStatus(p, 'net:removed', 'learned')
  assert.deepEqual(countStatuses(pts, p, 'net'), { total: 2, learning: 0, learned: 1, shelved: 1 })
  assert.deepEqual(countStatuses(pts, p), { total: 3, learning: 0, learned: 1, shelved: 1 })
})

test('continueTarget：优先最近标为学习中的知识点，其次第一个未标注的，全部标注后为空', () => {
  let p = emptyProgress()
  assert.equal(continueTarget(pts, p).point.key, 'net:a')
  assert.equal(continueTarget(pts, p).reason, 'next')
  p = setStatus(p, 'net:a', 'learned', at('2026-12-06T09:00:00'))
  assert.equal(continueTarget(pts, p).point.key, 'net:b')
  p = setStatus(p, 'math:x', 'learning', at('2026-12-06T09:01:00'))
  p = setStatus(p, 'net:b', 'learning', at('2026-12-06T09:02:00'))
  assert.deepEqual([continueTarget(pts, p).point.key, continueTarget(pts, p).reason], ['net:b', 'learning'])
  p = setStatus(p, 'net:b', 'shelved', at('2026-12-06T09:03:00'))
  assert.equal(continueTarget(pts, p).point.key, 'math:x')
  p = setStatus(p, 'math:x', 'learned', at('2026-12-06T09:04:00'))
  assert.equal(continueTarget(pts, p), null)
  assert.equal(continueTarget([], emptyProgress()), null)
})

test('备份：导出后可原样导入；格式错误时给出错误代码，界面据此显示说明；合并时同一知识点取较晚的状态', () => {
  let a = setStatus(emptyProgress(), 'k', 'learning', at('2026-12-06T09:00:00'))
  assert.deepEqual(parseProgress(JSON.stringify(a)), a)
  assert.throws(() => parseProgress('不是 JSON'), { code: 'json' })
  assert.throws(() => parseProgress('{"v":2}'), { code: 'format' })
  assert.throws(() => parseProgress('{"v":1,"points":{"k":{"s":"done","t":"x"}},"log":[]}'), { code: 'status', key: 'k' })
  for (const code of ['json', 'format', 'status']) assert.ok(zh.progress.errors[code]('k'))
  const b = setStatus(emptyProgress(), 'k', 'learned', at('2026-12-06T10:00:00'))
  const m = mergeProgress(a, b)
  assert.equal(statusOf(m, 'k'), 'learned')
  assert.equal(m.log.length, 2)
  assert.deepEqual(mergeProgress(m, m), m)
})

test('renderSection 把每个知识点包在 section 中，section 的第一个子元素是左侧状态按钮的位置', () => {
  const r = renderSection('引言\n\n## 甲\n\n正文一\n\n### 细节\n\n内容\n\n## 乙\n\n正文二\n', { route: 'c/ch/s', number: '1.1' })
  const re = /<section class="lod-kp-sec" data-kp="([^"]+)">|<div class="lod-kp-rail" data-kp="([^"]+)"><\/div>|<h2[^>]*id="([^"]+)"|<\/section>/g
  const order = [...r.html.matchAll(re)].map((m) => (m[1] ? 'sec:' + m[1] : m[2] ? 'rail:' + m[2] : m[3] ? 'h2:' + m[3] : '/sec'))
  assert.deepEqual(order, ['sec:甲', 'rail:甲', 'h2:甲', '/sec', 'sec:乙', 'rail:乙', 'h2:乙', '/sec'])
  // 小标题内与知识点末尾都不再留状态的位置；构建用的标记不留在网页中
  assert.ok(!/lod-kp-(chip-slot|slot)|lod-kp-end/.test(r.html))
  assert.ok(!r.html.includes('<!--'))
  // 小标题之前的引言不属于任何知识点；三级小标题及其内容属于所在的知识点
  assert.ok(r.html.indexOf('引言') < r.html.indexOf('<section'))
  const first = r.html.slice(r.html.indexOf('<section'), r.html.indexOf('</section>'))
  assert.ok(first.includes('正文一') && first.includes('细节') && first.includes('内容') && !first.includes('正文二'))
  assert.ok(!renderSection('没有小标题', { route: 'c/ch/s', number: '1.1' }).html.includes('lod-kp-'))
})

test('真实课程：只有已编写的节有知识点', () => {
  const { courses } = buildContent('test/fixtures/data/courses')
  const ps = allPoints(courses)
  assert.ok(ps.length >= 5)
  assert.ok(ps.every((p) => p.route === 'computer-networks/security/ipsec-vpn'))
  assert.equal(ps[0].num, '8.7.1')
  assert.equal(ps[0].key, 'computer-networks:vpn-goals')
  assert.equal(ps[0].legacy, 'computer-networks/security/ipsec-vpn#虚拟专用网要解决的问题')
})

test('标题末尾的 {#id} 成为固定 ID，标题文字中不再出现；正文中的 {#...} 不受影响', () => {
  const r = renderSection('## 甲 乙 {#kp-a}\n\n文字 {#keep}\n\n## 丙\n', { route: 'c/ch/s', number: '1.1' })
  assert.deepEqual(r.outline.map((h) => [h.id, h.text, h.explicit]), [['kp-a', '甲 乙', true], ['丙', '丙', false]])
  assert.match(r.html, /<h2 id="kp-a">/)
  assert.match(r.html, /文字 \{#keep\}/)
  assert.throws(() => renderSection('## 甲 {#a}\n\n## 乙 {#a}\n', { route: 'c/ch/s', number: '1' }), /not unique/)
})

test('改小标题文字、把知识点移到别的节，学习状态不变；不同课程的同名 ID 互不干扰', () => {
  const v1 = [{ slug: 'net', title: '网络', chapters: [{ slug: 'sec', sections: [{ slug: 'vpn', points: [{ id: 'goals', num: '8.7.1', text: '旧标题' }] }] }] }]
  const v2 = [
    { slug: 'net', title: '网络', chapters: [{ slug: 'other', sections: [{ slug: 'moved', points: [{ id: 'goals', num: '9.1.1', text: '新标题' }] }] }] },
    { slug: 'os', title: '操作系统', chapters: [{ slug: 'c', sections: [{ slug: 's', points: [{ id: 'goals', num: '1.1.1', text: '旧标题' }] }] }] },
  ]
  const p = setStatus(emptyProgress(), allPoints(v1)[0].key, 'learned')
  const [net, os] = allPoints(v2)
  assert.equal(statusOf(p, net.key), 'learned')
  assert.equal(statusOf(p, os.key), null)
})

test('migrateKeys 把按标题锚点记录的旧键换成「课程:ID」，无旧键时返回 null', () => {
  const points = [{ key: 'net:goals', legacy: 'net/sec/vpn#虚拟专用网要解决的问题' }]
  let old = setStatus(emptyProgress(), 'net/sec/vpn#虚拟专用网要解决的问题', 'learning', at('2026-12-06T09:00:00'))
  old = setStatus(old, 'net/sec/vpn#虚拟专用网要解决的问题', 'learned', at('2026-12-06T09:05:00'))
  const m = migrateKeys(old, points)
  assert.equal(statusOf(m, 'net:goals'), 'learned')
  assert.deepEqual(learnedOn(m, '2026-12-06'), ['net:goals'])
  assert.equal(Object.keys(m.points).length, 1)
  assert.equal(migrateKeys(m, points), null)
})

test('整门课的进度按节计算：知识点增多时分母不变，只有那一节退回「已编写」', () => {
  const sec = (slug, ids, status = 'written') => ({ slug, status, points: ids.map((id) => ({ id })) })
  let sections = [sec('a', ['a1', 'a2']), sec('b', ['b1']), sec('c', [], 'stub'), sec('d', [], 'stub')]
  let p = emptyProgress()
  for (const k of ['net:a1', 'net:a2']) p = setStatus(p, k, 'learned')
  let t = levelTotals('net', sections, p)
  assert.deepEqual([t.learnedSections, t.written, t.total], [1, 2, 4])
  assert.equal(zh.level.parts(t).join(zh.comma), '已学会 1 节，已编写 2 / 4 节')
  // 第 a 节学下去又多出一个知识点：a 退回已编写，总节数仍是 4
  sections = [sec('a', ['a1', 'a2', 'a3']), ...sections.slice(1)]
  t = levelTotals('net', sections, p)
  assert.deepEqual([t.learnedSections, t.written, t.total], [0, 2, 4])
  assert.ok(Math.abs(t.learned - 2 / 3) < 1e-9)
})

// ---------- 课程改名与合并（formerly）：学习记录的键改到新课程名 ----------
const MERGE = new Map([
  ['job-search', 'job-guide'],
  ['industry-landscape', 'job-guide'],
])

test('renameCourseKeys：知识点与整节的键改为新课程名，提问的键、其他课程的键不变；log 一并改写', () => {
  let p = emptyProgress()
  p = setStatus(p, 'job-search:fde-role', 'learned', at('2026-12-20T10:00:00Z'))
  p = setStatus(p, 'industry-landscape:§banks/overview', 'known', at('2026-12-20T11:00:00Z'))
  p = setStatus(p, '?2026-12-19|abc', 'resolved', at('2026-12-20T12:00:00Z'))
  p = setStatus(p, 'net:a', 'learning', at('2026-12-20T13:00:00Z'))
  // 课程名只是另一门课程的前缀时不改
  p = setStatus(p, 'job-search-extra:x', 'learning', at('2026-12-20T14:00:00Z'))
  const r = renameCourseKeys(p, MERGE)
  assert.deepEqual(Object.keys(r.points).sort(), ['?2026-12-19|abc', 'job-guide:fde-role', 'job-guide:§banks/overview', 'job-search-extra:x', 'net:a'].sort())
  assert.equal(r.points['job-guide:fde-role'].s, 'learned')
  assert.deepEqual(
    r.log.map((e) => e.k),
    ['job-guide:fde-role', 'job-guide:§banks/overview', '?2026-12-19|abc', 'net:a', 'job-search-extra:x'],
  )
  // 不修改原记录
  assert.ok(p.points['job-search:fde-role'])
})

test('renameCourseKeys：新旧两个键都有记录时保留时间较晚的一条，log 两条都保留', () => {
  let p = emptyProgress()
  p = setStatus(p, 'job-guide:fde-role', 'learning', at('2026-12-21T10:00:00Z'))
  p = setStatus(p, 'job-search:fde-role', 'learned', at('2026-12-20T10:00:00Z'))
  let r = renameCourseKeys(p, MERGE)
  assert.deepEqual(r.points, { 'job-guide:fde-role': { s: 'learning', t: '2026-12-21T10:00:00.000Z' } })
  assert.equal(r.log.length, 2)
  assert.ok(r.log.every((e) => e.k === 'job-guide:fde-role'))
  // 两门旧课程合并成一门，各有同名 ID：取较晚的
  p = emptyProgress()
  p = setStatus(p, 'job-search:overview', 'learning', at('2026-12-20T10:00:00Z'))
  p = setStatus(p, 'industry-landscape:overview', 'shelved', at('2026-12-22T10:00:00Z'))
  r = renameCourseKeys(p, MERGE)
  assert.deepEqual(r.points, { 'job-guide:overview': { s: 'shelved', t: '2026-12-22T10:00:00.000Z' } })
})

test('renameCourseKeys：没有旧课程名的键、或没有 formerly 时返回 null；改写后再运行一次返回 null', () => {
  let p = emptyProgress()
  p = setStatus(p, 'net:a', 'learned')
  assert.equal(renameCourseKeys(p, MERGE), null)
  assert.equal(renameCourseKeys(p, new Map()), null)
  assert.equal(renameCourseKeys(emptyProgress(), MERGE), null)
  // 只在 log 中出现旧键（状态已清除）也要改写
  p = setStatus(setStatus(emptyProgress(), 'job-search:a', 'learned'), 'job-search:a', null)
  const r = renameCourseKeys(p, MERGE)
  assert.deepEqual(r.points, {})
  assert.deepEqual(r.log.map((e) => e.k), ['job-guide:a', 'job-guide:a'])
  assert.equal(renameCourseKeys(r, MERGE), null)
})

test('renameCourseKeys 之后再 migrateKeys：旧版按标题锚点记录的旧课程键也能迁到固定 ID', () => {
  const merged = [{ slug: 'job-guide', title: '求职', chapters: [{ slug: 'fde', sections: [{ slug: 'role', points: [{ id: 'fde-role', num: '1.1.1', text: '岗位', legacy: '岗位' }] }] }] }]
  let p = emptyProgress()
  p = setStatus(p, 'job-search/fde/role#岗位', 'learned', at('2026-12-20T10:00:00Z'))
  const r = renameCourseKeys(p, MERGE)
  assert.deepEqual(Object.keys(r.points), ['job-guide/fde/role#岗位'])
  const m = migrateKeys(r, allPoints(merged))
  assert.deepEqual(Object.keys(m.points), ['job-guide:fde-role'])
})