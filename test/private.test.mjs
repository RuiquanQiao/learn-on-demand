// 私密课程（lib/private.mjs）：线上产物 dist/ 中搜不到任何私密内容，没有可用的密码时不发布，没有私密课程时一切照旧。
// 示例数据见 make-private-fixture.mjs，全部虚构；密码仅用于测试。几次构建各用自己的目录，同时进行。
import './zh.mjs'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { spawn } from 'node:child_process'
import { makePrivateFixture, filesIn, markersIn, PASSWORD, SHARED_Q, FOLLOW_Q } from './make-private-fixture.mjs'
import { passwordProblem, publicRepoProblem, privacyProblems, ownerOf, MIN_PASSWORD } from '../lib/private.mjs'
import { loadCourse, loadCourses } from '../lib/courses.mjs'
import { loadQuestionPages } from '../lib/questions.mjs'
import { buildContent } from '../lib/content.mjs'
import { publicView } from '../lib/private.mjs'
import { passwordKey, deriveBits, aesKey, openJson, openBytes } from '../lib/seal.mjs'

const ROOT = path.resolve('.cache', 'private-test')
const at = (name, ...rest) => path.join(ROOT, name, ...rest)

/** 运行 lod；与密码、CI 有关的环境变量一律由测试给出，不受运行环境影响 */
function lod(cmd, dir, env = {}) {
  const base = { ...process.env, LOD_LANG: 'zh' }
  for (const k of ['CI', 'GITHUB_EVENT_PATH', 'LOD_PRIVATE_PASSWORD', 'LOD_DATA', 'LOD_NO_CACHE']) delete base[k]
  return new Promise((resolve) => {
    const p = spawn(process.execPath, ['bin/lod.mjs', ...cmd, '--data', dir], { env: { ...base, ...env }, windowsHide: true })
    let out = ''
    p.stdout.on('data', (b) => (out += b))
    p.stderr.on('data', (b) => (out += b))
    p.on('close', (status) => resolve({ status, out }))
  })
}
/** 旧的 dist/：含有明文，任何情况下都不得原样留下 */
const staleDist = (dir) => {
  fs.mkdirSync(path.join(dir, 'dist'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'dist', 'index.html'), 'ZQXstale')
}
const leaks = (files) => files.flatMap(([name, bytes]) => markersIn(name + '\n' + bytes.toString('utf8')).map((m) => `${name}: ${m}`))

const run = {}
before(async () => {
  const names = ['sealed', 'open', 'ci', 'local', 'missing', 'short', 'publicrepo', 'link']
  await Promise.all(names.map((n) => makePrivateFixture(at(n), { secret: n !== 'open', files: n === 'link' ? { 'courses/garden/soil/light.md': '---\ntitle: 光照\norder: 2\nstatus: written\n---\n\n## 光照时长 {#light-hours}\n\n见[另一处](/zqx-dossier/zqx-tax/zqx-return)。\n' } : {} })))
  for (const n of ['ci', 'local', 'missing', 'short', 'publicrepo', 'link']) staleDist(at(n))
  // CI 恢复的旧缓存：课程改为私密之前存下的明文
  for (const d of ['0000old', '1111old']) {
    fs.mkdirSync(at('ci', '.git/lod-cache', d, 'aa'), { recursive: true })
    fs.writeFileSync(at('ci', '.git/lod-cache', d, 'aa', 'x'), 'ZQXstalecache')
  }
  const event = path.join(ROOT, 'event.json')
  fs.writeFileSync(event, '{"repository":{"private":false}}')
  const LOD_PRIVATE_PASSWORD = PASSWORD
  const jobs = {
    sealed: () => lod(['build'], at('sealed'), { LOD_PRIVATE_PASSWORD }),
    open: () => lod(['build'], at('open')),
    ci: () => lod(['build'], at('ci'), { CI: 'true', LOD_PRIVATE_PASSWORD }),
    local: () => lod(['build'], at('local')),
    missing: () => lod(['build'], at('missing'), { CI: 'true' }),
    short: () => lod(['build'], at('short'), { CI: 'true', LOD_PRIVATE_PASSWORD: 'zq7-short-pw' }),
    publicrepo: () => lod(['build'], at('publicrepo'), { CI: 'true', GITHUB_EVENT_PATH: event, LOD_PRIVATE_PASSWORD }),
    link: () => lod(['build'], at('link'), { CI: 'true', LOD_PRIVATE_PASSWORD }),
    check: () => lod(['check'], at('sealed')),
    checkLink: () => lod(['check'], at('link')),
    outline: () => lod(['outline'], at('sealed')),
    find: () => lod(['find', '光照', 'ZQXheading'], at('sealed')),
  }
  await Promise.all(Object.entries(jobs).map(async ([k, f]) => (run[k] = await f())))
})
after(() => fs.rmSync(ROOT, { recursive: true, force: true }))

test('线上产物的文件名与内容中没有任何私密标记；本地网页可直接阅读', () => {
  assert.equal(run.sealed.status, 0, run.sealed.out)
  assert.equal(run.ci.status, 0, run.ci.out)
  for (const n of ['sealed', 'ci']) {
    const files = filesIn(at(n, 'dist'))
    assert.ok(files.some(([f]) => f.startsWith('private/')))
    assert.deepEqual(leaks(files), [])
  }
  // 标记确实埋进了各处：同一次构建的本地网页中都能找到
  const local = new Set(filesIn(at('sealed', 'local-site')).flatMap(([f, b]) => markersIn(f + '\n' + b.toString('utf8'))))
  const planted = 'title description goal source chapter part section location heading body history link caption credit scan demo file notes point other qtitle ftitle shared follow answer summary demotitle demobody'.split(' ')
  assert.deepEqual(planted.filter((m) => !local.has('ZQX' + m)), [])
  assert.ok(!fs.existsSync(at('ci', 'local-site')), 'CI 中不生成可直接阅读的版本')
})

test('公开部分与「从未有过私密课程」的网站逐字节相同：标题、搜索、字体子集、公式字形都不带出私密内容', () => {
  assert.equal(run.open.status, 0, run.open.out)
  const pick = (dir) => new Map(filesIn(dir).filter(([f]) => !f.startsWith('private/')))
  const a = pick(at('sealed', 'dist'))
  const b = pick(at('open', 'dist'))
  // 公开节的旧版本提到过私密课程，这一版不公开，与从未有过时一致
  assert.deepEqual([...a.keys()].sort(), [...b.keys()].sort())
  for (const [f, bytes] of a) if (f !== 'index.html') assert.ok(bytes.equals(b.get(f)), f)
})

test('没有私密课程时：dist 与 local-site 相同，没有密文，也不需要密码', () => {
  const a = new Map(filesIn(at('open', 'dist')))
  const b = new Map(filesIn(at('open', 'local-site')))
  assert.deepEqual([...a.keys()], [...b.keys()])
  for (const [f, bytes] of a) assert.ok(bytes.equals(b.get(f)), f)
  assert.ok(![...a.keys()].some((f) => f.startsWith('private/')))
  assert.ok(!a.get('index.html').includes('"iterations"'))
})

const sealedInfo = (dir) => {
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8')
  const str = (k) => html.match(new RegExp(`["\`]?${k}["\`]?:\\s*["'\`]([^"'\`]+)["'\`]`))[1]
  const salt = str('salt')
  const near = html.slice(html.indexOf(salt) - 200, html.indexOf(salt) + 1500)
  const get = (k) => near.match(new RegExp(`${k}["\`]?:\\s*["'\`]([^"'\`]+)["'\`]`))[1]
  return { salt, iterations: Number(near.match(/iterations["`]?:\s*([\de]+)/)[1]), check: get('check'), main: get('main') }
}
const cipherOf = (dir, name) => JSON.parse('[' + fs.readFileSync(path.join(dir, name), 'utf8').match(/__lodSealed\((.*)\)/)[1] + ']')[1]

test('正确的密码可以解出全部内容，错误的密码不可以；每次构建换新的盐', async () => {
  const dist = at('sealed', 'dist')
  const info = sealedInfo(dist)
  assert.ok(info.iterations >= 600000, 'PBKDF2-SHA-256 的迭代次数不低于 OWASP 建议的 60 万次')
  const keyOf = async (p) => aesKey(await deriveBits(await passwordKey(p), info.salt, info.iterations))
  await assert.rejects(keyOf(PASSWORD + '!').then((k) => openJson(k, 'check', info.check)))
  const key = await keyOf(`  ${PASSWORD} `) // 首尾空格不影响
  assert.equal(await openJson(key, 'check', info.check), 1)
  await assert.rejects(openJson(key, 'check', cipherOf(dist, info.main)), '密文不能挪作他用')
  const main = await openJson(key, 'main', cipherOf(dist, info.main))
  assert.equal(main.courses.find((c) => c.slug === 'zqx-dossier').title, '示例人物的档案ZQXtitle')
  const pages = await openJson(key, 'course:zqx-dossier', cipherOf(dist, main.files.courses['zqx-dossier']))
  const page = pages['zqx-dossier/zqx-tax/zqx-return']
  assert.match(page.html, /正文ZQXbody/)
  assert.match(JSON.stringify(page.rev), /旧版本ZQXhistory/)
  assert.match(page.html, /data-lod-src="[^"]*zqx-dossier-photo\.png"/)
  assert.ok(!page.html.includes('data-online'), '打印时不附无法访问的网址')
  assert.ok(!page.md.includes('example.github.io/learning/images/zqx'), '导出的 Markdown 中不写打不开的附件网址')
  const demo = main.assets['demos/zqx-dossier-demo.html']
  const html = new TextDecoder().decode(await openBytes(key, 'asset:demos/zqx-dossier-demo.html', cipherOf(dist, demo.file)))
  assert.match(html, /演示内容ZQXdemobody/)
  assert.match(html, /src="data:image\/png;base64,/, '演示引用的图片内嵌在密文中')
  assert.ok(Object.keys(main.fonts).length, '只有私密内容用到的字另存为加密的字体')
  assert.notEqual(info.salt, sealedInfo(at('ci', 'dist')).salt)
})

test('没有密码、密码过短、仓库公开、公开内容链接到私密课程：发布构建报错中止，不留下 dist/', () => {
  const want = { missing: /未设置密码.*Secret/, short: /至少需要 16 个字符/, publicrepo: /公开/, link: /garden\/soil\/light\.md: 公开内容中出现了/ }
  for (const [n, message] of Object.entries(want)) {
    assert.notEqual(run[n].status, 0, n)
    assert.match(run[n].out, message, n)
    assert.deepEqual(filesIn(at(n, 'dist')), [], n)
  }
  assert.ok(!run.short.out.includes('zq7-short-pw'))
  assert.match(run.checkLink.out, /公开内容中出现了/)
  assert.notEqual(run.checkLink.status, 0)
  assert.equal(run.check.status, 0, run.check.out)
})

test('本机没有密码：只更新本地网页，并删去旧的 dist/', () => {
  assert.equal(run.local.status, 0, run.local.out)
  assert.match(run.local.out, /未生成 dist\//)
  assert.deepEqual(filesIn(at('local', 'dist')), [])
  assert.ok(fs.readFileSync(at('local', 'local-site', 'index.html'), 'utf8').includes('ZQXtitle'))
})

test('密码不出现在输出、产物、构建记录与缓存中；缓存中没有私密内容，CI 中连旧的明文缓存一并删去', () => {
  for (const [k, r] of Object.entries(run)) assert.ok(!r.out.includes(PASSWORD), k)
  for (const n of ['sealed', 'ci']) {
    const files = [...filesIn(at(n, 'dist')), ...filesIn(at(n, '.cache')), ...filesIn(at(n, '.git/lod-cache')), ...filesIn(at(n, 'local-site'))]
    for (const [f, b] of files) assert.ok(!b.includes(PASSWORD), `${n} ${f}`)
    const cache = filesIn(at(n, '.git/lod-cache'))
    assert.ok(cache.length > 3)
    const plain = cache.map(([f, b]) => [f, b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b])
    assert.deepEqual(leaks(plain), [])
  }
  assert.ok(!fs.existsSync(at('ci', '.git/lod-cache/0000old')))
})

test('命令行标出私密课程', () => {
  assert.match(run.outline.out, /ZQXtitle（私密）/)
  assert.doesNotMatch(run.outline.out, /园艺入门（私密）/)
  assert.match(run.find.out, /zqx-return#zqx-kp（私密）/)
  assert.match(run.find.out, /不得在公开课程/)
})

/* ---------- 不需要构建的检查 ---------- */
const tmp = (name, files) => {
  const dir = at('unit', name)
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), text)
  }
  return path.join(dir, 'courses')
}
const course = (extra = '', body = '正文。') => ({
  'index.md': `---\ntitle: 示例\n${extra}---\n`,
  'a/index.md': '---\ntitle: 甲\norder: 1\n---\n',
  'a/s.md': `---\ntitle: 乙\norder: 1\nstatus: written\n---\n\n## 丙 {#c}\n\n${body}\n`,
})
const under = (slug, files) => Object.fromEntries(Object.entries(files).map(([k, v]) => [`courses/${slug}/${k}`, v]))

test('private 写法有误时按私密处理，并由检查指出', () => {
  for (const [i, v] of ['private: yes', 'private: "true"', 'private: 1', 'Private: true', 'private: true\ntitle: [未闭合'].entries()) {
    const dir = tmp(`flag${i}`, under('x', course(v + '\n')))
    assert.equal(loadCourse(dir, 'x').private, true, v)
  }
  for (const v of ['', 'private: false\n']) assert.equal(loadCourse(tmp('off' + v.length, under('x', course(v))), 'x').private, false)
  const dir = tmp('word', under('x', course('private: secret\n')))
  assert.match(privacyProblems(dir, loadCourses(dir), []).join('\n'), /只能是 true 或 false/)
  const ch = tmp('chapter', { ...under('x', course()), 'courses/x/a/index.md': '---\ntitle: 甲\nprivate: true\n---\n' })
  assert.match(privacyProblems(ch, loadCourses(ch), []).join('\n'), /对整门课程生效/)
})

test('密码与仓库的检查', () => {
  assert.equal(passwordProblem(PASSWORD), null)
  assert.ok(passwordProblem('a'.repeat(MIN_PASSWORD * 2)), '重复字符')
  assert.ok(passwordProblem(' '.repeat(40)))
  assert.ok(passwordProblem('x1y2z3w4a5b6c7d'), '15 个字符')
  const f = path.join(ROOT, 'e.json')
  fs.mkdirSync(ROOT, { recursive: true })
  fs.writeFileSync(f, '{"repository":{"private":true}}')
  assert.equal(publicRepoProblem({ GITHUB_EVENT_PATH: f }), null)
  assert.equal(publicRepoProblem({}), null)
})

test('公开课程中的同一提问与它的追问隐去，学习目标等批量记录只去掉文字', () => {
  const dir = path.join(ROOT, 'sealed', 'courses')
  const content = buildContent(dir, { lang: 'zh' })
  const view = publicView(content)
  assert.deepEqual(view.courses.map((c) => c.slug), ['garden'])
  assert.deepEqual(view.questions, [])
  const text = JSON.stringify([view.courses, view.questions, view.pages, view.search, view.glyphs])
  for (const q of [SHARED_Q, FOLLOW_Q]) assert.ok(!text.includes(q))
  assert.match(text, /多久浇一次水/)
  assert.equal(loadQuestionPages(dir).length, 1)
  assert.equal(content.questions[0].private, true, '对应私密提问的问题页整页私密')
})

test('从私密课程移到公开课程的节：移动之前的版本不公开；historySince 只公开之后的修订', () => {
  const dir = tmp('moved', { ...under('secret-one', course('private: true\n')), ...under('open', { ...course(), 'a/s.md': course()['a/s.md'].replace('title: 乙', 'title: 乙\nhistorySince: 2026-12-02') }), ...under('plain', course()) })
  const text = (s) => `---\ntitle: 乙\n---\n\n## 丙 {#c}\n\n${s}\n`
  const list = [
    { date: '2026-12-03T00:00:00Z', blob: 'n', path: 'courses/x/a/s.md' },
    { date: '2026-12-01T00:00:00Z', blob: 'o', path: 'courses/secret-one/a/s.md' },
  ]
  const history = { versions: () => list, read: () => new Map([['n', text('较新的旧版。')], ['o', text('最早的旧版。')]]) }
  const { pages } = buildContent(dir, { lang: 'zh', history })
  const old = (slug) => pages[`${slug}/a/s`].rev.versions.map((v) => v.date.slice(0, 10))
  assert.deepEqual(old('plain'), ['2026-12-03'])
  assert.deepEqual(old('open'), ['2026-12-03'])
  assert.deepEqual(old('secret-one'), ['2026-12-03', '2026-12-01'])
})

test('附件按文件名归属最具体的课程', () => {
  assert.equal(ownerOf('images/tax-notes-1.png', ['tax', 'tax-notes']), 'tax-notes')
  assert.equal(ownerOf('scans/tax/1.jpg', ['tax']), 'tax')
  assert.equal(ownerOf('images/syntax-1.png', ['tax']), null)
})
