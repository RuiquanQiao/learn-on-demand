// 学习足迹：Git 历史中的新增与编写时间、按天的学习日志、任一天的版图状态、「已掌握」的节
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { gitTimeline } from '../lib/timeline.mjs'
import { journal, snapshot, totals, dayRange, replayFrames, courseStartAt } from '../lib/footprint.mjs'
import { dayKey, emptyProgress, setStatus, sectionKey, pointKey, sectionLevel, levelTotals, parseProgress, STATUSES, POINT_STATUSES } from '../lib/progress.mjs'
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
  assert.deepEqual(loadCourses(dir)[0].goals, [{ date: '2026-12-09', text: '为面试学习 LangGraph' }])
  const { buildContent } = await import('../lib/content.mjs')
  const s = buildContent(dir, { history: () => [], timeline: () => new Map() }).courses[0].chapters[0].sections[0]
  assert.equal(s.questions[0].kind, 'question')
  assert.equal(s.key, 'c:§ch/a')
  assert.equal(s.added, null)
})

test('lod check：questions.kind 只能是 goal 或 question；goals 条目需要 date 与 text', async () => {
  const { checkCourses } = await import('../lib/check.mjs')
  const dir = tmpDir()
  const ch = path.join(dir, 'c', 'ch')
  fs.mkdirSync(ch, { recursive: true })
  fs.writeFileSync(path.join(dir, 'c', 'index.md'), '---\ntitle: 课\ngoals:\n  - text: 缺日期\n---\n')
  fs.writeFileSync(path.join(ch, 'index.md'), '---\ntitle: 章\norder: 10\n---\n')
  fs.writeFileSync(path.join(ch, 'a.md'), '---\ntitle: 甲\norder: 10\nstatus: stub\nquestions:\n  - date: 2026-12-09\n    q: 问\n    kind: plan\n---\n')
  const { problems } = checkCourses(dir)
  assert.ok(problems.some((p) => /questions\.kind 只能是 goal/.test(p)), problems.join('\n'))
  assert.ok(problems.some((p) => /goals 条目需要 date 与 text/.test(p)), problems.join('\n'))
})
