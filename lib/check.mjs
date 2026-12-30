// 检查 courses/ 下的课程文件是否符合约定。agent 每次改完教科书后运行。
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { loadCourses } from './courses.mjs'
import { COURSE_FONTS, contrast } from './format.mjs'
import { renderCached } from './render.mjs'
import { anchorIds, decode } from './links.mjs'
import { loadQuestionPages, questionRoute, RESERVED_SLUGS } from './questions.mjs'
import { formerlyProblems } from './formerly.mjs'
import { privateScope, privacyProblems } from './private.mjs'
import { msg, isLangTag } from './lang.mjs'
import { QUESTION_ACTIONS } from './footprint.mjs'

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
      problems.push(msg(`${r.where}: q 用省略号截取了读者的问题。一件事只记一个 q：整理一次（可去掉口头语），各节逐字相同`, `${r.where}: q shortens the reader's question with an ellipsis. Record one q per matter: tidy it once, then use it word for word in every section`))
    }
    const d = String(r.date)
    if (!byDate.has(d)) byDate.set(d, new Map())
    const m = byDate.get(d)
    if (!m.has(q)) m.set(q, [])
    if (!m.get(q).includes(r.where)) m.get(q).push(r.where)
  }
  const clip = (s, n = 24) => (s.length > n ? msg(`${s.slice(0, n)}…（共 ${s.length} 字）`, `${s.slice(0, n)}… (${s.length} characters)`) : s)
  const places = (w) => (w.length > 1 ? msg(`${w[0]} 等 ${w.length} 处`, `${w[0]} and ${w.length - 1} more`) : w[0])
  for (const m of byDate.values()) {
    const list = [...m].map(([q, where]) => ({ q, where, b: bare(q) })).filter((x) => x.b)
    for (const b of list) {
      // 只差标点：只在两种写法中的后一种处报告；截取：报告包含它的最长一条
      const same = list.find((a) => a !== b && a.b === b.b)
      if (same && list.indexOf(same) < list.indexOf(b)) {
        problems.push(msg(`${places(b.where)}: q「${clip(b.q)}」与 ${places(same.where)} 的同日记录只差标点或空格，会被当成两个提问。同一件事的 q 须逐字相同`, `${places(b.where)}: q "${clip(b.q)}" differs from the same-day record in ${places(same.where)} only in punctuation or spaces and will count as a second question. Use the same q word for word`))
        continue
      }
      const longer = list.filter((a) => a.b !== b.b && a.b.includes(b.b)).sort((x, y) => y.b.length - x.b.length)[0]
      if (longer)
        problems.push(msg(`${places(b.where)}: q「${clip(b.q, 40)}」是 ${places(longer.where)} 的同日记录（${longer.q.length} 字）的一部分。一件事只记一个 q：整理一次，各节逐字相同，不按节截取`, `${places(b.where)}: q "${clip(b.q, 40)}" is part of the same-day record in ${places(longer.where)} (${longer.q.length} characters). Record one q per matter, word for word in every section, and do not cut it per section`))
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
      problems.push(msg(`${r.where}: kind: bulk 的记录照抄了提问原话「${String(r.q).slice(0, 24)}」。批量编写的 q 写读者这次批量的要求，否则网页会当成读者又问了一次`, `${r.where}: a kind: bulk record repeats the question "${String(r.q).slice(0, 24)}". For batch writing, q is the reader's batch request; otherwise the site shows it as asked again`))
  }
  return problems
}

const TITLE_MAX = 40
// 标题长度按显示宽度折算：汉字、假名、谚文计 1，字母、数字、标点等计 0.45，故英文标题约可写 90 个字符
const NARROW = 0.45
const titleLength = (t) => [...t].reduce((n, c) => n + (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]/u.test(c) ? 1 : NARROW), 0)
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
      if (r.follows != null || r.correction != null) problems.push(msg(`${r.where}: follows 与 correction 只用于由具体提问引出（kind: question）的记录`, `${r.where}: follows and correction are only for records with kind: question`))
      continue
    }
    const q = String(r.q)
    if (!m.has(q)) m.set(q, { where: r.where, titles: new Set(), follows: new Set() })
    const x = m.get(q)
    if (r.title) x.titles.add(String(r.title))
    if (r.follows != null) x.follows.add(String(r.follows))
    if (r.correction != null && r.correction !== true) problems.push(msg(`${r.where}: questions.correction 只能是 true（读者指出原有内容有误，已据此更正）`, `${r.where}: questions.correction can only be true (the reader pointed out an error and it has been corrected)`))
    else if (r.correction && r.follows == null) problems.push(msg(`${r.where}: 写了 correction 的记录须同时写 follows，指明更正的是哪个提问引出的内容；不针对任何提问时不写 correction`, `${r.where}: a record with correction also needs follows, naming the question whose content was corrected; omit correction when there is none`))
  }
  const clip = (s) => (s.length > 24 ? `${s.slice(0, 24)}…` : s)
  for (const [q, x] of m) {
    const page = pageTitles.get(q)
    if (page) x.titles.add(page)
    if (!x.titles.size) problems.push(msg(`${x.where}: 提问「${clip(q)}」缺少 title（精炼的标题，不超过 ${TITLE_MAX} 字，写明问的是什么），引出的各节写同一个`, `${x.where}: question "${clip(q)}" has no title (a concise title that states what was asked). Use the same title in every section it led to`))
    else if (x.titles.size > 1) problems.push(msg(`${x.where}: 提问「${clip(q)}」有不同的 title（${[...x.titles].map((t) => `「${t}」`).join('、')}），须统一${page ? '为问题页的标题' : ''}`, `${x.where}: question "${clip(q)}" has different titles (${[...x.titles].map((t) => `"${t}"`).join(', ')}). Use ${page ? 'the title of its question page' : 'one title'}`))
    for (const t of x.titles) if (t !== page && titleLength(t) > TITLE_MAX) problems.push(msg(`${x.where}: 提问的 title「${clip(t)}」有 ${[...t].length} 字，超过 ${TITLE_MAX} 字`, `${x.where}: question title "${clip(t)}" is too long (${[...t].length} characters; the limit is about ${Math.floor(TITLE_MAX / NARROW)})`))
    if (x.follows.size > 1) problems.push(msg(`${x.where}: 提问「${clip(q)}」的 follows 不一致，须统一`, `${x.where}: question "${clip(q)}" has inconsistent follows values`))
    for (const f of x.follows) if (!m.has(f)) problems.push(msg(`${x.where}: follows「${clip(f)}」与任何提问的 q 都不相同，须与所针对的提问逐字相同`, `${x.where}: follows "${clip(f)}" does not match the q of any question. Copy that question's q word for word`))
    // 互相追问成环（含指向自己）
    const seen = new Set()
    for (let cur = q; cur; cur = [...(m.get(cur)?.follows || [])][0]) {
      if (seen.has(cur)) {
        if (cur === q) problems.push(msg(`${x.where}: 提问「${clip(q)}」的 follows 又指回它自己`, `${x.where}: the follows of question "${clip(q)}" leads back to itself`))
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
export function checkCourses(coursesDir, { cache = null, lang } = {}) {
  const problems = []
  const courses = loadCourses(coursesDir, { lang })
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
  // 私密课程：公开内容不得链接到或提到它们；私密内容不写入构建缓存
  problems.push(...privacyProblems(coursesDir, courses, qpages.filter((p) => !p.error)))
  const scope = privateScope(courses, qpages)
  for (const c of courses) {
    if (RESERVED_SLUGS.includes(c.slug)) problems.push(msg(`${c.slug}: 课程不能以「${c.slug}」为名，它是网页自身页面的路由，请改用其他名称`, `${c.slug}: a course cannot be named "${c.slug}", which is the route of a page of the site. Choose another name`))
    if (c.error) problems.push(msg(`${c.slug}/index.md: frontmatter 解析失败（${c.error}）。含英文冒号加空格的值需加双引号`, `${c.slug}/index.md: frontmatter could not be parsed (${c.error}). Quote values that contain a colon followed by a space`))
    else if (!c.title || c.title === c.slug) problems.push(msg(`${c.slug}: 课程首页缺少 title`, `${c.slug}: the course index has no title`))
    if (c.color != null) {
      if (!/^#[0-9a-fA-F]{6}$/.test(c.color)) problems.push(msg(`${c.slug}/index.md: color 应为 #rrggbb 形式，例如 "#2f6b55"`, `${c.slug}/index.md: color must be #rrggbb, for example "#2f6b55"`))
      else if (contrast(c.color) < 4.5) problems.push(msg(`${c.slug}/index.md: color ${c.color} 与白色文字对比度 ${contrast(c.color).toFixed(1)}，低于 4.5，请选更深的颜色`, `${c.slug}/index.md: the contrast of color ${c.color} with white text is ${contrast(c.color).toFixed(1)}, below 4.5. Choose a darker colour`))
    }
    if (c.font != null && !COURSE_FONTS[c.font]) problems.push(msg(`${c.slug}/index.md: font 只能是 ${Object.keys(COURSE_FONTS).join('、')}`, `${c.slug}/index.md: font must be one of ${Object.keys(COURSE_FONTS).join(', ')}`))
    if (c.rawLang != null && !isLangTag(c.rawLang)) problems.push(msg(`${c.slug}/index.md: lang 应为语言标签，例如 zh、en、ja`, `${c.slug}/index.md: lang must be a language tag, for example zh, en or ja`))
    for (const g of c.rawGoals || []) {
      if (!g || !g.text || !g.date) problems.push(msg(`${c.slug}/index.md: goals 条目需要 date 与 text`, `${c.slug}/index.md: each goals entry needs date and text`))
      else if (g.kind != null && !['goal', 'bulk'].includes(g.kind)) problems.push(msg(`${c.slug}/index.md: goals.kind 只能是 goal（学习目标）或 bulk（批量编写）`, `${c.slug}/index.md: goals.kind must be goal (a learning goal) or bulk (batch writing)`))
    }
    // 部（章的 part）：同一部的各章须相邻，否则目录中同一个部名会出现两次
    const partsSeen = new Set()
    c.chapters.forEach((ch, i) => {
      if (!ch.part || ch.part === c.chapters[i - 1]?.part) return
      if (partsSeen.has(ch.part)) problems.push(msg(`${c.slug}/${ch.slug}/index.md: part「${ch.part}」的各章不相邻（中间隔着别的部），请调整章的 order 或部名`, `${c.slug}/${ch.slug}/index.md: the chapters of part "${ch.part}" are not adjacent. Change the chapter order or the part name`))
      partsSeen.add(ch.part)
    })
    const pointIds = new Map() // 知识点 ID 在同一门课程内不得重复
    for (const ch of c.chapters) {
      if (ch.error) problems.push(msg(`${c.slug}/${ch.slug}/index.md: frontmatter 解析失败（${ch.error}）。含英文冒号加空格的值需加双引号`, `${c.slug}/${ch.slug}/index.md: frontmatter could not be parsed (${ch.error}). Quote values that contain a colon followed by a space`))
      const chIndex = path.join(coursesDir, c.slug, ch.slug, 'index.md')
      if (!fs.existsSync(chIndex)) problems.push(msg(`${c.slug}/${ch.slug}: 缺少章的 index.md`, `${c.slug}/${ch.slug}: the chapter has no index.md`))
      if (typeof ch.order !== 'number') problems.push(msg(`${c.slug}/${ch.slug}: 章缺少数字 order`, `${c.slug}/${ch.slug}: the chapter has no numeric order`))
      const orders = new Map()
      for (const s of ch.sections) {
        const where = `${c.slug}/${ch.slug}/${s.slug}.md`
        if (s.error) {
          problems.push(msg(`${where}: frontmatter 解析失败（${s.error}）。含英文冒号加空格的值需加双引号`, `${where}: frontmatter could not be parsed (${s.error}). Quote values that contain a colon followed by a space`))
          continue
        }
        const raw = fs.readFileSync(path.join(coursesDir, c.slug, ch.slug, `${s.slug}.md`), 'utf8')
        const { data, content } = matter(raw, {}) // 传入 options 以绕过 gray-matter 的缓存：其缓存在解析前写入，出错的文件第二次读取会不再报错
        if (!data.title) problems.push(msg(`${where}: 缺少 title`, `${where}: title is missing`))
        if (typeof data.order !== 'number') problems.push(msg(`${where}: 缺少数字 order`, `${where}: numeric order is missing`))
        else if (orders.has(data.order)) problems.push(msg(`${where}: order ${data.order} 与 ${orders.get(data.order)} 重复`, `${where}: order ${data.order} is already used by ${orders.get(data.order)}`))
        else orders.set(data.order, s.slug)
        if (data.status && !['stub', 'written'].includes(data.status)) problems.push(msg(`${where}: status 只能是 stub 或 written`, `${where}: status must be stub or written`))
        if (data.status === 'stub' && content.trim()) problems.push(msg(`${where}: 标为 stub 但已有正文，应改为 written`, `${where}: marked stub but has text. Change status to written`))
        if (data.status === 'written' && !content.trim()) problems.push(msg(`${where}: 标为 written 但没有正文`, `${where}: marked written but has no text`))
        let outline = []
        if (content.trim()) {
          try {
            // 编号与构建时相同，渲染结果可与 lod build 共用
            const r = renderCached(c.private ? null : cache, content, { route: `${c.slug}/${ch.slug}/${s.slug}`, number: s.number, lang: c.lang })
            outline = r.outline
            anchors.set(`${c.slug}/${ch.slug}/${s.slug}`, anchorIds(r.html))
            for (const l of r.refs) links.push({ where, href: l.href, target: l.target, anchor: decode(l.href.split('#')[1] || '') })
            for (const f of r.files) {
              if (!fs.existsSync(path.join(coursesDir, 'public', f))) problems.push(msg(`${where}: 引用的文件 /${f} 不存在，应放在 courses/public/${f}`, `${where}: the referenced file /${f} does not exist. It belongs in courses/public/${f}`))
            }
          } catch (e) {
            const dup = /`([^`]+)` is not unique/.exec(e.message)
            problems.push(dup ? msg(`${where}: 小标题 ID「${dup[1]}」在本节内重复`, `${where}: heading ID "${dup[1]}" is used twice in this section`) : msg(`${where}: 正文渲染失败（${e.message}）`, `${where}: the text could not be rendered (${e.message})`))
          }
          for (const h of outline.filter((h) => h.level === 2)) {
            if (!h.explicit) problems.push(msg(`${where}: 二级小标题「${h.text}」缺少知识点 ID，请在行末写上 {#英文-id}，例如 {#vpn-goals}`, `${where}: second-level heading "${h.text}" has no knowledge point ID. Add one at the end of the line, for example {#vpn-goals}`))
            else if (!POINT_ID.test(h.id)) problems.push(msg(`${where}: 知识点 ID「${h.id}」只能由小写英文字母、数字和连字符组成`, `${where}: knowledge point ID "${h.id}" may contain only lowercase letters, digits and hyphens`))
            else if (pointIds.has(h.id)) problems.push(msg(`${where}: 知识点 ID「${h.id}」与 ${pointIds.get(h.id)} 重复`, `${where}: knowledge point ID "${h.id}" is already used in ${pointIds.get(h.id)}`))
            else pointIds.set(h.id, where)
          }
        }
        for (const r of s.refs) {
          if (!r || !r.source) problems.push(msg(`${where}: refs 条目缺少 source`, `${where}: a refs entry has no source`))
          else if (!c.sources[r.source]) problems.push(msg(`${where}: 引用了未在课程 sources 中定义的「${r.source}」`, `${where}: refers to "${r.source}", which is not defined in the sources of the course`))
        }
        for (const q of s.questions) {
          if (q.q && (q.kind == null || q.kind === 'question')) asked.add(String(q.q))
          qRecords.push({ where, date: q.date, q: q.q, kind: q.kind, title: q.title, follows: q.follows, correction: q.correction })
          if (!q.q) problems.push(msg(`${where}: questions 条目缺少 q`, `${where}: a questions entry has no q`))
          if (!q.date) problems.push(msg(`${where}: questions 条目缺少 date`, `${where}: a questions entry has no date`))
          if (q.action && !Object.hasOwn(QUESTION_ACTIONS, q.action)) problems.push(msg(`${where}: questions.action 只能是 added（新增）、revised（修订）、written（补写）`, `${where}: questions.action must be added, revised or written`))
          if (q.kind != null && !['goal', 'question', 'bulk'].includes(q.kind))
            problems.push(msg(`${where}: questions.kind 只能是 question（由具体提问引出）、goal（按学习目标编写）或 bulk（批量编写）`, `${where}: questions.kind must be question (prompted by a specific question), goal (written for a learning goal) or bulk (batch writing)`))
          if (q.role != null && !['answer', 'prerequisite'].includes(q.role))
            problems.push(msg(`${where}: questions.role 只能是 answer（直接解答提问）或 prerequisite（提问所需的前置知识）`, `${where}: questions.role must be answer or prerequisite`))
          if (q.step != null && !(Number.isInteger(q.step) && q.step > 0)) problems.push(msg(`${where}: questions.step 应为正整数（这一节在该提问学习路径中的顺序，1 为最先读）`, `${where}: questions.step must be a positive integer (the position of this section in the learning path; 1 is read first)`))
          if (q.at != null) {
            const ids = outline.filter((h) => h.level === 2).map((h) => h.id)
            if (typeof q.at !== 'string' || !ids.includes(q.at))
              problems.push(msg(`${where}: questions.at「${q.at}」不是本节的知识点 ID${ids.length ? `，可选：${ids.join('、')}` : '（本节尚无知识点）'}`, `${where}: questions.at "${q.at}" is not a knowledge point ID of this section${ids.length ? ` (available: ${ids.join(', ')})` : ' (it has none)'}`))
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
      problems.push(msg(`${where}: frontmatter 解析失败（${p.error}）。含英文冒号加空格的值需加双引号`, `${where}: frontmatter could not be parsed (${p.error}). Quote values that contain a colon followed by a space`))
      continue
    }
    if (!POINT_ID.test(p.id)) problems.push(msg(`${where}: 文件名只能由小写英文字母、数字和连字符组成，例如 gpu-training-speed.md`, `${where}: the file name may contain only lowercase letters, digits and hyphens, for example gpu-training-speed.md`))
    if (!p.q) problems.push(msg(`${where}: 缺少 q（读者的原问题）`, `${where}: q (the reader's question) is missing`))
    else if (!asked.has(p.q)) problems.push(msg(`${where}: q 与任何节的提问记录都不相同。组成解答的各节要记上同一条提问（q 逐字相同），网页才能列出学习路径`, `${where}: q matches no question record in any section. Record the same question (q word for word) in each section of the answer so that the site can list the learning path`))
    if (!p.date) problems.push(msg(`${where}: 缺少 date`, `${where}: date is missing`))
    qRecords.push({ where, date: p.date, q: p.q })
    if (!p.title) problems.push(msg(`${where}: 缺少 title（正式的页标题）`, `${where}: title (the page title) is missing`))
    if (!p.body.trim()) {
      problems.push(msg(`${where}: 没有正文`, `${where}: has no text`))
      continue
    }
    try {
      const r = renderCached(scope.pages.has(p.id) ? null : cache, p.body, { route: questionRoute(p.id), number: '', lang: p.lang || lang })
      anchors.set(questionRoute(p.id), anchorIds(r.html))
      for (const l of r.refs) links.push({ where, href: l.href, target: l.target, anchor: decode(l.href.split('#')[1] || '') })
      const h2 = r.outline.filter((h) => h.level === 2)
      if (!h2.length) problems.push(msg(`${where}: 至少要有一个二级小标题（知识点），读者据此标注是否已学会这份综合解答`, `${where}: needs at least one second-level heading (knowledge point), which the reader marks as learned`))
      for (const h of h2) {
        if (!h.explicit) problems.push(msg(`${where}: 二级小标题「${h.text}」缺少知识点 ID，请在行末写上 {#英文-id}`, `${where}: second-level heading "${h.text}" has no knowledge point ID. Add one at the end of the line, for example {#gpu-speed}`))
        else if (!POINT_ID.test(h.id)) problems.push(msg(`${where}: 知识点 ID「${h.id}」只能由小写英文字母、数字和连字符组成`, `${where}: knowledge point ID "${h.id}" may contain only lowercase letters, digits and hyphens`))
        else if (qIds.has(h.id)) problems.push(msg(`${where}: 知识点 ID「${h.id}」与 ${qIds.get(h.id)} 重复（各问题页的知识点 ID 互不重复）`, `${where}: knowledge point ID "${h.id}" is already used in ${qIds.get(h.id)} (IDs are unique across question pages)`))
        else qIds.set(h.id, where)
      }
    } catch (e) {
      problems.push(msg(`${where}: 正文渲染失败（${e.message}）`, `${where}: the text could not be rendered (${e.message})`))
    }
  }
  problems.push(...questionTextProblems(qRecords))
  problems.push(...bulkCopyProblems(qRecords))
  problems.push(...questionTitleProblems(qRecords, new Map(qpages.filter((p) => p.q && p.title).map((p) => [p.q, p.title]))))
  for (const l of links) {
    if (!routes.has(l.target)) problems.push(msg(`${l.where}: 站内链接 ${l.href} 指向的页面不存在`, `${l.where}: the page that link ${l.href} points to does not exist`))
    else if (l.anchor && anchors.has(l.target) && !anchors.get(l.target).has(l.anchor))
      problems.push(msg(`${l.where}: 站内链接 ${l.href} 指向的小标题 #${l.anchor} 在 ${l.target} 中不存在，点开后不会定位到该处`, `${l.where}: link ${l.href} points to heading #${l.anchor}, which does not exist in ${l.target}`))
  }
  return { courses, problems }
}
