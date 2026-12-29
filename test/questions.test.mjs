// 问题页（综合解答）：读取、构建、按需加载、检查、提问追踪、站内链接索引
import './zh.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { buildContent } from '../lib/content.mjs'
import { splitContent } from '../lib/split.mjs'
import { checkCourses } from '../lib/check.mjs'
import { linksTo } from '../lib/links.mjs'
import { loadQuestionPages } from '../lib/questions.mjs'
import { questionTracks, journal } from '../lib/footprint.mjs'
import { emptyProgress, setStatus, pointKey, sectionKey } from '../lib/progress.mjs'

function tmpDir() {
  const base = path.resolve('.cache', 'test-tmp')
  fs.mkdirSync(base, { recursive: true })
  return fs.mkdtempSync(path.join(base, 'q-'))
}

const Q = '为什么用 GPU 训练神经网络比 CPU 快？'

/** 两门课程各一节解答同一提问，另有一个问题页；返回 courses 目录 */
function data({ page = true, pageExtra = '', pageBody } = {}) {
  const root = tmpDir()
  const courses = path.join(root, 'courses')
  const w = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  const q = (step) => `questions:\n  - date: 2026-12-13\n    q: "${Q}"\n    kind: question\n    step: ${step}\n`
  for (const [c, title, step, id] of [['arch', '体系结构', 1, 'simd'], ['ml', '机器学习', 2, 'matmul']]) {
    w(`courses/${c}/index.md`, `---\ntitle: ${title}\n---\n`)
    w(`courses/${c}/ch/index.md`, '---\ntitle: 章\norder: 10\n---\n')
    w(`courses/${c}/ch/s.md`, `---\ntitle: 节\norder: 10\nstatus: written\n${q(step)}---\n\n## 部分 {#${id}}\n\n正文。\n`)
  }
  if (page)
    w(
      'questions/gpu-speed.md',
      `---\nq: "${Q}"\ndate: 2026-12-13\ntitle: GPU 训练快于 CPU 的原因\n${pageExtra}---\n\n` +
        (pageBody ?? '## 结论 {#gpu-answer}\n\n见[矩阵乘法](/ml/ch/s#matmul)与[SIMD](/arch/ch/s#simd)。\n\n### 细节\n\n#### 更细 {#gpu-deep}\n\n正文。\n'),
    )
  return courses
}

const build = (dir) => buildContent(dir, { history: () => [], timeline: () => new Map() })

test('问题页：从 questions/ 读出，渲染为不编节号的页面，二级小标题为知识点；可被搜索；正文单独按需加载', () => {
  const dir = data()
  const c = build(dir)
  assert.deepEqual(c.broken, [])
  assert.equal(c.questions.length, 1)
  const [qp] = c.questions
  assert.deepEqual([qp.id, qp.route, qp.q, qp.date, qp.title], ['gpu-speed', 'questions/gpu-speed', Q, '2026-12-13', 'GPU 训练快于 CPU 的原因'])
  assert.deepEqual(qp.points.map((p) => [p.id, p.num]), [['gpu-answer', '1']])
  const page = c.pages['questions/gpu-speed']
  assert.match(page.html, /<section class="lod-kp-sec" data-kp="gpu-answer">/)
  assert.deepEqual(page.outline.map((h) => [h.level, h.num]), [[2, '1'], [3, '1.1'], [4, '']])
  assert.ok(c.search.some((e) => e.r === 'questions/gpu-speed' && e.t === 'GPU 训练快于 CPU 的原因' && e.c[0] === 'question'))
  const { main, files } = splitContent({ ...c, site: '' })
  assert.deepEqual(main.questions.map((q) => q.id), ['gpu-speed'])
  const file = files.find((f) => f.name === main.files.courses.questions)
  assert.match(file.name, /^content\/questions-[0-9a-f]{10}\.js$/)
  assert.match(file.source, /^window\.__lodData\("course:questions",\{"questions\/gpu-speed"/)
  assert.ok(main.files.searchText.questions, '问题页的正文可被搜索')
  // 课程的内容文件不含问题页
  assert.ok(!files.find((f) => f.name === main.files.courses.ml).source.includes('questions/'))
})

test('问题页：没有 questions/ 目录时照常构建，不生成问题页的文件', () => {
  const c = build(data({ page: false }))
  assert.deepEqual(c.questions, [])
  assert.equal(splitContent({ ...c, site: '' }).main.files.courses.questions, undefined)
})

test('问题页：链接到不存在的小标题时构建报告失效链接；各节可链接到问题页', () => {
  const dir = data({ pageBody: '## 结论 {#gpu-answer}\n\n见[旧小标题](/ml/ch/s#gone)。\n' })
  fs.appendFileSync(path.join(dir, 'ml', 'ch', 's.md'), '\n综合解答见[问题页](/questions/gpu-speed#gpu-answer)。\n')
  assert.deepEqual(build(dir).broken, ['questions/gpu-speed.md → /ml/ch/s#gone（ml/ch/s 中没有小标题 #gone）'])
})

test('提问追踪：问题页排在最前（综合解答），各节按 step 排列；问题页的知识点也学会后才自动解决', () => {
  const c = build(data())
  let p = emptyProgress()
  const track = () => questionTracks(c.courses, p, '2026-12-14', c.questions)[0]
  let t = track()
  assert.equal(t.page, 'questions/gpu-speed')
  assert.deepEqual(t.places.map((x) => [x.role, x.route]), [['summary', 'questions/gpu-speed'], ['answer', 'arch/ch/s'], ['answer', 'ml/ch/s']])
  assert.deepEqual([t.learned, t.total, t.status], [0, 3, 'open'])
  p = setStatus(p, pointKey('arch', 'simd'), 'learned', '2026-12-14T01:00:00Z')
  p = setStatus(p, pointKey('ml', 'matmul'), 'learned', '2026-12-14T02:00:00Z')
  t = track()
  assert.equal(t.status, 'learning', '各节学会、问题页未学会时尚未解决')
  p = setStatus(p, pointKey('questions', 'gpu-answer'), 'learned', '2026-12-14T03:00:00Z')
  t = track()
  assert.deepEqual([t.status, t.resolvedAt], ['resolved', '2026-12-14T03:00:00.000Z'])
  assert.equal(journal(c.courses, p, '2026-12-14', c.questions).find((d) => d.day === '2026-12-14')?.resolved.length, 1)
  // 不传问题页时与以前相同：只有各节
  assert.deepEqual(questionTracks(c.courses, p, '2026-12-14')[0].places.map((x) => x.role), ['answer', 'answer'])
})

test('提问追踪：只有问题页、没有任何节记录这个提问时，仍列为一个提问', () => {
  const c = build(data())
  for (const course of c.courses) for (const ch of course.chapters) for (const s of ch.sections) s.questions = []
  const [t, ...rest] = questionTracks(c.courses, emptyProgress(), '2026-12-14', c.questions)
  assert.equal(rest.length, 0)
  assert.deepEqual(t.places.map((x) => x.role), ['summary'])
  assert.equal(sectionKey('a', 'b', 'c'), 'a:§b/c')
})

test('lod check：问题页的文件名、q、date、title、知识点 ID 与链接；q 须与某节的提问记录相同；课程不得以 questions 为名', () => {
  const dir = data({ pageExtra: '' })
  assert.deepEqual(checkCourses(dir).problems, [])
  const qdir = path.join(path.dirname(dir), 'questions')
  fs.writeFileSync(path.join(qdir, 'Bad_Name.md'), '---\nq: "没人问过的问题"\n---\n\n正文，没有小标题。\n')
  fs.writeFileSync(path.join(qdir, 'dup.md'), `---\nq: "${Q}"\ndate: 2026-12-13\ntitle: 重复\n---\n\n## 结论 {#gpu-answer}\n\n## 没有 ID\n\n见[坏链](/ml/ch/s#nope)。\n`)
  fs.mkdirSync(path.join(dir, 'questions', 'ch'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'questions', 'index.md'), '---\ntitle: 冲突\n---\n')
  const { problems } = checkCourses(dir)
  const has = (re) => problems.filter((p) => re.test(p)).length
  assert.equal(has(/^questions\/Bad_Name\.md: 文件名只能由/), 1, problems.join('\n'))
  assert.equal(has(/^questions\/Bad_Name\.md: q 与任何节的提问记录都不相同/), 1, problems.join('\n'))
  assert.equal(has(/^questions\/Bad_Name\.md: 缺少 date/), 1, problems.join('\n'))
  assert.equal(has(/^questions\/Bad_Name\.md: 缺少 title/), 1, problems.join('\n'))
  assert.equal(has(/^questions\/Bad_Name\.md: 至少要有一个二级小标题/), 1, problems.join('\n'))
  assert.equal(has(/^questions\/gpu-speed\.md: 知识点 ID「gpu-answer」与 questions\/dup\.md 重复（各问题页的知识点 ID 互不重复）/), 1, problems.join('\n'))
  assert.equal(has(/^questions\/dup\.md: 二级小标题「没有 ID」缺少知识点 ID/), 1, problems.join('\n'))
  assert.equal(has(/^questions\/dup\.md: 站内链接 \/ml\/ch\/s#nope 指向的小标题 #nope 在 ml\/ch\/s 中不存在/), 1, problems.join('\n'))
  assert.equal(has(/^questions: 课程不能以「questions」为名/), 1, problems.join('\n'))
})

test('lod check：kind: bulk 的记录照抄提问原话时报告（无 kind 视为提问）；批量要求本身、互不相同的 q 不报告', async () => {
  const { bulkCopyProblems } = await import('../lib/check.mjs')
  const r = (where, q, kind) => ({ where, q, kind })
  assert.deepEqual(bulkCopyProblems([]), [])
  assert.deepEqual(bulkCopyProblems([r('a.md', 'VPN 是什么？', 'question'), r('a.md', '补写网络课尚未编写的节', 'bulk'), r('b.md', '补写网络课尚未编写的节', 'bulk'), r('c.md', '学 Agent 开发', 'goal')]), [])
  const p = bulkCopyProblems([
    r('a.md', 'NPM、NPX 其实我也不太懂。'), // 旧记录没有 kind，按提问处理
    r('a.md', 'NPM、NPX 其实我也不太懂。', 'bulk'),
    r('b.md', 'VPN 是什么？', 'question'),
    r('c.md', 'VPN 是什么？', 'bulk'),
    r('d.md', '学 Agent 开发', 'goal'),
    r('d.md', '学 Agent 开发', 'bulk'), // 目标不是提问，不报告
  ])
  assert.equal(p.length, 2, p.join('\n'))
  assert.match(p[0], /^a\.md: kind: bulk 的记录照抄了提问原话/)
  assert.match(p[1], /^c\.md: /)
})

test('lod check：一件事只记一个 q——同日的 q 截取原话、带省略号或只差标点时报告；不同日、互不包含的提问不报告', async () => {
  const { questionTextProblems } = await import('../lib/check.mjs')
  const full = '来个教材吧，我想要知道各个英雄的特性。上哪儿去看官方文档？然后还有哪些社区里面的分享？'
  const r = (where, q, date = '2026-12-13') => ({ where, date, q })
  assert.deepEqual(questionTextProblems([r('a.md', full), r('b.md', full), r('c.md', '另一个提问'), r('d.md', '上哪儿去看官方文档？', '2026-12-14')]), [])
  const p = questionTextProblems([
    r('a.md', full),
    r('b.md', '上哪儿去看官方文档？'),
    r('c.md', '来个教材吧……然后还有哪些社区里面的分享？'),
    r('d.md', '来个教材吧，我想要知道各个英雄的特性。上哪儿去看官方文档？然后还有哪些社区里面的分享'),
  ])
  const has = (re) => p.filter((x) => re.test(x)).length
  assert.equal(has(/^b\.md: q「上哪儿去看官方文档？」是 a\.md 的同日记录.*的一部分/), 1, p.join('\n'))
  assert.equal(has(/^c\.md: q 用省略号截取了读者的问题/), 1, p.join('\n'))
  assert.equal(has(/^d\.md: .*只差标点或空格/), 1, p.join('\n'))
  // 接入 checkCourses：节的提问记录截取了原话时报告
  const dir = data({ page: false })
  const f = path.join(dir, 'ml', 'ch', 's.md')
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(Q, '为什么用 GPU 训练'))
  assert.equal(checkCourses(dir).problems.filter((x) => /^ml\/ch\/s\.md: q「为什么用 GPU 训练」是 arch\/ch\/s\.md 的同日记录/.test(x)).length, 1)
})

test('lod links：问题页中指向某节的链接也列出', () => {
  const dir = data()
  assert.deepEqual(linksTo(dir, 'ml/ch/s').map((l) => [l.from, l.anchor]), [['questions/gpu-speed', 'matmul']])
  assert.deepEqual(linksTo(dir, 'arch/ch/s#simd').map((l) => l.from), ['questions/gpu-speed'])
})

test('问题页：frontmatter 解析失败时构建跳过该页，check 报告', () => {
  const dir = data()
  fs.writeFileSync(path.join(path.dirname(dir), 'questions', 'broken.md'), '---\nq: a: b\n---\n')
  assert.equal(loadQuestionPages(dir).find((p) => p.id === 'broken').error.length > 0, true)
  assert.deepEqual(build(dir).questions.map((q) => q.id), ['gpu-speed'])
  assert.ok(checkCourses(dir).problems.some((p) => /^questions\/broken\.md: frontmatter 解析失败/.test(p)))
})
