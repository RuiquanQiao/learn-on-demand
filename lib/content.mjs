// 构建网页所需的全部数据：课程结构、每节渲染好的 HTML、搜索索引。
// 网页只消费这里的输出，本地双击打开的版本与线上版本使用同一份构建产物。
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { loadCourses } from './courses.mjs'
import { formatRef, fallbackColor } from './format.mjs'
import { renderSection, slugify } from './render.mjs'
import { htmlToText, splitByHeadings } from './search-index.mjs'
import { versionOf, contentBlocks, diffBlocks, gitVersions } from './history.mjs'
import { sectionMarkdown } from './export.mjs'
import { gitTimeline } from './timeline.mjs'
import { sectionKey } from './progress.mjs'
import { usedGlyphs } from './math.mjs'

const MAX_VERSIONS = 10

/**
 * 一节的修订记录：当前版本号，以及以往各版本（最新的在前，最多 MAX_VERSIONS 个）与当前版本的逐块差异。
 * 只看正文，frontmatter（提问记录等）的变化不算修订。
 */
function revisions(file, body, html, opts, history) {
  const h = versionOf(body)
  const current = contentBlocks(html)
  const seen = new Set([h])
  const versions = []
  const same = []
  for (const v of history(file)) {
    const old = matter(v.text, {}).content
    const vh = versionOf(old)
    if (seen.has(vh)) continue
    seen.add(vh)
    const d = diffBlocks(contentBlocks(renderSection(old, opts).html), current)
    // 只改了写法、显示效果相同的版本（例如只补了小标题 ID）视同当前版本
    if (!d.added.length && !d.modified.length && !d.deleted.length) same.push(vh)
    else versions.push({ h: vh, date: v.date, ...d })
    if (versions.length >= MAX_VERSIONS) break
  }
  return { h, same, versions }
}

/**
 * @param {string} coursesDir
 * @param {{ history?: (file: string) => {date: string, text: string}[] }} [opts] history 默认从 Git 读取
 * @returns {{ courses: object[], pages: Record<string, {html: string, outline: object[], rev: object|null}>, search: object[], glyphs: Record<string, string>, broken: string[] }}
 *   glyphs：公式共用的字形轮廓（见 lib/math.mjs）
 */
export function buildContent(coursesDir, { history = gitVersions, timeline = gitTimeline } = {}) {
  const raw = loadCourses(coursesDir)
  const times = timeline(coursesDir)
  const routes = new Set()
  for (const c of raw) {
    routes.add(c.slug)
    for (const ch of c.chapters) {
      routes.add(`${c.slug}/${ch.slug}`)
      for (const s of ch.sections) routes.add(`${c.slug}/${ch.slug}/${s.slug}`)
    }
  }

  const pages = {}
  const search = []
  const broken = []

  const courses = raw.map((c) => {
    const basis = c.basis ? formatRef(c, { source: c.basis }) : null
    const otherSources = Object.keys(c.sources)
      .filter((k) => k !== c.basis)
      .map((k) => formatRef(c, { source: k }))
    search.push({ t: c.title, r: c.slug, c: '课程', stub: false, s: [{ h: '', a: '', x: c.description }] })

    const chapters = c.chapters.map((ch) => ({
      slug: ch.slug,
      title: ch.title,
      number: ch.number,
      sections: ch.sections.map((s) => {
        const route = `${c.slug}/${ch.slug}/${s.slug}`
        const file = path.join(coursesDir, c.slug, ch.slug, `${s.slug}.md`)
        const body = s.error ? '' : matter(fs.readFileSync(file, 'utf8'), {}).content
        const r = renderSection(body, { route, number: s.number, routeExists: (t) => routes.has(t) })
        for (const b of r.broken) broken.push(`${route}.md → ${b}`)
        const md =
          s.status === 'written'
            ? sectionMarkdown(body, {
                route,
                number: s.number,
                title: s.title,
                courseTitle: c.title,
                chapterNumber: ch.number,
                chapterTitle: ch.title,
                refs: s.refs.map((ref) => formatRef(c, ref)),
              })
            : null
        pages[route] = { html: r.html, outline: r.outline, md, rev: s.status === 'written' ? revisions(file, body, r.html, { route, number: s.number }, history) : null }

        const crumb = `${c.title} › 第 ${ch.number} 章 ${ch.title} › ${s.number}`
        const parts = splitByHeadings(r.html).filter((p, i, all) => p.x || p.h || all.length === 1)
        search.push({ t: s.title, r: route, c: crumb, stub: s.status === 'stub', s: parts.length ? parts : [{ h: '', a: '', x: '' }] })

        // 学习足迹：新增与编写的时间（尚未提交的节为 null，网页按当天处理）
        const t = times.get(`${c.slug}/${ch.slug}/${s.slug}.md`)
        return {
          slug: s.slug,
          key: sectionKey(c.slug, ch.slug, s.slug),
          title: s.title,
          number: s.number,
          status: s.status,
          updated: s.updated,
          added: t?.added || null,
          written: s.status === 'written' ? t?.written || t?.added || null : null,
          refs: s.refs.map((ref) => formatRef(c, ref)),
          questions: s.questions.map((q) => ({ ...q, kind: q.kind === 'goal' || q.kind === 'bulk' ? q.kind : 'question', role: q.role === 'prerequisite' ? 'prerequisite' : 'answer' })),
          // 知识点：已编写的节中的二级小标题
          // legacy：改用固定 ID 之前的锚点（由标题文字生成），用于迁移浏览器中的旧学习记录
          points:
            s.status === 'written'
              ? r.outline.filter((h) => h.level === 2).map(({ id, num, text }) => ({ id, num, text, legacy: slugify(text) }))
              : [],
        }
      }),
    }))

    // 未指定字体时按公式多少决定：公式多用宋体，否则用黑体
    const formulas = chapters.reduce(
      (n, ch) => n + ch.sections.reduce((m, s) => m + (pages[`${c.slug}/${ch.slug}/${s.slug}`].html.match(/<mjx-container/g) || []).length, 0),
      0,
    )
    return {
      slug: c.slug,
      title: c.title,
      color: c.color || fallbackColor(c.slug),
      font: c.font || (formulas >= 5 ? 'song' : 'hei'),
      lang: c.lang === 'en' ? 'en' : 'zh',
      description: c.description,
      basis,
      otherSources,
      created: c.created,
      goals: c.goals,
      lastUpdated: c.lastUpdated,
      stats: c.stats,
      chapters,
    }
  })

  return { courses, pages, search, glyphs: usedGlyphs(), broken }
}

export { htmlToText }
