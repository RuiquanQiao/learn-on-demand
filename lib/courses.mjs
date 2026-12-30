// 读取 courses/ 目录，得到全部课程的结构。
// 目录约定：
//   courses/<课程>/index.md            课程首页，frontmatter 含 title、description、sources、basis
//   courses/<课程>/<章>/index.md       章，frontmatter 含 title、order
//   courses/<课程>/<章>/<节>.md        节，frontmatter 含 title、order、status、refs、questions
// 文件即唯一的数据来源：网页、侧边栏、检查脚本都从这里读。
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { isLangTag, msg } from './lang.mjs'

// progress 是网页「学习概况」页的路由，不能作为课程目录名
const RESERVED = new Set(['public', 'node_modules', 'progress'])

// 单个文件的 frontmatter 写错时不抛出，而是带上 error 返回，
// 这样网页和目录照常可用，由 npm run check 指出具体是哪个文件。
function readFront(file) {
  const raw = fs.readFileSync(file, 'utf8')
  try {
    const { data, content } = matter(raw, {}) // 传入 options 以绕过 gray-matter 的缓存：其缓存在解析前写入，出错的文件第二次读取会不再报错
    return { data, content, error: null }
  } catch (e) {
    return { data: {}, content: '', error: String(e.reason || e.message).split('\n')[0], raw }
  }
}

function listDirs(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !RESERVED.has(d.name) && !d.name.startsWith('.'))
    .map((d) => d.name)
}

// 排序用固定的语言规则：不写时按系统语言排序，本机（中文）与 CI（英文）排出的顺序不同，本地网页就与线上不一致
const collator = new Intl.Collator('zh-Hans-CN')

function byOrder(a, b) {
  const oa = typeof a.order === 'number' ? a.order : Number.POSITIVE_INFINITY
  const ob = typeof b.order === 'number' ? b.order : Number.POSITIVE_INFINITY
  if (oa !== ob) return oa - ob
  return collator.compare(a.slug, b.slug)
}

/** 节的状态：frontmatter 里显式写了就用它，否则正文非空即视为已编写。 */
export function sectionStatus(data, content) {
  if (data.status === 'stub' || data.status === 'written') return data.status
  return content.trim().length > 0 ? 'written' : 'stub'
}

function toDateString(v) {
  if (!v) return null
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  return String(v)
}

/** frontmatter 中的 private；不分大小写，键名写成 Private 时同样识别 */
const rawPrivateOf = (data) => Object.entries(data).find(([k]) => k.toLowerCase() === 'private')?.[1]

/** @param {{ lang?: string }} [defaults] lang：课程没写 lang 时使用的语言（学习数据目录的 lang） */
export function loadCourse(coursesDir, slug, { lang = 'zh' } = {}) {
  const courseDir = path.join(coursesDir, slug)
  const indexFile = path.join(courseDir, 'index.md')
  if (!fs.existsSync(indexFile)) return null
  const { data: cd, error: courseError, raw } = readFront(indexFile)
  // 私密课程（lib/private.mjs）。写法有误时一律按私密处理，由 lod check 指出：宁可多加密，也不把本应私密的课程公开
  const rawPrivate = rawPrivateOf(cd)
  const isPrivate = courseError ? /private/i.test(raw) : rawPrivate != null && rawPrivate !== false
  const privacyIssues = []
  if (rawPrivate != null && typeof rawPrivate !== 'boolean') privacyIssues.push(msg(`${slug}/index.md: private 只能是 true 或 false`, `${slug}/index.md: private must be true or false`))
  const wholeCourse = (where) => privacyIssues.push(msg(`${where}: private 只能写在课程的 index.md 中，对整门课程生效。需要保密的内容请放进单独的私密课程`, `${where}: private belongs in the index.md of the course and applies to the whole course. Put content that must stay private in a private course of its own`))

  const chapters = []
  for (const chSlug of listDirs(courseDir)) {
    const chDir = path.join(courseDir, chSlug)
    const chIndex = path.join(chDir, 'index.md')
    const chRead = fs.existsSync(chIndex) ? readFront(chIndex) : { data: {}, error: null }
    const chData = chRead.data
    if (rawPrivateOf(chData) && !isPrivate) wholeCourse(`${slug}/${chSlug}/index.md`)
    const sections = []
    for (const f of fs.readdirSync(chDir)) {
      if (!f.endsWith('.md') || f === 'index.md') continue
      const secSlug = f.slice(0, -3)
      const { data, content, error } = readFront(path.join(chDir, f))
      if (rawPrivateOf(data) && !isPrivate) wholeCourse(`${slug}/${chSlug}/${f}`)
      sections.push({
        error,
        slug: secSlug,
        title: data.title || secSlug,
        order: data.order,
        status: sectionStatus(data, content),
        link: `/${slug}/${chSlug}/${secSlug}`,
        refs: Array.isArray(data.refs) ? data.refs : [],
        questions: Array.isArray(data.questions)
          ? data.questions.map((q) => ({ ...q, date: toDateString(q.date) }))
          : [],
        updated: toDateString(data.updated),
        // 只公开这一天之后的修订记录（以往版本含有不宜公开的内容时填写）
        historySince: toDateString(data.historySince),
      })
    }
    sections.sort(byOrder)
    chapters.push({
      slug: chSlug,
      title: chData.title || chSlug,
      order: chData.order,
      error: chRead.error,
      // 部（可选，自由文字）：连续几章 part 相同即为一部，目录中在其第一章之前显示部名；章号跨部连续
      part: chData.part == null || chData.part === '' ? null : String(chData.part),
      link: `/${slug}/${chSlug}/`,
      sections,
    })
  }
  chapters.sort(byOrder)

  // 编号按排序后的位置计算，与教材章节号对应
  chapters.forEach((ch, i) => {
    ch.number = String(i + 1)
    ch.sections.forEach((s, j) => {
      s.number = `${i + 1}.${j + 1}`
    })
  })

  const all = chapters.flatMap((c) => c.sections)
  const written = all.filter((s) => s.status === 'written')
  const lastUpdated = all
    .map((s) => s.updated)
    .filter(Boolean)
    .sort()
    .at(-1) || toDateString(cd.created)

  return {
    slug,
    error: courseError,
    private: isPrivate,
    privacyIssues,
    title: cd.title || slug,
    description: cd.description || '',
    color: cd.color || null,
    font: cd.font || null,
    rawLang: cd.lang ?? null,
    lang: isLangTag(cd.lang) ? cd.lang : lang,
    basis: cd.basis || null,
    sources: cd.sources && typeof cd.sources === 'object' ? cd.sources : {},
    created: toDateString(cd.created),
    // 本课程以往用过或并入的课程名（改名、合并课程时）：旧网址、学习记录、已读版本据此改到本课程
    rawFormerly: cd.formerly,
    formerly: (Array.isArray(cd.formerly) ? cd.formerly : cd.formerly == null ? [] : [cd.formerly]).map(String),
    // 学习目标：读者说明想学什么、为什么学（而非某个具体疑问）时，由 agent 记下，用于学习足迹
    rawGoals: Array.isArray(cd.goals) ? cd.goals : cd.goals == null ? [] : [null],
    goals: Array.isArray(cd.goals)
      ? cd.goals.filter((g) => g && g.text).map((g) => ({ date: toDateString(g.date), text: String(g.text), kind: g.kind === 'bulk' ? 'bulk' : 'goal' }))
      : [],
    lastUpdated,
    link: `/${slug}/`,
    chapters,
    stats: { total: all.length, written: written.length, questions: all.reduce((n, s) => n + s.questions.length, 0) },
  }
}

export function loadCourses(coursesDir, defaults) {
  if (!fs.existsSync(coursesDir)) return []
  return listDirs(coursesDir)
    .map((slug) => loadCourse(coursesDir, slug, defaults))
    .filter(Boolean)
    .sort((a, b) => (b.lastUpdated || '').localeCompare(a.lastUpdated || '') || collator.compare(a.title, b.title))
}

