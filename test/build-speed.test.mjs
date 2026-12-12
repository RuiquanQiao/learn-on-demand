// 构建速度：修订历史一次读出、渲染与修订比较按内容缓存、公式渲染器、字体裁剪缓存。
// 这些改动都不能改变构建结果：每项都与不用缓存、逐个文件读历史、原版公式插件的结果逐字节比较。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import MarkdownIt from 'markdown-it'
import mathjax3 from 'markdown-it-mathjax3'
import { gitHistory } from '../lib/history.mjs'
import { gitTimeline } from '../lib/timeline.mjs'
import { buildContent } from '../lib/content.mjs'
import { openCache, cacheSources } from '../lib/cache.mjs'
import { renderMathBatch } from '../lib/mathjax.mjs'
import { buildFontScript } from '../lib/fonts.mjs'

function tmpDir() {
  const base = path.resolve('.cache', 'test-tmp')
  fs.mkdirSync(base, { recursive: true })
  return fs.mkdtempSync(path.join(base, 'speed-'))
}

const gitIn = (cwd, env = {}) => (...args) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...env },
  })

const section = (title, body, extra = '') => `---\ntitle: ${title}\norder: 1\nstatus: written\n${extra}---\n\n${body}\n`

/** 一个带历史的示例仓库：多次修改、改名移动、只改 frontmatter、删除的文件、未提交的文件 */
function makeRepo(n = 30) {
  const dir = tmpDir()
  const git = gitIn(dir)
  git('init', '-q', '-b', 'main')
  const courses = path.join(dir, 'courses')
  const f = (i) => path.join(courses, 'c', 'ch', `s${i}.md`)
  fs.mkdirSync(path.dirname(f(0)), { recursive: true })
  let day = 1
  const commit = (msg) => {
    git('add', '-A')
    const d = `2026-12-${String(day++).padStart(2, '0')}T10:00:00Z`
    gitIn(dir, { GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d })('commit', '-q', '-m', msg)
  }
  for (let i = 0; i < n; i++) fs.writeFileSync(f(i), section(`节 ${i}`, `## 甲 {#a}\n\n第一版 ${i}。`))
  fs.writeFileSync(path.join(courses, 'c', 'ch', 'gone.md'), section('删掉的节', '会被删除'))
  commit('v1')
  for (let i = 0; i < n; i += 2) fs.writeFileSync(f(i), section(`节 ${i}`, `## 甲 {#a}\n\n第二版 ${i}。\n\n多一段。`))
  fs.rmSync(path.join(courses, 'c', 'ch', 'gone.md'))
  commit('v2')
  // 改名并移动到另一章，随后再改一次
  fs.mkdirSync(path.join(courses, 'c', 'ch2'), { recursive: true })
  fs.renameSync(f(1), path.join(courses, 'c', 'ch2', 'moved.md'))
  commit('move')
  fs.writeFileSync(path.join(courses, 'c', 'ch2', 'moved.md'), section('节 1', '## 甲 {#a}\n\n移动后改写。'))
  fs.writeFileSync(f(2), section('节 2', `## 甲 {#a}\n\n第二版 2。\n\n多一段。`, 'questions:\n  - q: 只改提问记录\n    date: 2026-12-03\n'))
  commit('v3')
  fs.writeFileSync(path.join(courses, 'c', 'ch', 'new.md'), section('未提交', '还没有提交'))
  return { dir, courses, files: [...Array(n).keys()].filter((i) => i !== 1).map(f).concat(path.join(courses, 'c', 'ch2', 'moved.md'), path.join(courses, 'c', 'ch', 'new.md')) }
}

/** 逐个文件读历史（原来的做法，git log --follow 加 git show），作为比较的标准 */
function perFile(file) {
  const run = (args) => execFileSync('git', args, { cwd: path.dirname(file), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  if (!run(['ls-files', '--', path.basename(file)]).trim()) return []
  const lines = run(['log', '--follow', '-n20', '--format=%H %cI', '--name-only', '--', path.basename(file)]).split('\n').filter(Boolean)
  const out = []
  for (let k = 0; k + 1 < lines.length; k += 2) {
    const [hash, date] = lines[k].split(' ')
    out.push({ date, text: run(['show', `${hash}:${lines[k + 1]}`]) })
  }
  return out
}

/** 统计一段代码运行期间启动的 git 进程数（Git 的 trace2 事件日志） */
function countGit(fn) {
  const log = path.join(tmpDir(), 'trace.json')
  const old = process.env.GIT_TRACE2_EVENT
  process.env.GIT_TRACE2_EVENT = log
  try {
    fn()
  } finally {
    if (old === undefined) delete process.env.GIT_TRACE2_EVENT
    else process.env.GIT_TRACE2_EVENT = old
  }
  if (!fs.existsSync(log)) return 0
  return fs.readFileSync(log, 'utf8').split('\n').filter((l) => l.includes('"event":"version"')).length
}

test('gitHistory 与逐个文件 git log --follow 的结果相同：多次修改、改名移动、只改 frontmatter、未提交的文件', () => {
  const { courses, files } = makeRepo(12)
  const h = gitHistory(courses)
  for (const file of files) {
    const want = perFile(file)
    const got = h.versions(file)
    const texts = h.read(got.map((v) => v.blob))
    assert.deepEqual(
      got.map((v) => ({ date: v.date, text: texts.get(v.blob) })),
      want,
      path.relative(courses, file),
    )
  }
  assert.equal(h.versions(files.at(-2)).length, 3) // 第一版、改名、改名后改写：改名前的版本也归到移动后的文件
  assert.deepEqual(h.versions(files.at(-1)), [])
})

test('读修订历史启动的 git 进程数与节数无关（逐个文件读时上千节要启动上万个进程）', () => {
  const { courses, files } = makeRepo(30)
  const baseline = countGit(() => files.slice(0, 5).forEach(perFile))
  assert.ok(baseline >= 10, `计数有效：逐个文件读 5 节启动了 ${baseline} 个 git 进程`)
  const n = countGit(() => {
    const h = gitHistory(courses)
    h.read(files.flatMap((f) => h.versions(f).map((v) => v.blob)))
  })
  assert.ok(n <= 4, `读 ${files.length} 节的历史启动了 ${n} 个 git 进程`)
})

test('不在 Git 仓库中、或仓库还没有提交时没有历史，不报错', () => {
  const plain = tmpDir()
  fs.mkdirSync(path.join(plain, 'courses'))
  assert.deepEqual(gitHistory(path.join(plain, 'courses')).versions(path.join(plain, 'courses', 'x.md')), [])
  const empty = tmpDir()
  gitIn(empty)('init', '-q')
  fs.mkdirSync(path.join(empty, 'courses'))
  assert.deepEqual(gitHistory(path.join(empty, 'courses')).versions(path.join(empty, 'courses', 'x.md')), [])
  assert.equal(gitTimeline(path.join(empty, 'courses')).size, 0)
})

test('构建缓存：结果与不用缓存时逐字节相同；没改的节不再渲染，改一节只重算这一节', () => {
  const { dir, courses } = makeRepo(8)
  // 补上课程与章的 index.md，成为可构建的课程
  fs.writeFileSync(path.join(courses, 'c', 'index.md'), '---\ntitle: 课程\n---\n')
  fs.writeFileSync(path.join(courses, 'c', 'ch', 'index.md'), '---\ntitle: 章一\norder: 1\n---\n')
  fs.writeFileSync(path.join(courses, 'c', 'ch2', 'index.md'), '---\ntitle: 章二\norder: 2\n---\n')
  const fresh = () => JSON.stringify(buildContent(courses))
  const cacheDir = path.join(dir, 'cache')
  const cached = () => {
    const cache = openCache(cacheDir, 'v')
    return { out: JSON.stringify(buildContent(courses, { cache })), stats: cache.stats }
  }
  const want = fresh()
  const cold = cached()
  assert.equal(cold.out, want)
  assert.equal(cold.stats.hit, 0)
  const warm = cached()
  assert.equal(warm.out, want)
  assert.equal(warm.stats.miss, 0, '第二次构建全部取自缓存')

  // 改一节：只有这一节的渲染与修订记录重新计算
  fs.appendFileSync(path.join(courses, 'c', 'ch', 's4.md'), '\n新加的一段。\n')
  const again = cached()
  assert.equal(again.out, fresh())
  assert.equal(again.stats.miss, 2, '一次渲染、一次修订比较')
})

test('公式渲染器的输出与 markdown-it-mathjax3 逐字节相同', () => {
  const formulas = [
    ['x^2', false],
    ['\\frac{a}{b} + \\sqrt{x}', true],
    ['\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}', true],
    ['\\color{red}{y} \\text{文字}', false],
    ['\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}', true],
    ['\\mathbb{R}^n \\to \\mathcal{L}', false],
    ['x^2', false], // 重复的公式取自本次构建的转换结果
    ['\\undefinedcommand', false], // 错误的公式
  ]
  const md = new MarkdownIt().use(mathjax3)
  const want = formulas.map(([tex, display]) => (display ? md.render(`$$${tex}$$`).trim() : md.renderInline(`$${tex}$`)))
  assert.deepEqual(renderMathBatch(formulas.map(([tex, display]) => ({ tex, display }))), want)
  assert.deepEqual(renderMathBatch([]), [])
})

test('字体裁剪缓存：用到的字相同就取用上次的结果，与文字顺序无关', async () => {
  const cache = openCache(path.join(tmpDir(), 'cache'), 'v')
  const a = await buildFontScript('hei', '学习足迹abc')
  const b = await buildFontScript('hei', '学习足迹abc', cache)
  assert.equal(b.js, a.js)
  assert.equal(cache.stats.hit, 0)
  const c = await buildFontScript('hei', 'cba迹足习学学', cache)
  assert.equal(c.js, a.js)
  assert.equal(cache.stats.hit, 1)
  // 新增一个字：只重新裁剪含这个字的字体文件，结果与不用缓存时相同
  const before = cache.stats.miss
  const d = await buildFontScript('hei', '学习足迹abc龘', cache)
  assert.equal(d.js, (await buildFontScript('hei', '学习足迹abc龘')).js)
  assert.notEqual(d.js, a.js)
  assert.equal(cache.stats.miss - before, 1 + 2, '整套一次、黑体两个字重的字体文件各一次')
})

test('缓存版本只随缓存结果依赖的源文件变化：改学习足迹、课程排序等文件后缓存照常使用', () => {
  const src = cacheSources()
  for (const f of ['render.mjs', 'math.mjs', 'mathjax.mjs', 'export.mjs', 'history.mjs', 'fonts.mjs', 'cache.mjs']) assert.ok(src.includes(f), f)
  for (const f of ['content.mjs', 'courses.mjs', 'footprint.mjs', 'timeline.mjs', 'local-sync.mjs']) assert.ok(!src.includes(f), f)
})
