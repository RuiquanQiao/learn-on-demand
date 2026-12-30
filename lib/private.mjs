// 私密课程：课程 index.md 的 frontmatter 写 private: true。发布到线上的 dist/ 中只有密文，本地网页 local-site/ 仍可直接阅读。
//
// 线上产物的做法是「先得到不含私密内容的公开视图，再单独加密其余部分」，而不是逐处删除：
//   publicView   从 buildContent 的结果中取出公开视图；
//   sealSite     公开视图照常拆成文件；完整内容中与公开视图不同的每一份数据都加密，写进 private/<密文摘要>.js；
//   leakProblems 对公开部分再查一遍私密课程的名称、路由、提问与附件，查到即中止构建。
// 会带出内容、因而都要处理的地方：内联的课程结构（标题、目录、简介、提问原话、学习目标、参考教材、formerly）、
// 各节正文与导出的 Markdown、修订记录、搜索的标题索引与正文索引、content/ 下的文件名、问题页、
// 公式字形、字体子集（用到哪些字）、courses/public 中的附件及其文件名、公开正文中的链接与课程名、构建缓存。
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import { splitContent } from './split.mjs'
import { loadCourses } from './courses.mjs'
import { loadQuestionPages } from './questions.mjs'
import { msg } from './lang.mjs'
import { ITERATIONS, normalizePassword, passwordKey, deriveBits, aesKey, sealBytes, sealJson } from './seal.mjs'

/* ---------- 密码 ---------- */
export const PASSWORD_ENV = 'LOD_PRIVATE_PASSWORD'
export const MIN_PASSWORD = 16
const MIN_DISTINCT = 8

/** 是否为发布构建：GitHub Actions 等 CI 都会设置 CI */
export const isCI = (env = process.env) => !!env.CI && env.CI !== 'false'

/** 密码不可用的原因；可用时为 null。说明文字中不包含密码 */
export function passwordProblem(password) {
  const p = [...normalizePassword(password)]
  if (!p.length)
    return msg(
      `存在私密内容，但未设置密码（环境变量 ${PASSWORD_ENV}），已中止发布，未生成任何线上文件。请由网站所有者在数据仓库的 Settings → Secrets and variables → Actions 中新建名为 ${PASSWORD_ENV} 的 Secret，并确认发布工作流的构建步骤传入了它`,
      `There is private content but no password (environment variable ${PASSWORD_ENV}). Publishing stopped and no online files were written. The site owner must create a secret named ${PASSWORD_ENV} under Settings → Secrets and variables → Actions of the data repository, and the build step of the publishing workflow must pass it in`,
    )
  if (p.length < MIN_PASSWORD || new Set(p).size < MIN_DISTINCT)
    return msg(
      `私密内容的密码过于简单，已中止发布：至少需要 ${MIN_PASSWORD} 个字符，其中至少 ${MIN_DISTINCT} 个互不相同。线上的密文任何人都能下载，并可在自己的计算机上不限次数地尝试密码，过短的密码会被试出。建议使用密码管理器生成，或由五个以上互不相关的词组成`,
      `The password for the private content is too simple, so publishing stopped: it needs at least ${MIN_PASSWORD} characters, ${MIN_DISTINCT} of them different. Anyone can download the encrypted files and try passwords on their own computer without limit, so a short password will be found. Use a password manager, or five or more unrelated words`,
    )
  return null
}

/** 在公开仓库的 GitHub Actions 中构建：课程原文本来就人人可见，加密网页没有意义 */
export function publicRepoProblem(env = process.env) {
  try {
    if (JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).repository?.private === false)
      return msg('存在私密内容，但数据仓库是公开的，任何人都能在 GitHub 上直接阅读原文，已中止发布。请先把数据仓库改为私有', 'There is private content, but the data repository is public and anyone can read the source on GitHub. Publishing stopped. Make the data repository private first')
  } catch {
    // 不在 GitHub Actions 中
  }
  return null
}

/* ---------- 哪些内容是私密的 ---------- */
const recordsOf = (c) => c.chapters.flatMap((ch) => ch.sections.flatMap((s) => s.questions))
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 正文中出现某门课程的路由：/课程、#/课程、课程/章 */
const routePattern = (slug, chapters = []) =>
  new RegExp(`(?:^|[#("'\\s\\\\])/${escapeRe(slug)}(?![\\w-])` + (chapters.length ? `|(?<![\\w/-])${escapeRe(slug)}/(?:${chapters.map(escapeRe).join('|')})(?![\\w-])` : ''))

/**
 * 私密内容的范围。
 * 提问：私密课程中记录的提问（原话可能含个人信息），以及追问它们的提问，在公开课程中的同一条记录也要隐去。
 * 问题页：写了 private: true、对应的提问私密、或正文链接到私密课程的，整页私密。
 * @param {object[]} courses loadCourses 或 buildContent 的课程
 * @param {{ id: string, q: string, body?: string, private?: boolean }[]} pages 问题页
 */
export function privateScope(courses, pages = []) {
  const secret = courses.filter((c) => c.private)
  const slugs = secret.flatMap((c) => [c.slug, ...(c.formerly || [])])
  const routes = secret.flatMap((c) => [c.slug, ...(c.formerly || [])].map((s) => routePattern(s, c.chapters.map((ch) => ch.slug))))
  const asked = new Set(secret.flatMap(recordsOf).map((r) => r.q).filter(Boolean).map(String))
  const hidden = new Set(pages.filter((p) => p.private || routes.some((re) => re.test(p.body || ''))).map((p) => p.id))
  const all = courses.flatMap(recordsOf)
  for (let size = -1; size !== asked.size + hidden.size; ) {
    size = asked.size + hidden.size
    for (const p of pages) {
      if (hidden.has(p.id) && p.q) asked.add(p.q)
      if (asked.has(p.q)) hidden.add(p.id)
    }
    for (const r of all) if (r.q && r.follows != null && asked.has(String(r.follows))) asked.add(String(r.q))
  }
  return { any: secret.length > 0 || hidden.size > 0, courses: secret, slugs, routes, asked, pages: hidden }
}

/** 供命令行标出私密内容：返回判断一个路由（课程/章/节 或 questions/ID）是否私密的函数 */
export function privateRoutes(coursesDir) {
  const { slugs, pages } = privateScope(loadCourses(coursesDir), loadQuestionPages(coursesDir))
  return (route) => {
    const [a, b = ''] = route.split(/[/#]/)
    return a === 'questions' ? pages.has(b) : slugs.includes(a)
  }
}
export const privateNote = () => msg('标为「私密」的内容只能写在私密课程中：不得在公开课程或公开的问题页中复述、链接或提及。', 'Content marked private stays in private courses: do not restate it, link to it or mention it in public courses or public question pages.')

/** 公开课程中的提问记录：私密的提问整条去掉；学习目标与批量编写只去掉文字，学习足迹仍能按来由归类 */
const publicRecords = (list, asked) =>
  list.filter((q) => !(asked.has(String(q.q)) && (q.kind == null || q.kind === 'question'))).map((q) => (asked.has(String(q.q)) ? { date: q.date, kind: q.kind, role: q.role, action: q.action, q: '' } : q))

const publicGoals = (goals, scope) => {
  const secret = new Set(scope.courses.flatMap((c) => c.goals.map((g) => g.text)))
  return goals.filter((g) => !secret.has(g.text))
}

/**
 * 不得出现在公开部分的文字：[说明, 判断函数]。只列能确定属于私密课程的标识；
 * 章节标题常是「概述」这类通用词，不在此列（它们只存在于已整体移除的课程结构中）。
 */
export function privateMarkers(scope, { titles = [], attachments = [] } = {}) {
  const forms = (s) => [...new Set([s, JSON.stringify(s).slice(1, -1), s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')])]
  const has = (s) => {
    const f = forms(s)
    return (text) => f.some((x) => text.includes(x))
  }
  return [
    ...scope.routes.map((re, i) => [msg(`私密课程 ${scope.slugs[i]} 的地址`, `the address of private course ${scope.slugs[i]}`), (t) => re.test(t)]),
    ...[...scope.pages].map((id) => [msg(`私密问题页 ${id} 的地址`, `the address of private question page ${id}`), (t) => routePattern(`questions/${id}`).test(t)]),
    ...[...scope.courses.map((c) => String(c.title)), ...titles].map((s) => [msg(`私密内容的标题「${s}」`, `the private title "${s}"`), has(s)]),
    ...[...scope.asked].filter((q) => [...q].length >= 8).map((q) => [msg('私密课程中的提问原话', 'a question from a private course'), has(q)]),
    ...attachments.map((f) => [msg(`私密附件 ${f}`, `the private attachment ${f}`), has(f)]),
  ]
}

/**
 * 课程文件的检查（lod check 与构建共用）：private 写法有误、公开内容链接到或提到私密课程。
 * @param {object[]} courses loadCourses 的结果；qpages：loadQuestionPages 的结果
 */
export function privacyProblems(coursesDir, courses, qpages) {
  const problems = courses.flatMap((c) => c.privacyIssues || [])
  for (const p of qpages) if (p.rawPrivate != null && typeof p.rawPrivate !== 'boolean') problems.push(msg(`questions/${p.id}.md: private 只能是 true 或 false`, `questions/${p.id}.md: private must be true or false`))
  const scope = privateScope(courses, qpages)
  if (!scope.any) return problems
  const marks = privateMarkers(scope, { titles: qpages.filter((p) => scope.pages.has(p.id) && p.title).map((p) => p.title) })
  const look = (where, text) => {
    for (const [what, test] of marks)
      if (test(text))
        problems.push(
          msg(
            `${where}: 公开内容中出现了${what}，发布后任何人都能看到。请删去；如只是课程名与通用词相同，请为私密课程改用更具体的标题`,
            `${where}: public content contains ${what}, which anyone could read once published. Remove it. If the course title merely equals a common phrase, give the private course a more specific title`,
          ),
        )
  }
  for (const c of courses) {
    if (c.private) continue
    look(`${c.slug}/index.md`, JSON.stringify([c.title, c.description, c.sources, publicGoals(c.goals, scope)]))
    for (const ch of c.chapters) {
      look(`${c.slug}/${ch.slug}/index.md`, JSON.stringify([ch.title, ch.part]))
      for (const s of ch.sections) {
        const raw = fs.readFileSync(path.join(coursesDir, c.slug, ch.slug, `${s.slug}.md`), 'utf8')
        const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---/, '')
        look(`${c.slug}/${ch.slug}/${s.slug}.md`, `${body}\n${JSON.stringify([s.title, s.refs, publicRecords(s.questions, scope.asked)])}`)
      }
    }
  }
  for (const p of qpages) if (!scope.pages.has(p.id)) look(`questions/${p.id}.md`, `${p.body}\n${JSON.stringify([p.title, p.q])}`)
  return problems
}

/* ---------- 公开视图 ---------- */
/** buildContent 结果中不含私密内容的部分，结构相同 */
export function publicView(content) {
  const { scope } = content
  const secret = (route) => {
    const [a, b] = route.split('/')
    return a === 'questions' ? scope.pages.has(b) : scope.slugs.includes(a)
  }
  const courses = content.courses
    .filter((c) => !c.private)
    .map((c) => {
      const chapters = c.chapters.map((ch) => ({ ...ch, sections: ch.sections.map((s) => ({ ...s, questions: publicRecords(s.questions, scope.asked) })) }))
      return { ...c, goals: publicGoals(c.goals, scope), chapters, stats: { ...c.stats, questions: recordsOf({ chapters }).length } }
    })
  const marks = privateMarkers(scope)
  const pages = {}
  for (const [route, p] of Object.entries(content.pages)) {
    if (secret(route)) continue
    // 公开的节以往曾链接到或提到私密课程时，那些旧版本不公开
    const versions = p.rev?.versions.filter((v) => {
      const text = JSON.stringify(v)
      return !marks.some(([, test]) => test(text))
    })
    pages[route] = p.rev && versions.length !== p.rev.versions.length ? { ...p, rev: { ...p.rev, versions } } : p
  }
  const used = new Set(JSON.stringify(pages).match(/mjg-[0-9a-f]{8}/g))
  return {
    ...content,
    courses,
    questions: content.questions.filter((q) => !q.private),
    pages,
    search: content.search.filter((p) => !secret(p.r)),
    glyphs: Object.fromEntries(Object.entries(content.glyphs).filter(([id]) => used.has(id))),
  }
}

/* ---------- 附件（courses/public） ---------- */
const TEXT_FILE = /\.(html?|css|js|mjs|svg|json|md|txt|opml|xml)$/i
const MIME = { '.html': 'text/html;charset=utf-8', '.htm': 'text/html;charset=utf-8', '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.css': 'text/css;charset=utf-8', '.js': 'text/javascript;charset=utf-8', '.json': 'application/json' }
const mimeOf = (f) => MIME[path.extname(f).toLowerCase()] || 'application/octet-stream'

const decoded = (s) => {
  const t = s.replace(/&amp;/g, '&')
  try {
    return decodeURIComponent(t)
  } catch {
    return t
  }
}

/** 一段文字中引用的附件 */
function mentions(text, files) {
  const tops = [...new Set([...files].map((f) => f.split('/')[0]))].map(escapeRe)
  const out = new Set()
  if (!tops.length) return out
  for (const m of text.matchAll(new RegExp(`(?<![\\w-])(?:${tops.join('|')})(?:/[^"'\\\\<>()\\s?#]+)?`, 'g'))) {
    const f = decoded(m[0])
    if (files.has(f)) out.add(f)
  }
  return out
}

/** 附件自身（演示、样式）引用的其他附件，相对于它所在的目录 */
function siblings(dir, file, files) {
  if (!TEXT_FILE.test(file)) return []
  const text = fs.readFileSync(path.join(dir, file), 'utf8')
  const out = []
  for (const m of text.matchAll(/["'(]([^"'()\s\\<>]+)["')]/g)) {
    const ref = decoded(m[1].replace(/[?#].*$/, ''))
    if (!ref || /^[a-z]+:|^\/\//i.test(ref)) continue
    const f = path.posix.normalize(path.posix.join(path.posix.dirname(file), ref))
    if (f !== file && files.has(f)) out.push({ ref: m[1], file: f })
  }
  return out
}

/** 附件按名称属于哪门课程：文件名或所在文件夹以课程名开头（images/<课程>-图.png、scans/<课程>/1.jpg），取最长的一个 */
export function ownerOf(file, slugs) {
  const hit = slugs.filter((s) => file.split('/').some((part) => part === s || part.startsWith(`${s}-`) || part.startsWith(`${s}.`)))
  return hit.sort((a, b) => b.length - a.length)[0] || null
}

/**
 * 附件分为三类：公开内容引用的照常发布；私密内容引用的加密；两者都没有引用的不发布
 * （可能是私密课程以往版本用过的照片，宁可少发布，也不泄露），由构建列出。
 */
export function splitAttachments(dir, view, content) {
  const files = new Set(
    fs.existsSync(dir)
      ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(dir, path.join(e.parentPath, e.name)).replace(/\\/g, '/')).sort()
      : [],
  )
  const reach = (start) => {
    const seen = new Set(start)
    for (const f of seen) for (const s of siblings(dir, f, files)) seen.add(s.file)
    return seen
  }
  const textOf = (c) => JSON.stringify([c.courses, c.questions, c.pages])
  const slugs = content.courses.flatMap((c) => [c.slug, ...(c.formerly || [])])
  const all = reach(mentions(textOf(content), files))
  // 直接放在 public 下的文件（CNAME、robots.txt 等）是网站自身的设置，不由正文引用，照常发布
  const own = [...files].filter((f) => !f.includes('/') && !all.has(f) && !content.scope.slugs.includes(ownerOf(f, slugs)))
  const open = reach([...mentions(textOf(view), files), ...own])
  const problems = [...open]
    .filter((f) => content.scope.slugs.includes(ownerOf(f, slugs)))
    .map((f) => msg(`公开内容引用了私密课程的附件 /${f}。请删去引用；如该文件可以公开，请改用不含私密课程名的文件名`, `Public content refers to /${f}, an attachment of a private course. Remove the reference, or rename the file without the private course name if it may be public`))
  return { open: [...open], sealed: [...all].filter((f) => !open.has(f)), omitted: [...files].filter((f) => !all.has(f) && !open.has(f)), problems }
}

/** 附件的内容；加密后网页以 blob 地址打开，相对路径失效，所以把它引用的其他附件内嵌进来 */
function standalone(dir, file, files, depth = 0) {
  const bytes = fs.readFileSync(path.join(dir, file))
  const refs = depth < 4 ? siblings(dir, file, files) : []
  if (!refs.length) return bytes
  let text = bytes.toString('utf8')
  for (const { ref, file: f } of refs) {
    const uri = `data:${mimeOf(f)};base64,${standalone(dir, f, files, depth + 1).toString('base64')}`
    for (const [a, b] of ['""', "''", '()']) text = text.replaceAll(a + ref + b, a + uri + b)
  }
  return Buffer.from(text)
}

/** 私密附件在网页中解密后才有地址：先把引用改写为 data-lod-*，由 app/private.js 填入 */
const deferAssets = (data, sealed) => {
  const fix = (html) => html.replace(/(\s)(src|href|data-view)="([^"]+)"/g, (m, sp, name, url) => (sealed.has(decoded(url)) ? `${sp}data-lod-${name.replace('data-', '')}="${url}"` : m))
  const walk = (v) => (typeof v === 'string' ? fix(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'md' ? x : walk(x)])) : v)
  return walk(data)
}

/* ---------- 加密 ---------- */
/**
 * @param {{ content: object, view: object, site: string, lang: string, password: string, publicDir: string, fonts: () => Promise<Record<string, string>>, iterations?: number }} o
 *   fonts：私密内容用到、公开部分没有的字，按字体给出 @font-face 样式
 * @returns {{ main: object, files: { name: string, source: string }[], attachments: object }} main 内联进 index.html，其中没有任何私密信息
 */
export async function sealSite({ content, view, site, lang, password, publicDir, fonts, iterations = ITERATIONS }) {
  const problem = passwordProblem(password)
  if (problem) throw new Error(problem)
  const attachments = splitAttachments(publicDir, view, content)
  if (attachments.problems.length) throw new Error(attachments.problems.join('\n'))

  const salt = randomBytes(16).toString('base64')
  const key = await aesKey(await deriveBits(await passwordKey(password), salt, iterations))
  const open = splitContent({ ...view, site, lang })
  const full = splitContent({ ...content, site, lang })
  const files = [...open.files]
  // 文件名取自密文：取自明文的摘要会让人核对自己对内容的猜测
  const add = (text) => {
    const id = createHash('sha256').update(text).digest('hex').slice(0, 20)
    const name = `private/${id}.js`
    files.push({ name, source: `window.__lodSealed(${JSON.stringify(name)},${JSON.stringify(text)});\n` })
    return name
  }

  // 完整内容中与公开视图相同的文件直接共用，其余全部加密
  const shared = new Set(open.files.map((f) => f.name))
  const sealedPaths = new Set(attachments.sealed)
  const renamed = new Map()
  for (const f of full.files) if (!shared.has(f.name)) renamed.set(f.name, add(await sealJson(key, f.key, deferAssets(f.data, sealedPaths))))
  const rename = (v) => (typeof v === 'string' ? (renamed.get(v) ?? v) : v && Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rename(x)])))

  const every = new Set([...attachments.sealed, ...attachments.open])
  const assets = {}
  for (const f of attachments.sealed) assets[f] = { file: add(await sealBytes(key, `asset:${f}`, standalone(publicDir, f, every))), type: mimeOf(f) }
  const extraFonts = {}
  for (const [k, css] of Object.entries(await fonts())) if (css.trim()) extraFonts[k] = add(await sealJson(key, `font:${k}`, css))

  const inner = { ...full.main, files: rename(full.main.files), assets, fonts: extraFonts }
  const main = { ...open.main, sealed: { salt, iterations, check: await sealJson(key, 'check', 1), main: add(await sealJson(key, 'main', inner)) } }

  // 最后一道检查：公开的数据与附件中不得出现私密内容的标识
  const marks = privateMarkers(content.scope, { titles: content.questions.filter((q) => q.private && q.title).map((q) => q.title), attachments: attachments.sealed })
  const readable = [['index.html', JSON.stringify(open.main)], ...open.files.map((f) => [f.name, f.source]), ...attachments.open.filter((f) => TEXT_FILE.test(f)).map((f) => [f, fs.readFileSync(path.join(publicDir, f), 'utf8')])]
  const leaks = readable.flatMap(([name, text]) => marks.filter(([, test]) => test(name) || test(text)).map(([what]) => msg(`${name} 中含有${what}`, `${name} contains ${what}`)))
  if (leaks.length) throw new Error(msg('线上文件中出现私密内容，已中止发布：\n', 'Private content found in the online files. Publishing stopped:\n') + leaks.join('\n'))
  return { main, files, attachments }
}
