// 检查 courses/ 下的课程文件是否符合约定。agent 每次改完教科书后运行。
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { loadCourses } from './courses.mjs'
import { COURSE_FONTS, COURSE_LANGS, contrast } from './format.mjs'
import { renderCached } from './render.mjs'
import { anchorIds, decode } from './links.mjs'
import { loadQuestionPages, questionRoute, RESERVED_SLUGS } from './questions.mjs'
import { formerlyProblems } from './formerly.mjs'

const POINT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** 比较提问原话时去掉标点、符号与空白 */
const bare = (s) => String(s).replace(/[\p{P}\p{S}\s]/gu, '')

/**
 * 一件事只记一个 q：由主会话整理一次，引出的各节逐字相同，不按节截取。
 * 网页按 q 逐字归组，截取的片段、只差标点的写法都会变成另一个提问。
 * records：[{ where, date, q }]（各节与问题页的全部记录）。同一天的两种写法去掉标点后相同，或一种包含另一种，即为截取或改写。
 */
export function questionTextProblems(records) {
  const problems = []
  const byDate = new Map() // date → Map(q → [各处记录])
  const seen = new Set()
  for (const r of records) {
    if (!r.q || !r.date) continue
    const q = String(r.q)
    if (/……|…|\.\.\./.test(q) && !seen.has(`${r.where}\n${q}`)) {
      seen.add(`${r.where}\n${q}`)
      problems.push(`${r.where}: q 用省略号截取了读者的问题。一件事只记一个 q：整理一次（可去掉口头语），各节逐字相同`)
    }
    const d = String(r.date)
    if (!byDate.has(d)) byDate.set(d, new Map())
    const m = byDate.get(d)
    if (!m.has(q)) m.set(q, [])
    if (!m.get(q).includes(r.where)) m.get(q).push(r.where)
  }
  const clip = (s, n = 24) => (s.length > n ? `${s.slice(0, n)}…（共 ${s.length} 字）` : s)
  const places = (w) => (w.length > 1 ? `${w[0]} 等 ${w.length} 处` : w[0])
  for (const m of byDate.values()) {
    const list = [...m].map(([q, where]) => ({ q, where, b: bare(q) })).filter((x) => x.b)
    for (const b of list) {
      // 只差标点：只在两种写法中的后一种处报告；截取：报告包含它的最长一条
      const same = list.find((a) => a !== b && a.b === b.b)
      if (same && list.indexOf(same) < list.indexOf(b)) {
        problems.push(`${places(b.where)}: q「${clip(b.q)}」与 ${places(same.where)} 的同日记录只差标点或空格，会被当成两个提问。同一件事的 q 须逐字相同`)
        continue
      }
      const longer = list.filter((a) => a.b !== b.b && a.b.includes(b.b)).sort((x, y) => y.b.length - x.b.length)[0]
      if (longer)
        problems.push(`${places(b.where)}: q「${clip(b.q, 40)}」是 ${places(longer.where)} 的同日记录（${longer.q.length} 字）的一部分。一件事只记一个 q：整理一次，各节逐字相同，不按节截取`)
    }
  }
  return problems
}

/**
 * 批量编写（kind: bulk）的 q 写读者这次批量的要求，不得照抄某个提问的原话：
 * 网页按 q 归组，照抄会让提问追踪把维护性修订当成读者又问了一次。
 * records：[{ where, q, kind }]（各节的全部记录）。
 */
export function bulkCopyProblems(records) {
  const asked = new Set(records.filter((r) => r.q && (r.kind == null || r.kind === 'question')).map((r) => String(r.q)))
  const problems = []
  for (const r of records) {
    if (r.kind === 'bulk' && r.q && asked.has(String(r.q)))
      problems.push(`${r.where}: kind: bulk 的记录照抄了提问原话「${String(r.q).slice(0, 24)}」。批量编写的 q 写读者这次批量的要求，否则网页会当成读者又问了一次`)
  }
  return problems
}

const TITLE_MAX = 40
/**
 * 每个提问要有精炼的标题（title），网页先显示标题，再显示读者的原话；有问题页的提问以问题页的标题为准，记录中可不写。
 * 追问与勘误写 follows（所针对的提问的 q，逐字相同），勘误另写 correction: true。每个提问只报告一次。
 * records：[{ where, q, kind, title, follows, correction }]；pageTitles：q → 问题页标题。
 */
export function questionTitleProblems(records, pageTitles = new Map()) {
  const problems = []
  const m = new Map()
  for (const r of records) {
    if (!r.q || (r.kind != null && r.kind !== 'question')) {
      if (r.follows != null || r.correction != null) problems.push(`${r.where}: follows 与 correction 只用于由具体提问引出（kind: question）的记录`)
      continue
    }
    const q = String(r.q)
    if (!m.has(q)) m.set(q, { where: r.where, titles: new Set(), follows: new Set() })
    const x = m.get(q)
    if (r.title) x.titles.add(String(r.title))
    if (r.follows != null) x.follows.add(String(r.follows))
    if (r.correction != null && r.correction !== true) problems.push(`${r.where}: questions.correction 只能是 true（读者指出原有内容有误，已据此更正）`)
    else if (r.correction && r.follows == null) problems.push(`${r.where}: 写了 correction 的记录须同时写 follows，指明更正的是哪个提问引出的内容；不针对任何提问时不写 correction`)
  }
  const clip = (s) => (s.length > 24 ? `${s.slice(0, 24)}…` : s)
  for (const [q, x] of m) {
    const page = pageTitles.get(q)
    if (page) x.titles.add(page)
    if (!x.titles.size) problems.push(`${x.where}: 提问「${clip(q)}」缺少 title（精炼的标题，不超过 ${TITLE_MAX} 字，写明问的是什么），引出的各节写同一个`)
    else if (x.titles.size > 1) problems.push(`${x.where}: 提问「${clip(q)}」有不同的 title（${[...x.titles].map((t) => `「${t}」`).join('、')}），须统一${page ? '为问题页的标题' : ''}`)
    for (const t of x.titles) if (t !== page && [...t].length > TITLE_MAX) problems.push(`${x.where}: 提问的 title「${clip(t)}」有 ${[...t].length} 字，超过 ${TITLE_MAX} 字`)
    if (x.follows.size > 1) problems.push(`${x.where}: 提问「${clip(q)}」的 follows 不一致，须统一`)
    for (const f of x.follows) if (!m.has(f)) problems.push(`${x.where}: follows「${clip(f)}」与任何提问的 q 都不相同，须与所针对的提问逐字相同`)
    // 互相追问成环（含指向自己）
    const seen = new Set()
    for (let cur = q; cur; cur = [...(m.get(cur)?.follows || [])][0]) {
      if (seen.has(cur)) {
        if (cur === q) problems.push(`${x.where}: 提问「${clip(q)}」的 follows 又指回它自己`)
        break
      }
      seen.add(cur)
    }
  }
  return problems
}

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
  const qRecords = [] // 各节与问题页的全部提问记录，检查是否截取了原话
  for (const c of courses) {
    routes.add(c.slug)
    for (const ch of c.chapters) {
      routes.add(`${c.slug}/${ch.slug}`)
      for (const s of ch.sections) routes.add(`${c.slug}/${ch.slug}/${s.slug}`)
    }
  }
  // 课程改名与合并（formerly）：旧课程名不得仍在使用、不得被两门课程认领。指向旧课程名的站内链接照常报为失效，须改写
  problems.push(...formerlyProblems(courses))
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
    // 部（章的 part）：同一部的各章须相邻，否则目录中同一个部名会出现两次
    const partsSeen = new Set()
    c.chapters.forEach((ch, i) => {
      if (!ch.part || ch.part === c.chapters[i - 1]?.part) return
      if (partsSeen.has(ch.part)) problems.push(`${c.slug}/${ch.slug}/index.md: part「${ch.part}」的各章不相邻（中间隔着别的部），请调整章的 order 或部名`)
      partsSeen.add(ch.part)
    })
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
          qRecords.push({ where, date: q.date, q: q.q, kind: q.kind, title: q.title, follows: q.follows, correction: q.correction })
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
    qRecords.push({ where, date: p.date, q: p.q })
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
  problems.push(...questionTextProblems(qRecords))
  problems.push(...bulkCopyProblems(qRecords))
  problems.push(...questionTitleProblems(qRecords, new Map(qpages.filter((p) => p.q && p.title).map((p) => [p.q, p.title]))))
  for (const l of links) {
    if (!routes.has(l.target)) problems.push(`${l.where}: 站内链接 ${l.href} 指向的页面不存在`)
    else if (l.anchor && anchors.has(l.target) && !anchors.get(l.target).has(l.anchor))
      problems.push(`${l.where}: 站内链接 ${l.href} 指向的小标题 #${l.anchor} 在 ${l.target} 中不存在，点开后不会定位到该处`)
  }
  return { courses, problems }
}
