// 检查 courses/ 下的课程文件是否符合约定。agent 每次改完教科书后运行。
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { loadCourses } from './courses.mjs'
import { COURSE_FONTS, COURSE_LANGS, contrast } from './format.mjs'
import { renderCached } from './render.mjs'
import { anchorIds, decode } from './links.mjs'
import { loadQuestionPages, questionRoute, RESERVED_SLUGS } from './questions.mjs'

const POINT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * @param {string} coursesDir
 * @param {{ cache?: ReturnType<import('./cache.mjs').openCache> | null }} [opts] 构建缓存：与 lod build 共用渲染结果，没改的节不再渲染
 */
export function checkCourses(coursesDir, { cache = null } = {}) {
  const problems = []
  const courses = loadCourses(coursesDir)
  // 站内链接与提问记录中的知识点要等全部节读完才能核对
  const routes = new Set()
  const anchors = new Map() // 节路由 → 网页中的 id
  const links = [] // { where, href, target, anchor }
  const qpages = loadQuestionPages(coursesDir)
  for (const p of qpages) routes.add(questionRoute(p.id))
  const asked = new Set() // 各节提问记录中的原问题（kind: question），问题页的 q 须与其中之一相同
  for (const c of courses) {
    routes.add(c.slug)
    for (const ch of c.chapters) {
      routes.add(`${c.slug}/${ch.slug}`)
      for (const s of ch.sections) routes.add(`${c.slug}/${ch.slug}/${s.slug}`)
    }
  }
  for (const c of courses) {
    if (RESERVED_SLUGS.includes(c.slug)) problems.push(`${c.slug}: 课程不能以「${c.slug}」为名，它是网页自身页面的路由，请改用其他名称`)
    if (c.error) problems.push(`${c.slug}/index.md: frontmatter 解析失败（${c.error}）。含英文冒号加空格的值需加双引号`)
    else if (!c.title || c.title === c.slug) problems.push(`${c.slug}: 课程首页缺少 title`)
    if (c.color != null) {
      if (!/^#[0-9a-fA-F]{6}$/.test(c.color)) problems.push(`${c.slug}/index.md: color 应为 #rrggbb 形式，例如 "#2f6b55"`)
      else if (contrast(c.color) < 4.5) problems.push(`${c.slug}/index.md: color ${c.color} 与白色文字对比度 ${contrast(c.color).toFixed(1)}，低于 4.5，请选更深的颜色`)
    }
    if (c.font != null && !COURSE_FONTS[c.font]) problems.push(`${c.slug}/index.md: font 只能是 ${Object.keys(COURSE_FONTS).join('、')}`)
    if (c.lang != null && !COURSE_LANGS[c.lang]) problems.push(`${c.slug}/index.md: lang 只能是 ${Object.keys(COURSE_LANGS).join('、')}`)
    for (const g of c.rawGoals || []) {
      if (!g || !g.text || !g.date) problems.push(`${c.slug}/index.md: goals 条目需要 date 与 text`)
      else if (g.kind != null && !['goal', 'bulk'].includes(g.kind)) problems.push(`${c.slug}/index.md: goals.kind 只能是 goal（学习目标）或 bulk（批量编写）`)
    }
    const pointIds = new Map() // 知识点 ID 在同一门课程内不得重复
    for (const ch of c.chapters) {
      if (ch.error) problems.push(`${c.slug}/${ch.slug}/index.md: frontmatter 解析失败（${ch.error}）。含英文冒号加空格的值需加双引号`)
      const chIndex = path.join(coursesDir, c.slug, ch.slug, 'index.md')
      if (!fs.existsSync(chIndex)) problems.push(`${c.slug}/${ch.slug}: 缺少章的 index.md`)
      if (typeof ch.order !== 'number') problems.push(`${c.slug}/${ch.slug}: 章缺少数字 order`)
      const orders = new Map()
      for (const s of ch.sections) {
        const where = `${c.slug}/${ch.slug}/${s.slug}.md`
        if (s.error) {
          problems.push(`${where}: frontmatter 解析失败（${s.error}）。含英文冒号加空格的值需加双引号`)
          continue
        }
        const raw = fs.readFileSync(path.join(coursesDir, c.slug, ch.slug, `${s.slug}.md`), 'utf8')
        const { data, content } = matter(raw, {}) // 传入 options 以绕过 gray-matter 的缓存：其缓存在解析前写入，出错的文件第二次读取会不再报错
        if (!data.title) problems.push(`${where}: 缺少 title`)
        if (typeof data.order !== 'number') problems.push(`${where}: 缺少数字 order`)
        else if (orders.has(data.order)) problems.push(`${where}: order ${data.order} 与 ${orders.get(data.order)} 重复`)
        else orders.set(data.order, s.slug)
        if (data.status && !['stub', 'written'].includes(data.status)) problems.push(`${where}: status 只能是 stub 或 written`)
        if (data.status === 'stub' && content.trim()) problems.push(`${where}: 标为 stub 但已有正文，应改为 written`)
        if (data.status === 'written' && !content.trim()) problems.push(`${where}: 标为 written 但没有正文`)
        let outline = []
        if (content.trim()) {
          try {
            // 编号与构建时相同，渲染结果可与 lod build 共用
            const r = renderCached(cache, content, { route: `${c.slug}/${ch.slug}/${s.slug}`, number: s.number })
            outline = r.outline
            anchors.set(`${c.slug}/${ch.slug}/${s.slug}`, anchorIds(r.html))
            for (const l of r.refs) links.push({ where, href: l.href, target: l.target, anchor: decode(l.href.split('#')[1] || '') })
            for (const f of r.files) {
              if (!fs.existsSync(path.join(coursesDir, 'public', f))) problems.push(`${where}: 引用的文件 /${f} 不存在，应放在 courses/public/${f}`)
            }
          } catch (e) {
            const dup = /`([^`]+)` is not unique/.exec(e.message)
            problems.push(dup ? `${where}: 小标题 ID「${dup[1]}」在本节内重复` : `${where}: 正文渲染失败（${e.message}）`)
          }
          for (const h of outline.filter((h) => h.level === 2)) {
            if (!h.explicit) problems.push(`${where}: 二级小标题「${h.text}」缺少知识点 ID，请在行末写上 {#英文-id}，例如 {#vpn-goals}`)
            else if (!POINT_ID.test(h.id)) problems.push(`${where}: 知识点 ID「${h.id}」只能由小写英文字母、数字和连字符组成`)
            else if (pointIds.has(h.id)) problems.push(`${where}: 知识点 ID「${h.id}」与 ${pointIds.get(h.id)} 重复`)
            else pointIds.set(h.id, where)
          }
        }
        for (const r of s.refs) {
          if (!r || !r.source) problems.push(`${where}: refs 条目缺少 source`)
          else if (!c.sources[r.source]) problems.push(`${where}: 引用了未在课程 sources 中定义的「${r.source}」`)
        }
        for (const q of s.questions) {
          if (q.q && (q.kind == null || q.kind === 'question')) asked.add(String(q.q))
          if (!q.q) problems.push(`${where}: questions 条目缺少 q`)
          if (!q.date) problems.push(`${where}: questions 条目缺少 date`)
          if (q.action && !['新增', '修订', '补写'].includes(q.action)) problems.push(`${where}: questions.action 只能是 新增、修订、补写`)
          if (q.kind != null && !['goal', 'question', 'bulk'].includes(q.kind))
            problems.push(`${where}: questions.kind 只能是 question（由具体提问引出）、goal（按学习目标编写）或 bulk（批量编写）`)
          if (q.role != null && !['answer', 'prerequisite'].includes(q.role))
            problems.push(`${where}: questions.role 只能是 answer（直接解答提问）或 prerequisite（提问所需的前置知识）`)
          if (q.step != null && !(Number.isInteger(q.step) && q.step > 0)) problems.push(`${where}: questions.step 应为正整数（这一节在该提问学习路径中的顺序，1 为最先读）`)
          if (q.at != null) {
            const ids = outline.filter((h) => h.level === 2).map((h) => h.id)
            if (typeof q.at !== 'string' || !ids.includes(q.at))
              problems.push(`${where}: questions.at「${q.at}」不是本节的知识点 ID${ids.length ? `，可选：${ids.join('、')}` : '（本节尚无知识点）'}`)
          }
        }
      }
    }
  }
  // 问题页（questions/<ID>.md）：直接回答一个涉及多节的提问
  const qIds = new Map() // 问题页的知识点 ID 同属 questions，互不重复
  for (const p of qpages) {
    const where = `questions/${p.id}.md`
    if (p.error) {
      problems.push(`${where}: frontmatter 解析失败（${p.error}）。含英文冒号加空格的值需加双引号`)
      continue
    }
    if (!POINT_ID.test(p.id)) problems.push(`${where}: 文件名只能由小写英文字母、数字和连字符组成，例如 gpu-training-speed.md`)
    if (!p.q) problems.push(`${where}: 缺少 q（读者的原问题）`)
    else if (!asked.has(p.q)) problems.push(`${where}: q 与任何节的提问记录都不相同。组成解答的各节要记上同一条提问（q 逐字相同），网页才能列出学习路径`)
    if (!p.date) problems.push(`${where}: 缺少 date`)
    if (!p.title) problems.push(`${where}: 缺少 title（正式的页标题）`)
    if (!p.body.trim()) {
      problems.push(`${where}: 没有正文`)
      continue
    }
    try {
      const r = renderCached(cache, p.body, { route: questionRoute(p.id), number: '' })
      anchors.set(questionRoute(p.id), anchorIds(r.html))
      for (const l of r.refs) links.push({ where, href: l.href, target: l.target, anchor: decode(l.href.split('#')[1] || '') })
      const h2 = r.outline.filter((h) => h.level === 2)
      if (!h2.length) problems.push(`${where}: 至少要有一个二级小标题（知识点），读者据此标注是否已学会这份综合解答`)
      for (const h of h2) {
        if (!h.explicit) problems.push(`${where}: 二级小标题「${h.text}」缺少知识点 ID，请在行末写上 {#英文-id}`)
        else if (!POINT_ID.test(h.id)) problems.push(`${where}: 知识点 ID「${h.id}」只能由小写英文字母、数字和连字符组成`)
        else if (qIds.has(h.id)) problems.push(`${where}: 知识点 ID「${h.id}」与 ${qIds.get(h.id)} 重复（各问题页的知识点 ID 互不重复）`)
        else qIds.set(h.id, where)
      }
    } catch (e) {
      problems.push(`${where}: 正文渲染失败（${e.message}）`)
    }
  }
  for (const l of links) {
    if (!routes.has(l.target)) problems.push(`${l.where}: 站内链接 ${l.href} 指向的页面不存在`)
    else if (l.anchor && anchors.has(l.target) && !anchors.get(l.target).has(l.anchor))
      problems.push(`${l.where}: 站内链接 ${l.href} 指向的小标题 #${l.anchor} 在 ${l.target} 中不存在，点开后不会定位到该处`)
  }
  return { courses, problems }
}
