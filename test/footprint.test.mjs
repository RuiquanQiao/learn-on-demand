// 学习足迹：Git 历史中的新增与编写时间、按天的学习日志、任一天的版图状态、「已掌握」的节
import './zh.mjs'
import { questionTitleProblems } from '../lib/check.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { gitTimeline } from '../lib/timeline.mjs'
import { journal, snapshot, totals, dayRange, replayFrames, courseStartAt, questionTracks, askedQuestions } from '../lib/footprint.mjs'
import { dayKey, emptyProgress, setStatus, sectionKey, pointKey, questionKey, sectionLevel, levelTotals, parseProgress, STATUSES, POINT_STATUSES } from '../lib/progress.mjs'
import { loadCourses } from '../lib/courses.mjs'

function tmpDir() {
  const base = path.resolve('.cache', 'test-tmp')
  fs.mkdirSync(base, { recursive: true })
  return fs.mkdtempSync(path.join(base, 'f-'))
}

test('gitTimeline：节的新增时间取首次提交，编写时间取首次提交为已编写；改名后沿用原来的时间；尚未提交的节不在其中', () => {
  const dir = tmpDir()
  const git = (date, ...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
      cwd: dir,
      stdio: 'ignore',
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
    })
  git('2026-12-01T10:00:00Z', 'init', '-q', '-b', 'main')
  const ch = path.join(dir, 'courses', 'c', 'ch')
  fs.mkdirSync(ch, { recursive: true })
  const stub = '---\ntitle: 甲\nstatus: stub\n---\n'
  fs.writeFileSync(path.join(ch, 'a.md'), stub)
  fs.writeFileSync(path.join(ch, 'b.md'), stub)
  git('2026-12-01T10:00:00Z', 'add', '-A')
  git('2026-12-01T10:00:00Z', 'commit', '-qm', '大纲')
  git('2026-12-02T10:00:00Z', 'mv', 'courses/c/ch/a.md', 'courses/c/ch/a2.md')
  git('2026-12-02T10:00:00Z', 'commit', '-qm', '改名')
  fs.writeFileSync(path.join(ch, 'a2.md'), '---\ntitle: 甲\nstatus: written\n---\n\n## 一 {#one}\n\n正文\n')
  git('2026-12-03T10:00:00Z', 'commit', '-qam', '编写')
  fs.writeFileSync(path.join(ch, 'new.md'), stub)

  const t = gitTimeline(path.join(dir, 'courses'))
  assert.deepEqual(t.get('c/ch/a2.md'), { added: '2026-12-01T10:00:00Z', written: '2026-12-03T10:00:00Z' })
  assert.deepEqual(t.get('c/ch/b.md'), { added: '2026-12-01T10:00:00Z', written: null })
  assert.equal(t.has('c/ch/a.md'), false)
  assert.equal(t.has('c/ch/new.md'), false)
})

test('gitTimeline：不在 Git 仓库中时返回空表，不报错', () => {
  const dir = tmpDir()
  fs.mkdirSync(path.join(dir, 'courses'))
  assert.equal(gitTimeline(path.join(dir, 'courses')).size, 0)
})

// 示例：两门课程。c1 第 1 天建课（3 节，编写 1 节，来自学习目标），第 2 天由提问补写 1 节、新增 1 节；c2 第 2 天建课
const sec = (slug, extra = {}) => ({ slug, title: slug.toUpperCase(), number: '1.1', status: 'stub', added: '2026-12-01T02:00:00Z', written: null, questions: [], points: [], ...extra })
function sample() {
  const c1 = {
    slug: 'c1',
    title: '课程一',
    color: '#336699',
    goals: [{ date: '2026-12-01', text: '为面试学习 Agent 开发' }],
    chapters: [
      {
        slug: 'ch',
        sections: [
          sec('a', { status: 'written', written: '2026-12-01T03:00:00Z', points: [{ id: 'p1', num: '1.1.1', text: '一' }, { id: 'p2', num: '1.1.2', text: '二' }], questions: [{ date: '2026-12-01', q: '我要学 Agent', kind: 'goal' }] }),
          sec('b', { status: 'written', written: '2026-12-02T03:00:00Z', points: [{ id: 'p3', num: '1.2.1', text: '三' }], questions: [{ date: '2026-12-02', q: '为什么会死锁？', kind: 'question' }] }),
          sec('c'),
          sec('d', { added: '2026-12-02T05:00:00Z' }),
        ],
      },
    ],
  }
  const c2 = { slug: 'c2', title: '课程二', color: '#993366', goals: [], chapters: [{ slug: 'x', sections: [sec('e', { added: '2026-12-02T06:00:00Z' })] }] }
  for (const c of [c1, c2]) for (const ch of c.chapters) for (const s of ch.sections) s.key = sectionKey(c.slug, ch.slug, s.slug)
  return [c1, c2]
}
// 日期按运行测试的机器的本地时区计算，预期值也用 dayKey 换算
const D1 = dayKey('2026-12-01T03:00:00Z')
const D2 = dayKey('2026-12-02T05:00:00Z')

test('journal：每天的新增、编写（按学习目标 / 由提问引出）、提问与学习目标', () => {
  const courses = sample()
  let p = emptyProgress()
  p = setStatus(p, pointKey('c1', 'p1'), 'learned', new Date('2026-12-02T08:00:00Z'))
  p = setStatus(p, sectionKey('c1', 'ch', 'c'), 'known', new Date('2026-12-02T09:00:00Z'))
  const j = journal(courses, p, D2)
  const byDay = Object.fromEntries(j.map((d) => [d.day, d]))
  assert.equal(j[0].day >= j[j.length - 1].day, true, '最近的在前')

  const first = byDay[D1]
  assert.deepEqual(first.newCourses.map((c) => c.slug), ['c1'])
  assert.equal(first.added.length, 0, '新开课程的节不逐节列为加入已有课程')
  assert.equal(first.writtenCount, 1)
  assert.equal(first.byGoal, 1)
  assert.equal(first.goals[0].text, '为面试学习 Agent 开发')

  const second = byDay[D2]
  assert.deepEqual(second.newCourses.map((c) => c.slug), ['c2'])
  assert.deepEqual(second.opened.map((o) => [o.course.slug, o.count]), [['c2', 1]], '新开课程当天新增的节数')
  assert.deepEqual(first.opened.map((o) => [o.course.slug, o.count]), [['c1', 3]])
  assert.equal(second.addedCount, 2)
  assert.deepEqual(second.added.map((g) => g.items.map((x) => x.section.slug)), [['d']])
  assert.equal(second.byQuestion, 1)
  assert.equal(second.questions[0].q, '为什么会死锁？')
  assert.deepEqual(second.learned.map((x) => x.id), ['p1'])
  assert.deepEqual(second.known.map((x) => x.section.slug), ['c'])
})

test('journal：按学习目标编写的节不算提问；同一个提问引出多节只计一次', () => {
  const courses = sample()
  const [a, b, c, d] = courses[0].chapters[0].sections
  const goal = { date: '2026-12-02', q: '系统学习操作系统', kind: 'goal' }
  const ask = { date: '2026-12-02', q: '为什么会死锁？', kind: 'question' }
  a.questions = [goal]
  b.questions = [ask]
  Object.assign(c, { status: 'written', written: '2026-12-02T04:00:00Z', questions: [goal] })
  Object.assign(d, { status: 'written', written: '2026-12-02T05:00:00Z', questions: [{ ...ask }] })
  const day = journal(courses, emptyProgress(), D2).find((x) => x.day === D2)
  assert.equal(day.questions.length, 1, day.questions.map((q) => q.q).join('、'))
  assert.equal(day.questions[0].q, '为什么会死锁？')
  assert.deepEqual(day.questions[0].places.map((x) => x.section.slug), ['b', 'd'])
  assert.equal(day.byGoal, 1)
  assert.equal(day.byQuestion, 2)
})

test('journal：同一天先标为已学会、又清除的知识点不算当天学会；没有进展的日子不列出', () => {
  const courses = sample()
  let p = emptyProgress()
  p = setStatus(p, pointKey('c1', 'p1'), 'learned', new Date('2026-12-02T08:00:00Z'))
  p = setStatus(p, pointKey('c1', 'p1'), null, new Date('2026-12-02T09:00:00Z'))
  const j = journal(courses, p, dayKey('2026-12-05T05:00:00Z'))
  assert.equal(j.find((d) => d.day === D2).learned.length, 0)
  assert.equal(j.length, 2)
})

test('snapshot：任一天结束时各节的状态（尚未新增 / 未编写 / 已编写 / 已学会）', () => {
  const courses = sample()
  let p = emptyProgress()
  p = setStatus(p, pointKey('c1', 'p3'), 'learned', new Date('2026-12-02T08:00:00Z'))
  const s1 = snapshot(courses, p, D1, D2)
  assert.equal(s1.get('c1/ch/a').level, 'written')
  assert.equal(s1.get('c1/ch/b').level, 'none', '第 1 天 b 尚未编写')
  assert.equal(s1.get('c1/ch/d').level, 'absent')
  assert.equal(s1.get('c2/x/e').level, 'absent')
  const s2 = snapshot(courses, p, D2, D2)
  assert.equal(s2.get('c1/ch/b').level, 'learned')
  assert.equal(s2.get('c1/ch/d').level, 'none')
  assert.deepEqual(dayRange(courses, p, D2), [D1, D2])
})

test('回放按时刻逐帧：同一天内也能看到先新增、后编写、再学会；帧数有上限，最后一帧是现在', () => {
  const courses = sample()
  let p = emptyProgress()
  p = setStatus(p, pointKey('c1', 'p3'), 'learned', new Date('2026-12-02T08:00:00Z'))
  const at = (iso) => Date.parse(iso)
  // 第 2 天：05:00 新增 d，06:00 新增 c2，08:00 学会 p3
  assert.equal(snapshot(courses, p, at('2026-12-02T04:00:00Z')).get('c1/ch/b').level, 'written')
  assert.equal(snapshot(courses, p, at('2026-12-02T04:00:00Z')).get('c1/ch/d').level, 'absent')
  assert.equal(snapshot(courses, p, at('2026-12-02T05:00:00Z')).get('c1/ch/d').level, 'none')
  assert.equal(snapshot(courses, p, at('2026-12-02T07:59:00Z')).get('c1/ch/b').level, 'written')
  assert.equal(snapshot(courses, p, at('2026-12-02T08:00:00Z')).get('c1/ch/b').level, 'learned')
  assert.equal(courseStartAt(courses[1]), at('2026-12-02T06:00:00Z'))
  const now = at('2026-12-05T00:00:00Z')
  const f = replayFrames(courses, p, { now })
  assert.deepEqual(f, [...f].sort((a, b) => a - b), '从早到晚')
  assert.equal(f.at(-1), now)
  assert.ok(f.includes(at('2026-12-02T05:00:00Z')) && f.includes(at('2026-12-02T08:00:00Z')), '新增与学会的时刻都是帧')
  assert.equal(replayFrames(courses, p, { now, max: 3 }).length, 5, '最多 max 帧，另加开始前与现在')
  assert.equal([...snapshot(courses, p, f[0]).values()].filter((x) => x.level !== 'absent').length, 0, '第一帧是空白版图')
  // 尚未提交的节（added 为 null）视为此刻新增，不出现在过去的帧中
  const fresh = sample()
  fresh[1].chapters[0].sections[0].added = null
  assert.equal(snapshot(fresh, p, at('2026-12-02T08:00:00Z'), '2026-12-02').get('c2/x/e').level, 'absent')
  assert.equal(courseStartAt(fresh[1], now), now)
})

test('totals：涉猎、编写、学会与已掌握的总数', () => {
  let p = emptyProgress()
  p = setStatus(p, pointKey('c1', 'p1'), 'learned')
  p = setStatus(p, sectionKey('c1', 'ch', 'c'), 'known')
  const t = totals(sample(), p)
  assert.deepEqual({ ...t, since: undefined }, { since: undefined, courses: 2, sections: 5, written: 2, learned: 1, known: 1 })
})

test('「已掌握」：只用于整节，不出现在知识点菜单的状态中；已掌握的未编写节按学会计入课程进度；可导入导出', () => {
  assert.ok(STATUSES.includes('known'))
  assert.ok(!POINT_STATUSES.includes('known'))
  const [c1] = sample()
  const c = c1.chapters[0].sections[2]
  let p = setStatus(emptyProgress(), c.key, 'known')
  assert.deepEqual(sectionLevel('c1', c, p), { written: false, known: true, learned: 1, points: 0, learnedPoints: 0 })
  assert.equal(levelTotals('c1', c1.chapters[0].sections, p).learnedSections, 1)
  assert.equal(parseProgress(JSON.stringify(p)).points[c.key].s, 'known')
})

test('课程 index.md 的学习目标（goals）被读出；节的提问记录缺少 kind 时视为提问', async () => {
  const dir = tmpDir()
  const ch = path.join(dir, 'c', 'ch')
  fs.mkdirSync(ch, { recursive: true })
  fs.writeFileSync(path.join(dir, 'c', 'index.md'), "---\ntitle: 课\ngoals:\n  - date: 2026-12-09\n    text: 为面试学习 LangGraph\n---\n")
  fs.writeFileSync(path.join(ch, 'a.md'), "---\ntitle: 甲\nstatus: written\nquestions:\n  - date: 2026-12-09\n    q: 是什么\n---\n\n## 一 {#one}\n\n正文\n")
  assert.deepEqual(loadCourses(dir)[0].goals, [{ date: '2026-12-09', text: '为面试学习 LangGraph', kind: 'goal' }])
  const { buildContent } = await import('../lib/content.mjs')
  const s = buildContent(dir, { history: () => [], timeline: () => new Map() }).courses[0].chapters[0].sections[0]
  assert.equal(s.questions[0].kind, 'question')
  assert.equal(s.key, 'c:§ch/a')
  assert.equal(s.added, null)
})

test('lod check：questions.kind 只能是 question、goal 或 bulk，role 只能是 answer 或 prerequisite；goals 条目需要 date 与 text', async () => {
  const { checkCourses } = await import('../lib/check.mjs')
  const dir = tmpDir()
  const ch = path.join(dir, 'c', 'ch')
  fs.mkdirSync(ch, { recursive: true })
  fs.writeFileSync(path.join(dir, 'c', 'index.md'), '---\ntitle: 课\ngoals:\n  - text: 缺日期\n---\n')
  fs.writeFileSync(path.join(ch, 'index.md'), '---\ntitle: 章\norder: 10\n---\n')
  fs.writeFileSync(path.join(ch, 'a.md'), '---\ntitle: 甲\norder: 10\nstatus: stub\nquestions:\n  - date: 2026-12-09\n    q: 问\n    kind: plan\n    role: hint\n  - date: 2026-12-09\n    q: 问二\n    kind: bulk\n  - date: 2026-12-09\n    q: 问三\n    kind: question\n    role: prerequisite\n---\n')
  const { problems } = checkCourses(dir)
  assert.equal(problems.filter((p) => /questions\.kind 只能是/.test(p)).length, 1, problems.join('\n'))
  assert.equal(problems.filter((p) => /questions\.role 只能是/.test(p)).length, 1, problems.join('\n'))
  assert.ok(problems.some((p) => /goals 条目需要 date 与 text/.test(p)), problems.join('\n'))
})

test('journal：编写的来由分三类，由提问引出 > 按学习目标 > 批量编写；批量编写不算提问，也不算学习目标', () => {
  const courses = sample()
  const [, , c, d] = courses[0].chapters[0].sections
  const bulk = { date: '2026-12-02', q: '为了用掉额度，把没写的都写出来', kind: 'bulk' }
  Object.assign(c, { status: 'written', written: '2026-12-02T04:00:00Z', questions: [bulk] })
  Object.assign(d, { status: 'written', written: '2026-12-02T05:00:00Z', questions: [bulk, { date: '2026-12-02', q: '为什么会死锁？', kind: 'question' }] })
  courses[1].goals = [{ date: '2026-12-02', text: '为用满额度批量新开课程', kind: 'bulk' }]
  const day = journal(courses, emptyProgress(), D2).find((x) => x.day === D2)
  assert.equal(day.byBulk, 1, '只有批量记录的节为批量编写')
  assert.equal(day.byQuestion, 2, '同一天既批量又被提问的节算由提问引出')
  assert.equal(day.byGoal, 0)
  assert.equal(day.questions.length, 1, '批量编写不算提问')
  assert.equal(day.goals[0].kind, 'bulk')
  assert.deepEqual(day.written.flatMap((g) => g.items.map((x) => [x.section.slug, x.kind])), [['b', 'question'], ['c', 'bulk'], ['d', 'question']])
})

/** 一个提问引出三节：c2 的 e 为前置知识（未编写），c1 的 b 为前置知识，c1 的 a 为解答 */
function asked() {
  const courses = sample()
  const [a, b] = courses[0].chapters[0].sections
  const [e] = courses[1].chapters[0].sections
  const q = { date: '2026-12-02', q: '为什么 r = 1 就在一条直线上？', kind: 'question' }
  a.questions = [{ ...q }]
  b.questions = [{ ...q, role: 'prerequisite' }]
  e.questions = [{ ...q, role: 'prerequisite' }]
  return courses
}

test('questionTracks：同一提问的各节归为一条，先前置知识后解答；未学任何知识点时为未开始', () => {
  const [t, ...rest] = questionTracks(asked(), emptyProgress(), '2026-12-05')
  assert.equal(rest.length, 0, 'b 原有的提问已被替换')
  assert.equal(t.q, '为什么 r = 1 就在一条直线上？')
  assert.equal(t.key, questionKey('2026-12-02', t.q))
  assert.deepEqual(t.places.map((p) => [p.section.slug, p.role]), [['b', 'prerequisite'], ['e', 'prerequisite'], ['a', 'answer']])
  assert.equal(t.status, 'open')
  assert.equal(t.days, 3)
  assert.deepEqual([t.learned, t.total], [0, 3])
})

test('questionTracks：学了一部分为学习中；各节知识点全部学会（未编写的节标为已掌握）后自动解决，记下解决的日子', () => {
  const courses = asked()
  let p = setStatus(emptyProgress(), pointKey('c1', 'p3'), 'learned', new Date('2026-12-03T08:00:00Z'))
  let t = questionTracks(courses, p, '2026-12-05').find((x) => x.q.startsWith('为什么 r'))
  assert.equal(t.status, 'learning')
  assert.deepEqual([t.learned, t.total], [1, 3])
  p = setStatus(p, pointKey('c1', 'p1'), 'learning', new Date('2026-12-03T09:00:00Z'))
  assert.equal(questionTracks(courses, setStatus(emptyProgress(), pointKey('c1', 'p1'), 'learning'), '2026-12-05')[0].status, 'learning', '只有学习中的知识点也算学习中')
  p = setStatus(p, pointKey('c1', 'p1'), 'learned', new Date('2026-12-04T08:00:00Z'))
  p = setStatus(p, pointKey('c1', 'p2'), 'learned', new Date('2026-12-04T09:00:00Z'))
  t = questionTracks(courses, p, '2026-12-05').find((x) => x.q.startsWith('为什么 r'))
  assert.equal(t.status, 'learning', '前置知识 e 尚未编写也未标为已掌握')
  p = setStatus(p, courses[1].chapters[0].sections[0].key, 'known', new Date('2026-12-05T01:00:00Z'))
  t = questionTracks(courses, p, '2026-12-05').find((x) => x.q.startsWith('为什么 r'))
  assert.equal(t.status, 'resolved')
  assert.equal(t.auto, true)
  assert.equal(t.resolvedOn, dayKey('2026-12-05T01:00:00Z'))
  const day = journal(courses, p, '2026-12-05').find((x) => x.day === t.resolvedOn)
  assert.deepEqual(day.resolved.map((x) => x.q), [t.q], '学习日志在解决的那天记一条')
})

test('questionTracks：可手动标为已解决与撤销；未解决的排在前面、问得早的在前；记录可导入', () => {
  const courses = asked()
  const key = questionKey('2026-12-02', '为什么 r = 1 就在一条直线上？')
  let p = setStatus(emptyProgress(), key, 'resolved', new Date('2026-12-04T08:00:00Z'))
  courses[0].chapters[0].sections[2].questions = [{ date: '2026-12-03', q: '另一个提问', kind: 'question' }]
  let list = questionTracks(courses, p, '2026-12-05')
  assert.deepEqual(list.map((x) => x.status), ['open', 'resolved'])
  assert.equal(list[1].manual, 'resolved')
  assert.equal(list[1].resolvedOn, dayKey('2026-12-04T08:00:00Z'))
  p = setStatus(p, questionKey('2026-12-01', '更早的提问'), null)
  courses[0].chapters[0].sections[3].questions = [{ date: '2026-12-01', q: '更早的提问', kind: 'question' }]
  assert.deepEqual(questionTracks(courses, p, '2026-12-05').map((x) => x.q), ['更早的提问', '另一个提问', '为什么 r = 1 就在一条直线上？'])
  assert.equal(parseProgress(JSON.stringify(p)).points[key].s, 'resolved')
  p = setStatus(p, key, null)
  list = questionTracks(courses, p, '2026-12-05')
  assert.ok(list.every((x) => x.status === 'open'))
  // 两个提问同一天：原文不同即为不同的提问；键与原话一一对应
  assert.notEqual(questionKey('2026-12-02', '甲'), questionKey('2026-12-02', '乙'))
  assert.equal(questionKey('2026-12-02', '甲'), questionKey('2026-12-02', '甲'))
  assert.deepEqual(questionTracks([], emptyProgress()), [], '没有课程时为空')
})

test('questionTracks：可暂时搁置，手动标记优先于自动判断；排序为待解决、暂时搁置、已解决；改回按学习进度判断', () => {
  const courses = asked()
  courses[0].chapters[0].sections[2].questions = [{ date: '2026-12-03', q: '另一个提问', kind: 'question' }]
  courses[0].chapters[0].sections[3].questions = [{ date: '2026-12-04', q: '第三个提问', kind: 'question' }]
  const k = (d, q) => questionKey(d, q)
  let p = setStatus(emptyProgress(), k('2026-12-02', '为什么 r = 1 就在一条直线上？'), 'shelved', new Date('2026-12-04T08:00:00Z'))
  p = setStatus(p, k('2026-12-04', '第三个提问'), 'resolved', new Date('2026-12-04T09:00:00Z'))
  let list = questionTracks(courses, p, '2026-12-05')
  assert.deepEqual(list.map((x) => [x.q, x.status]), [['另一个提问', 'open'], ['为什么 r = 1 就在一条直线上？', 'shelved'], ['第三个提问', 'resolved']])
  assert.equal(list[1].manual, 'shelved')
  // 学完全部知识点后，暂时搁置的标记仍优先；改回按学习进度判断后自动视为已解决
  for (const id of ['p1', 'p2', 'p3']) p = setStatus(p, pointKey('c1', id), 'learned')
  p = setStatus(p, courses[1].chapters[0].sections[0].key, 'known')
  assert.equal(questionTracks(courses, p, '2026-12-05')[1].status, 'shelved')
  p = setStatus(p, k('2026-12-02', '为什么 r = 1 就在一条直线上？'), null)
  const t = questionTracks(courses, p, '2026-12-05').find((x) => x.q.startsWith('为什么 r'))
  assert.deepEqual([t.status, t.manual, t.auto], ['resolved', null, true])
  assert.equal(journal(courses, p, '2026-12-05').some((d) => d.resolved.some((x) => x.status === 'shelved')), false, '暂时搁置不记为解决')
})

test('askedQuestions：节末只列真正的提问；同一问题只列一次，日期与动作合在一起', () => {
  const q = 'VPN 是什么？'
  const list = askedQuestions([
    { date: '2026-12-06', q, action: '补写', kind: 'question' },
    { date: '2026-12-09', q, action: '修订', kind: 'bulk' },
    { date: '2026-12-10', q: '为了用掉额度，都写出来', action: '补写', kind: 'bulk' },
    { date: '2026-12-10', q: '系统学习', action: '补写', kind: 'goal' },
    { date: '2026-12-11', q, title: 'VPN 的作用', action: '修订', kind: 'question' },
    { date: '2026-12-11', q, action: '修订', kind: 'question' },
  ])
  assert.deepEqual(list, [{ q, title: 'VPN 的作用', times: [{ date: '2026-12-06', action: '补写' }, { date: '2026-12-11', action: '修订' }] }])
  assert.deepEqual(askedQuestions(undefined), [])
})

test('questionTracks：同一问题在不同日子再问，仍是同一条提问，日期取最早的一次', () => {
  const courses = asked()
  const [a] = courses[0].chapters[0].sections
  a.questions.push({ date: '2026-12-04', q: '为什么 r = 1 就在一条直线上？', kind: 'question', action: '修订' })
  courses[0].chapters[0].sections[0].questions.unshift({ date: '2026-12-01', q: '为什么 r = 1 就在一条直线上？', kind: 'question' })
  const list = questionTracks(courses, emptyProgress(), '2026-12-05')
  assert.equal(list.length, 1)
  assert.equal(list[0].date, '2026-12-01')
  assert.equal(list[0].key, questionKey('2026-12-01', list[0].q))
  assert.equal(list[0].places.length, 3)
})

test('questionTracks：一个提问可有多个解答节（分属不同课程）；写了 step 的按 step 排在前面，at 使链接直达知识点', () => {
  const courses = sample()
  const [a, b] = courses[0].chapters[0].sections
  const [e] = courses[1].chapters[0].sections
  e.status = 'written'
  e.points = [{ id: 'p9', num: '1.1.1', text: '九' }]
  const q = { date: '2026-12-03', q: '为什么 GPU 训练比 CPU 快？', kind: 'question' }
  // 书中顺序为 a、b、e；读者应先读 e，再读 a，b 未写 step
  a.questions = [{ ...q, step: 2, at: 'p2' }]
  b.questions = [{ ...q }]
  e.questions = [{ ...q, step: 1, at: 'p9' }]
  const [t] = questionTracks(courses, emptyProgress(), '2026-12-05')
  assert.deepEqual(t.places.map((p) => [p.section.slug, p.role, p.step, p.at]), [['e', 'answer', 1, 'p9'], ['a', 'answer', 2, 'p2'], ['b', 'answer', null, null]])
})

test('questionTracks：at 不是本节现有的知识点时退回节首；同一节对同一提问的多条记录以写了 step、at 的为准', () => {
  const courses = sample()
  const [a, b] = courses[0].chapters[0].sections
  const q = { date: '2026-12-03', q: '问', kind: 'question' }
  a.questions = [{ ...q, at: 'gone' }]
  b.questions = [{ ...q }, { ...q, step: 1, at: 'p3' }]
  const [t] = questionTracks(courses, emptyProgress(), '2026-12-05')
  assert.deepEqual(t.places.map((p) => [p.section.slug, p.step, p.at]), [['b', 1, 'p3'], ['a', null, null]])
})

test('lod check：questions.step 为正整数，questions.at 为本节的知识点 ID；站内链接的页面与小标题须存在', async () => {
  const { checkCourses } = await import('../lib/check.mjs')
  const dir = tmpDir()
  const ch = path.join(dir, 'c', 'ch')
  fs.mkdirSync(ch, { recursive: true })
  fs.writeFileSync(path.join(dir, 'c', 'index.md'), '---\ntitle: 课\n---\n')
  fs.writeFileSync(path.join(ch, 'index.md'), '---\ntitle: 章\norder: 10\n---\n')
  const qs = (extra) => `questions:\n  - date: 2026-12-09\n    q: 问\n    title: 题\n${extra}`
  fs.writeFileSync(path.join(ch, 'a.md'), `---\ntitle: 甲\norder: 10\nstatus: written\n${qs('    step: 0\n    at: nope\n')}---\n\n## 一 {#one}\n\n见 [乙](/c/ch/b#two)、[乙的旧小标题](/c/ch/b#old)、[丙](/c/ch/z)。\n`)
  fs.writeFileSync(path.join(ch, 'b.md'), `---\ntitle: 乙\norder: 20\nstatus: written\n${qs('    step: 1\n    at: two\n')}---\n\n## 二 {#two}\n\n正文\n`)
  const { problems } = checkCourses(dir)
  const has = (re) => problems.filter((p) => re.test(p))
  assert.equal(has(/questions\.step 应为正整数/).length, 1, problems.join('\n'))
  assert.equal(has(/questions\.at「nope」不是本节的知识点 ID，可选：one/).length, 1, problems.join('\n'))
  assert.equal(has(/#old 在 c\/ch\/b 中不存在/).length, 1, problems.join('\n'))
  assert.equal(has(/\/c\/ch\/z 指向的页面不存在/).length, 1, problems.join('\n'))
  assert.equal(has(/c\/ch\/b\.md/).length, 0, 'b 的记录合规')
  assert.equal(problems.length, 4, problems.join('\n'))
})

/* ---------- 提问的标题、追问与勘误 ---------- */
const course1 = (sections) => [{ slug: 'c', title: '课程', color: '#000000', goals: [], chapters: [{ slug: 'ch', sections }] }]
const secOf = (slug, questions, points = [slug]) => ({ slug, key: 'c:§ch/' + slug, title: slug, number: '1.1', status: 'written', added: '2026-12-01T00:00:00Z', written: '2026-12-01T00:00:00Z', questions, points: points.map((id) => ({ id, num: '1.1.1', text: id })) })
const ask = (q, date, more = {}) => ({ q, date, kind: 'question', role: 'answer', ...more })
const EMPTY = { points: {}, log: [] }

test('questionTracks：追问与勘误归入最早的提问（可连续追问），各带标题，新引出的节接在学习路径末尾；原提问的原话不变', () => {
  const cs = course1([
    secOf('a', [ask('甲', '2026-12-01', { title: '甲的标题' }), ask('丙', '2026-12-04', { title: '丙的标题', follows: '乙', correction: true, at: 'a' })]),
    secOf('b', [ask('乙', '2026-12-03', { title: '乙的标题', follows: '甲' })]),
    secOf('d', [ask('丁', '2026-12-02')]),
  ])
  const ts = questionTracks(cs, EMPTY, '2026-12-05')
  assert.deepEqual(ts.map((t) => t.q), ['甲', '丁'])
  const [t] = ts
  assert.equal(t.title, '甲的标题')
  assert.deepEqual(t.follows.map((f) => [f.q, f.title, f.correction, f.places.map((p) => p.section.slug)]), [['乙', '乙的标题', false, ['b']], ['丙', '丙的标题', true, ['a']]])
  assert.equal(t.follows[1].places[0].at, 'a')
  assert.deepEqual(t.places.map((p) => p.section.slug), ['a', 'b'])
  assert.equal(t.total, 2, '追问引出的节计入进度')
})

test('questionTracks：手动标为已解决之后又有追问时，标记不再有效；follows 指向不存在的提问或成环时仍各自独立', () => {
  const cs = course1([secOf('a', [ask('甲', '2026-12-01')]), secOf('b', [ask('乙', '2026-12-04', { follows: '甲' })])])
  const key = questionTracks(cs, EMPTY, '2026-12-05')[0].key
  const at = (t) => questionTracks(cs, { points: { [key]: { s: 'resolved', t } }, log: [] }, '2026-12-05')[0].status
  assert.equal(at('2026-12-02T12:00:00'), 'open')
  assert.equal(at('2026-12-05T12:00:00'), 'resolved')
  const loop = course1([secOf('a', [ask('甲', '2026-12-01', { follows: '乙' })]), secOf('b', [ask('乙', '2026-12-01', { follows: '甲' })]), secOf('d', [ask('丙', '2026-12-01', { follows: '无' })])])
  assert.equal(questionTracks(loop, EMPTY, '2026-12-05').length, 3)
})

test('questionTitleProblems：缺标题、标题不一或过长、follows 写错、单独写 correction 都会报告，每个提问只报告一次', () => {
  const at = (rs, pages) => questionTitleProblems(rs.map((r, i) => ({ where: 'x' + i, kind: 'question', ...r })), pages)
  assert.equal(at([{ q: '甲' }, { q: '甲' }]).length, 1)
  assert.deepEqual(at([{ q: '甲' }], new Map([['甲', '页标题']])), [])
  assert.deepEqual(at([{ q: '甲', title: 'T' }, { q: '甲' }, { q: '乙', title: 'U', follows: '甲', correction: true }]), [])
  assert.match(at([{ q: '甲', title: 'T' }, { q: '甲', title: 'S' }])[0], /不同的 title/)
  assert.match(at([{ q: '甲', title: '长'.repeat(41) }])[0], /超过 40 字/)
  assert.match(at([{ q: '甲', title: 'T', follows: '无' }])[0], /都不相同/)
  assert.match(at([{ q: '甲', title: 'T', follows: '甲' }])[0], /指回它自己/)
  assert.match(at([{ q: '甲', title: 'T', correction: true }])[0], /须同时写 follows/)
  assert.match(at([{ q: '甲', kind: 'goal', follows: '乙' }])[0], /只用于/)
})
