// 网页内容按需加载：index.html 只内联课程结构（目录、学习记录与学习足迹所需），
// 每门课程各节的正文、本节目录、导出用的 Markdown、修订记录写成 content/course-<课程>-<摘要>.js（键为 course:<课程>）。
// 搜索索引分两层：标题索引（页标题、位置、小标题与锚点）写成 content/search-<摘要>.js（键为 search），打开搜索后最先到达；
// 各段正文按课程写成 content/search-<课程>-<摘要>.js（键为 search:<课程>），与标题索引同时开始加载，陆续并入。
// 书更新后只有改动过的课程的正文文件换名，读者不必重新下载全部正文。
// 这些文件是普通脚本（调用 window.__lodData），双击打开的本地网页同样能加载；文件名含内容摘要，线上网页更新后浏览器不会用到缓存的旧文件。
import { createHash } from 'node:crypto'
import { QUESTIONS } from './progress.mjs'

const digest = (s) => createHash('sha1').update(s).digest('hex').slice(0, 10)

/** 内联进网页 <script> 的 JSON：其中的 </script>、<script、<!-- 会改变脚本的解析方式，把 < 写成 \u003c（解析后相同） */
export const inlineJson = (data) => JSON.stringify(data).replace(/<(?=\/?script|!--)/gi, '\\u003c')

/** 按需加载文件的内容：调用 window.__lodData(键, 数据) */
const script = (key, data) => `window.__lodData(${JSON.stringify(key)},${JSON.stringify(data)});\n`

/** 搜索索引条目所属的课程（路由的第一段） */
export const courseOfRoute = (r) => r.split('/')[0]

/**
 * 把完整搜索索引拆成标题索引与按课程的正文。
 * 正文为 { 课程: [[第 1 段正文, …], …] }，顺序与标题索引中该课程的条目、各条目的段一一对应。
 */
export function splitSearch(search) {
  const titles = search.map((p) => ({ ...p, s: p.s.map(({ x, ...rest }) => rest) }))
  const text = {}
  for (const p of search) (text[courseOfRoute(p.r)] ??= []).push(p.s.map((s) => s.x))
  return { titles, text }
}

/**
 * 把已加载的正文并回标题索引，得到与完整索引相同的结构；正文尚未加载的课程各段 x 为空串。
 * @param {object[]} titles 标题索引
 * @param {(course: string) => string[][] | undefined} textOf 某门课程已加载的正文
 */
export function mergeSearch(titles, textOf) {
  const seen = {}
  return titles.map((p) => {
    const c = courseOfRoute(p.r)
    const i = (seen[c] = (seen[c] ?? -1) + 1)
    const xs = textOf(c)?.[i]
    return { ...p, s: p.s.map((s, j) => ({ h: s.h, a: s.a, x: xs?.[j] ?? '' })) }
  })
}

/**
 * @param {{ courses: object[], pages: Record<string, object>, search: object[], glyphs: object, site?: string, lang?: string }} content buildContent 的结果
 * @returns {{ main: object, files: { name: string, source: string, key: string, data: object }[] }}
 *   main 内联进 index.html；main.files 为 { courses: { slug: 路径 }, search: 标题索引路径, searchText: { slug: 路径 } }；files 为要写出的文件
 */
export function splitContent({ courses, questions = [], pages, search, glyphs, site, lang = '' }) {
  const files = []
  const add = (key, base, data) => {
    const source = script(key, data)
    const name = `content/${base}-${digest(source)}.js`
    files.push({ name, source, key, data })
    return name
  }
  const names = { courses: {}, search: null, searchText: {} }
  for (const c of courses) {
    const own = {}
    for (const r of Object.keys(pages)) if (r.startsWith(c.slug + '/')) own[r] = pages[r]
    names.courses[c.slug] = add(`course:${c.slug}`, `course-${c.slug}`, own)
  }
  // 问题页的正文与课程一样按需加载，键为 course:questions
  if (questions.length) {
    const own = {}
    for (const q of questions) own[q.route] = pages[q.route]
    names.courses[QUESTIONS] = add(`course:${QUESTIONS}`, QUESTIONS, own)
  }
  const { titles, text } = splitSearch(search)
  names.search = add('search', 'search', titles)
  for (const c of Object.keys(text)) names.searchText[c] = add(`search:${c}`, `search-${c}`, text[c])
  return { main: { courses, questions, glyphs, site, lang, files: names }, files }
}
