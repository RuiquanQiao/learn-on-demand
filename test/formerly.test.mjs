// 课程改名与合并（index.md 的 formerly）与分部（章 index.md 的 part）
import './zh.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { formerMap, renameCourse, renamedHash, renameRouteKeys, formerlyProblems, RESERVED_SLUGS } from '../lib/formerly.mjs'
import { RESERVED_SLUGS as QUESTION_RESERVED } from '../lib/questions.mjs'
import { loadCourses } from '../lib/courses.mjs'
import { checkCourses } from '../lib/check.mjs'
import { buildContent } from '../lib/content.mjs'
import { courseMarkdown, sectionMarkdown, startsPart } from '../lib/export.mjs'
import { gitTimeline } from '../lib/timeline.mjs'
import { gitHistory } from '../lib/history.mjs'

function tmpDir() {
  const base = path.resolve('.cache', 'test-tmp')
  fs.mkdirSync(base, { recursive: true })
  return fs.mkdtempSync(path.join(base, 'm-'))
}

/** 写一个课程目录：files 为 { 相对路径: 内容 } */
function write(dir, files) {
  for (const [rel, text] of Object.entries(files)) {
    const f = path.join(dir, rel)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, text)
  }
  return dir
}

const course = (title, extra = '') => `---\ntitle: ${title}\ndescription: 简介\n${extra}---\n`
const chapter = (title, order, extra = '') => `---\ntitle: ${title}\norder: ${order}\n${extra}---\n`
const section = (title, order, body = '') => `---\ntitle: ${title}\norder: ${order}\n${body ? 'status: written' : 'status: stub'}\n---\n${body}`

const MAP = new Map([
  ['job-search', 'job-guide'],
  ['industry-landscape', 'job-guide'],
])

test('formerMap：各课程 formerly 中的旧课程名 → 现在的课程名', () => {
  const m = formerMap([{ slug: 'job-guide', formerly: ['job-search', 'industry-landscape'] }, { slug: 'net' }])
  assert.deepEqual([...m], [...MAP])
})

test('renameCourse：只改第一段课程名，课程名需整段相同', () => {
  assert.equal(renameCourse('job-search:fde-role', MAP), 'job-guide:fde-role')
  assert.equal(renameCourse('job-search:§fde/role', MAP), 'job-guide:§fde/role')
  assert.equal(renameCourse('job-search/fde/role', MAP), 'job-guide/fde/role')
  assert.equal(renameCourse('job-search', MAP), 'job-guide')
  assert.equal(renameCourse('job-search-2:x', MAP), 'job-search-2:x')
  assert.equal(renameCourse('?2026-12-01|abc', MAP), '?2026-12-01|abc')
  assert.equal(renameCourse('net/job-search/x', MAP), 'net/job-search/x')
})

test('renamedHash：旧网址换成新课程名下的同一页面与小标题；其他网址返回 null', () => {
  assert.equal(renamedHash('#/job-search/fde/role#fde-role', MAP), '#/job-guide/fde/role#fde-role')
  assert.equal(renamedHash('#/industry-landscape', MAP), '#/job-guide')
  assert.equal(renamedHash('#/industry-landscape/', MAP), '#/job-guide/')
  assert.equal(renamedHash('#/job-search#x', MAP), '#/job-guide#x')
  assert.equal(renamedHash('#/job-guide/fde/role', MAP), null)
  assert.equal(renamedHash('#/progress', MAP), null)
  assert.equal(renamedHash('', MAP), null)
  assert.equal(renamedHash('#/', MAP), null)
  assert.equal(renamedHash('#/job-search-x/a', MAP), null)
  // 课程名被编码时同样识别
  assert.equal(renamedHash('#/job%2Dsearch/a', MAP), '#/job-guide/a')
})

test('renameRouteKeys（已读版本 lod-seen）：旧路由改为新路由，新旧都有时保留新路由的记录；无需改动时返回 null', () => {
  const seen = { 'job-search/fde/role': 'aaa', 'job-guide/fde/role': 'bbb', 'industry-landscape/banks/x': 'ccc', 'net/a/b': 'ddd' }
  assert.deepEqual(renameRouteKeys(seen, MAP), { 'job-guide/fde/role': 'bbb', 'job-guide/banks/x': 'ccc', 'net/a/b': 'ddd' })
  assert.equal(renameRouteKeys({ 'net/a/b': 'x' }, MAP), null)
  assert.equal(renameRouteKeys({}, MAP), null)
  assert.equal(renameRouteKeys(renameRouteKeys(seen, MAP), MAP), null)
})

test('保留名称在 lib/formerly.mjs 与 lib/questions.mjs 中相同', () => {
  assert.deepEqual(QUESTION_RESERVED, RESERVED_SLUGS)
})

test('formerlyProblems：旧课程名仍是现有课程、被两门课程认领、是保留名称、是本课程自己、格式不对时报错', () => {
  const c = (slug, formerly, rawFormerly = formerly) => ({ slug, formerly, rawFormerly })
  assert.deepEqual(formerlyProblems([c('job-guide', ['job-search', 'industry-landscape']), c('net', [], undefined)]), [])
  const p = formerlyProblems([
    c('job-guide', ['job-search', 'net', 'progress', 'job-guide', 'Bad Name']),
    c('other', ['job-search']),
    c('net', [], undefined),
    c('x', [], { a: 1 }),
  ])
  assert.equal(p.length, 6)
  assert.match(p[0], /「net」仍是一门现有课程/)
  assert.match(p[1], /「progress」是网页自身页面的路由/)
  assert.match(p[2], /不应列出本课程自己的名称/)
  assert.match(p[3], /「Bad Name」不是有效的课程名/)
  assert.match(p[4], /other\/index\.md: formerly 中的「job-search」已由 job-guide 认领/)
  assert.match(p[5], /x\/index\.md: formerly 应为课程名列表/)
})

/** 合并后的示例：job-guide 由 job-search 与 industry-landscape 合并而成，分两部 */
function merged(extra = {}) {
  return write(path.join(tmpDir(), 'courses'), {
    'job-guide/index.md': course('求职指南', 'formerly: [job-search, industry-landscape]\n'),
    'job-guide/methods/index.md': chapter('求职方法', 1, 'part: "Part I · Methods"\n'),
    'job-guide/methods/resume.md': section('简历', 1, '\n## 简历要点 {#resume-basics}\n\n正文\n'),
    'job-guide/fde/index.md': chapter('前沿部署工程师', 2, 'part: "Part I · Methods"\n'),
    'job-guide/fde/role.md': section('岗位', 1),
    'job-guide/banks/index.md': chapter('银行', 3, 'part: "Part II · Industries and Employers"\n'),
    'job-guide/banks/overview.md': section('概况', 1),
    ...extra,
  })
}

test('loadCourses：读出 formerly 与章的 part；章号跨部连续', () => {
  const [c] = loadCourses(merged())
  assert.deepEqual(c.formerly, ['job-search', 'industry-landscape'])
  assert.deepEqual(c.chapters.map((ch) => [ch.number, ch.part]), [
    ['1', 'Part I · Methods'],
    ['2', 'Part I · Methods'],
    ['3', 'Part II · Industries and Employers'],
  ])
  assert.deepEqual(c.chapters.map((_, i) => startsPart(c.chapters, i)), [true, false, true])
})

test('lod check：合并后的课程没有问题；旧课程目录仍在、部不相邻、指向旧课程名的链接都报错', () => {
  assert.deepEqual(checkCourses(merged()).problems, [])
  const dir = merged({
    'job-search/index.md': course('求职'),
    'job-guide/later/index.md': chapter('再谈方法', 4, 'part: "Part I · Methods"\n'),
    'job-guide/later/x.md': section('链接', 1, '\n## 链接 {#links}\n\n见[旧课程](/job-search/fde/role)\n'),
  })
  const p = checkCourses(dir).problems
  assert.ok(p.some((x) => /「job-search」仍是一门现有课程/.test(x)), p.join('\n'))
  assert.ok(p.some((x) => /part「Part I · Methods」的各章不相邻/.test(x)), p.join('\n'))
  assert.ok(p.some((x) => /站内链接 \/job-search\/fde\/role 指向的页面不存在/.test(x)), p.join('\n'))
})

test('构建：formerly 与 part 进入课程结构；formerly 设置有误时 invalid 非空（构建中止），旧课程名的链接仍是失效链接', () => {
  const ok = buildContent(merged(), { history: () => [], timeline: () => new Map() })
  const c = ok.courses[0]
  assert.deepEqual(c.formerly, ['job-search', 'industry-landscape'])
  assert.deepEqual(c.chapters.map((ch) => ch.part), ['Part I · Methods', 'Part I · Methods', 'Part II · Industries and Employers'])
  assert.deepEqual(ok.invalid, [])
  const bad = buildContent(
    merged({
      'net/index.md': course('网络', 'formerly: [job-search]\n'),
      'job-guide/methods/link.md': section('链接', 2, '\n## 链接 {#links}\n\n见[旧课程](/job-search/fde/role)\n'),
    }),
    { history: () => [], timeline: () => new Map() },
  )
  assert.equal(bad.invalid.length, 1)
  assert.match(bad.invalid[0], /已由 job-guide 认领/)
  assert.deepEqual(bad.broken, ['job-guide/methods/link.md → /job-search/fde/role'])
})

test('构建：没有 formerly 与 part 的课程，课程结构中不出现这两个字段（与以往逐字节相同）', () => {
  const { courses } = buildContent('test/fixtures/data/courses', { history: () => [], timeline: () => new Map() })
  const json = JSON.stringify(courses)
  assert.doesNotMatch(json, /"formerly"|"part"/)
})

test('整门课程导出：分部时部为二级标题，章、节、小标题各降一级；没有分部时不变', () => {
  const META = { route: 'g/m/r', number: '1.1', title: '简历', courseTitle: '求职指南', chapterNumber: 1, chapterTitle: '求职方法' }
  const sec = (slug, number, title, status = 'stub') => ({ slug, number, title, status })
  const c = {
    slug: 'g',
    title: '求职指南',
    chapters: [
      { slug: 'm', number: '1', title: '求职方法', part: 'Part I · Methods', sections: [sec('r', '1.1', '简历', 'written')] },
      { slug: 'f', number: '2', title: 'FDE', part: 'Part I · Methods', sections: [sec('x', '2.1', '岗位')] },
      { slug: 'b', number: '3', title: '银行', part: 'Part II · Industries', sections: [sec('o', '3.1', '概况')] },
    ],
  }
  const md = courseMarkdown(c, () => sectionMarkdown('## 要点 {#a}\n\n正文', META))
  assert.equal(md.match(/^## Part I · Methods$/gm).length, 1)
  assert.match(md, /^## Part II · Industries$/m)
  assert.match(md, /^### 第 1 章　求职方法$/m)
  assert.match(md, /^### 第 3 章　银行$/m)
  assert.match(md, /^#### 1\.1　简历$/m)
  assert.match(md, /^##### 1\.1\.1　要点$/m)
  assert.match(md, /^#### 2\.1　岗位\n\n（本节尚未编写。）$/m)
  assert.ok(md.indexOf('## Part I') < md.indexOf('### 第 1 章') && md.indexOf('### 第 2 章') < md.indexOf('## Part II'))
  // 没有分部：与以往相同
  const plain = { ...c, chapters: c.chapters.map(({ part, ...ch }) => ch) }
  const pm = courseMarkdown(plain, () => sectionMarkdown('## 要点 {#a}\n\n正文', META))
  assert.match(pm, /^## 第 1 章　求职方法$/m)
  assert.match(pm, /^### 1\.1　简历$/m)
  assert.doesNotMatch(pm, /Part I/)
})

test('合并课程时用 git mv 移动章目录：学习足迹的新增、编写时间与修订历史沿用原来的', () => {
  const dir = tmpDir()
  const git = (date, ...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      cwd: dir,
      stdio: 'ignore',
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
    })
  git('2026-12-01T10:00:00Z', 'init', '-q', '-b', 'main')
  write(path.join(dir, 'courses'), {
    'job-search/index.md': course('求职'),
    'job-search/fde/index.md': chapter('前沿部署工程师', 1),
    'job-search/fde/role.md': section('岗位', 1, '\n## 岗位定义 {#fde-role}\n\nFDE 的第一版正文，篇幅足够长，便于 Git 识别改名。\n'),
    'industry-landscape/index.md': course('行业'),
    'industry-landscape/banks/index.md': chapter('银行', 1),
    'industry-landscape/banks/overview.md': section('概况', 1),
  })
  git('2026-12-01T10:00:00Z', 'add', '-A')
  git('2026-12-01T10:00:00Z', 'commit', '-qm', '两门课程')
  fs.writeFileSync(path.join(dir, 'courses/job-search/fde/role.md'), section('岗位', 1, '\n## 岗位定义 {#fde-role}\n\nFDE 的第二版正文，篇幅足够长，便于 Git 识别改名。\n'))
  git('2026-12-02T10:00:00Z', 'commit', '-qam', '修订')
  // 合并：先用 git mv 移动章目录并单独提交，再改 frontmatter
  fs.mkdirSync(path.join(dir, 'courses/job-guide'))
  git('2026-12-03T10:00:00Z', 'mv', 'courses/job-search/fde', 'courses/job-guide/fde')
  git('2026-12-03T10:00:00Z', 'mv', 'courses/industry-landscape/banks', 'courses/job-guide/banks')
  git('2026-12-03T10:00:00Z', 'rm', '-q', 'courses/job-search/index.md', 'courses/industry-landscape/index.md')
  write(path.join(dir, 'courses'), { 'job-guide/index.md': course('求职指南', 'formerly: [job-search, industry-landscape]\n') })
  git('2026-12-03T10:00:00Z', 'add', '-A')
  git('2026-12-03T10:00:00Z', 'commit', '-qm', '合并')
  write(path.join(dir, 'courses'), { 'job-guide/fde/index.md': chapter('前沿部署工程师', 1, 'part: "Part I · Methods"\n') })
  git('2026-12-04T10:00:00Z', 'commit', '-qam', '分部')

  const courses = path.join(dir, 'courses')
  const t = gitTimeline(courses)
  assert.deepEqual(t.get('job-guide/fde/role.md'), { added: '2026-12-01T10:00:00Z', written: '2026-12-01T10:00:00Z' })
  assert.deepEqual(t.get('job-guide/banks/overview.md'), { added: '2026-12-01T10:00:00Z', written: null })
  assert.equal(t.has('job-search/fde/role.md'), false)
  const versions = gitHistory(courses).versions(path.join(courses, 'job-guide/fde/role.md'))
  assert.equal(versions.length, 3, '移动前的两个版本与移动后的版本都在')
  assert.deepEqual(checkCourses(courses).problems, [])
})
