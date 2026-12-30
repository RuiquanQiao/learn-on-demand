// 构建网页所需的全部数据：课程结构、每节渲染好的 HTML、搜索索引。
// 网页只消费这里的输出，本地双击打开的版本与线上版本使用同一份构建产物。
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { loadCourses } from './courses.mjs'
import { formatRef, fallbackColor } from './format.mjs'
import { renderCached, slugify } from './render.mjs'
import { htmlToText, splitByHeadings } from './search-index.mjs'
import { gitHistory, historyFrom, revisions } from './history.mjs'
import { sectionMarkdown, SITE_URL } from './export.mjs'
import { gitTimeline } from './timeline.mjs'
import { sectionKey } from './progress.mjs'
import { usedGlyphs, addGlyphs } from './math.mjs'
import { anchorIds, decode } from './links.mjs'
import { loadQuestionPages, questionRoute } from './questions.mjs'
import { formerlyProblems } from './formerly.mjs'
import { privateScope, privacyProblems, privateMarkers } from './private.mjs'
import { msg } from './lang.mjs'

/**
 * @param {string} coursesDir
 * @param {object} [opts]
 * @param {ReturnType<typeof gitHistory> | ((file: string) => {date: string, text: string}[])} [opts.history] 修订历史，默认从 Git 一次读出（见 gitHistory）
 * @param {string} [opts.lang] 学习数据目录登记的语言（lod.config.json 的 lang）：课程与问题页没写 lang 时使用
 * @param {ReturnType<import('./cache.mjs').openCache> | null} [opts.cache] 构建缓存；不传时全部重新计算
 * @returns {{ courses: object[], pages: Record<string, {html: string, outline: object[], rev: object|null}>, search: object[], glyphs: Record<string, string>, broken: string[] }}
 *   glyphs：公式共用的字形轮廓（见 lib/math.mjs）
 */
export function buildContent(coursesDir, { history, timeline = gitTimeline, cache = null, lang: dataLang = 'zh' } = {}) {
  const hist = typeof history === 'function' ? historyFrom(history) : history || gitHistory(coursesDir)
  const raw = loadCourses(coursesDir, { lang: dataLang })
  const qpages = loadQuestionPages(coursesDir).filter((p) => !p.error)
  const times = timeline(coursesDir)
  // 私密内容不写入构建缓存：CI 会把缓存目录存到 GitHub（见 lib/private.mjs）
  const scope = privateScope(raw, qpages)
  // 从私密课程移出、现在公开的节：它还在私密课程中时的版本不公开
  const fromPrivate = (p) => !!p && scope.slugs.some((slug) => `/${p}`.includes(`/courses/${slug}/`))
  const routes = new Set()
  for (const c of raw) {
    routes.add(c.slug)
    for (const ch of c.chapters) {
      routes.add(`${c.slug}/${ch.slug}`)
      for (const s of ch.sections) routes.add(`${c.slug}/${ch.slug}/${s.slug}`)
    }
  }
  for (const p of qpages) routes.add(questionRoute(p.id))

  const pages = {}
  const search = []
  const broken = []
  const refsOf = [] // [节路由, 站内链接]：全部节渲染后再核对链接中的小标题锚点
  const revJobs = [] // 缓存中没有修订记录的节：全部节处理完后一次读出旧版本再比较

  const courses = raw.map((c) => {
    const { lang } = c
    const own = c.private ? null : cache
    const basis = c.basis ? formatRef(c, { source: c.basis }) : null
    const otherSources = Object.keys(c.sources)
      .filter((k) => k !== c.basis)
      .map((k) => formatRef(c, { source: k }))
    search.push({ t: c.title, r: c.slug, c: ['course'], stub: false, s: [{ h: '', a: '', x: c.description }] })

    const chapters = c.chapters.map((ch) => ({
      slug: ch.slug,
      title: ch.title,
      number: ch.number,
      // 只在写了部名时才有此字段：没有分部的课程，构建结果与以往逐字节相同
      ...(ch.part ? { part: ch.part } : {}),
      sections: ch.sections.map((s) => {
        const route = `${c.slug}/${ch.slug}/${s.slug}`
        const file = path.join(coursesDir, c.slug, ch.slug, `${s.slug}.md`)
        const body = s.error ? '' : matter(fs.readFileSync(file, 'utf8'), {}).content
        const r = renderCached(own, body, { route, number: s.number, lang, routeExists: (t) => routes.has(t) })
        for (const b of r.broken) broken.push(`${route}.md → ${b}`)
        refsOf.push([route, r.refs])
        const md =
          s.status === 'written'
            ? sectionMarkdown(body, {
                route,
                number: s.number,
                title: s.title,
                lang,
                courseTitle: c.title,
                chapterNumber: ch.number,
                chapterTitle: ch.title,
                refs: s.refs.map((ref) => formatRef(c, ref)),
                private: c.private,
              })
            : null
        // 私密课程的附件在线上是密文，打印时不附网址
        const html = c.private ? r.html.replace(/ data-online="[^"]*"/g, '') : r.html
        pages[route] = { html, outline: r.outline, md, rev: null }
        if (s.status === 'written') {
          const job = { route, body, html: r.html, opts: { route, number: s.number, lang }, versions: hist.versions(file).filter((v) => (!s.historySince || v.date.slice(0, 10) > s.historySince) && (c.private || !fromPrivate(v.path))), cache: own }
          // 修订记录只取决于当前正文与各旧版本，二者都没变时直接取用上次的结果
          job.key = own?.key(['rev', SITE_URL, route, s.number, lang, body, job.versions])
          const hit = job.key && cache.get(job.key)
          if (hit) {
            addGlyphs(hit.glyphs)
            pages[route].rev = hit.rev
          } else revJobs.push(job)
        }

        // 位置说明写成与语言无关的数据，由网页按界面语言显示（app/Search.jsx）
        const crumb = ['section', c.title, ch.number, ch.title, s.number]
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
      ...(c.private ? { private: true } : {}),
      title: c.title,
      color: c.color || fallbackColor(c.slug),
      font: c.font || (formulas >= 5 ? 'song' : 'hei'),
      lang,
      description: c.description,
      basis,
      otherSources,
      created: c.created,
      ...(c.formerly.length ? { formerly: c.formerly } : {}),
      goals: c.goals,
      lastUpdated: c.lastUpdated,
      stats: c.stats,
      chapters,
    }
  })

  // 有问题页的提问以问题页的标题为准：补进各节的记录，节末的提问记录直接可用
  const pageTitles = new Map(qpages.filter((p) => p.q && p.title).map((p) => [p.q, p.title]))
  for (const c of courses) for (const ch of c.chapters) for (const s of ch.sections) for (const q of s.questions) if (pageTitles.has(q.q)) q.title = pageTitles.get(q.q)
  // 问题页：渲染方式与节相同（二级小标题为知识点），不编节号，没有修订记录
  const questions = qpages.map((p) => {
    const route = questionRoute(p.id)
    const r = renderCached(scope.pages.has(p.id) ? null : cache, p.body, { route, number: '', lang: p.lang || dataLang, routeExists: (t) => routes.has(t) })
    for (const b of r.broken) broken.push(`${route}.md → ${b}`)
    refsOf.push([route, r.refs])
    pages[route] = { html: r.html, outline: r.outline, md: null, rev: null }
    const parts = splitByHeadings(r.html).filter((x, i, all) => x.x || x.h || all.length === 1)
    search.push({ t: p.title, r: route, c: ['question'], stub: false, s: parts.length ? parts : [{ h: '', a: '', x: '' }] })
    return { id: p.id, route, ...(scope.pages.has(p.id) ? { private: true } : {}), lang: p.lang || dataLang, q: p.q, date: p.date, title: p.title, points: r.outline.filter((h) => h.level === 2).map(({ id, num, text }) => ({ id, num, text })) }
  })

  if (revJobs.length) {
    const texts = hist.read(revJobs.flatMap((j) => j.versions.map((v) => v.blob)))
    const marks = scope.any ? privateMarkers(scope) : []
    for (const job of revJobs) {
      // 公开的节以往提到过私密课程：旧版本只出现在本地网页中，同样不写入缓存
      if (marks.length && job.versions.some((v) => marks.some(([, test]) => test(texts.get(v.blob) || '')))) job.key = job.cache = null
      const glyphs = {}
      const rev = revisions({ ...job, texts }, glyphs)
      pages[job.route].rev = rev
      if (job.key) cache.set(job.key, { rev, glyphs })
    }
  }

  // 链接到某节中某个小标题时，小标题必须存在，否则点开后停在节首、读者找不到要看的地方
  const ids = new Map()
  for (const [route, refs] of refsOf)
    for (const l of refs) {
      const anchor = decode(l.href.split('#')[1] || '')
      if (!anchor || !pages[l.target]) continue
      if (!ids.has(l.target)) ids.set(l.target, anchorIds(pages[l.target].html))
      if (!ids.get(l.target).has(anchor)) broken.push(msg(`${route}.md → ${l.href}（${l.target} 中没有小标题 #${anchor}）`, `${route}.md → ${l.href} (${l.target} has no heading #${anchor})`))
    }

  // 课程改名与合并的设置错误（旧课程名仍在使用、被两门课程认领等）同样中止构建
  return { courses, questions, pages, search, glyphs: usedGlyphs(), broken, invalid: [...formerlyProblems(raw), ...privacyProblems(coursesDir, raw, qpages)], scope }
}

export { htmlToText }
