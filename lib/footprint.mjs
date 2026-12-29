// 学习足迹：按天汇总「新增 → 编写 → 学会」三个层次的进展，并给出任一天结束时各节的状态（用于版图回放）。
// 纯函数，网页与单元测试共用。
//   新增：节文件首次提交（构建时从 Git 读出），代表开始涉猎这一领域；
//   编写：节首次提交为已编写，代表从这些节深入；按来由分为由提问引出、按学习目标编写、批量编写（为用满额度补写整本书等）三类；
//   学会：知识点标为已学会（浏览器中的学习记录）；未编写的节标为「已掌握」单独计数。
import { dayKey, pointKey, questionKey, QUESTIONS } from './progress.mjs'

/** 全部节，附课程、章与路由 */
export function flatSections(courses) {
  const out = []
  for (const c of courses)
    for (const ch of c.chapters)
      for (const s of ch.sections) out.push({ course: c, chapter: ch, section: s, route: `${c.slug}/${ch.slug}/${s.slug}` })
  return out
}

const dayOf = (iso, today) => (iso ? dayKey(iso) : today)

/** 本地某天结束的时刻（毫秒） */
export const endOfDay = (day) => new Date(`${day}T23:59:59.999`).getTime()
const ms = (iso, now) => (iso ? Date.parse(iso) : now)

/** 某一时刻的学习记录状态：键 → 状态；at 可为日期（当天结束时）或毫秒时刻 */
export function statusesAt(progress, at) {
  const t = typeof at === 'number' ? at : endOfDay(at)
  const m = new Map()
  for (const e of progress.log) if (Date.parse(e.t) <= t) m.set(e.k, e.s)
  for (const [k, s] of m) if (s == null) m.delete(k)
  return m
}

/**
 * 某一时刻各节的状态，用于版图。at 为日期（YYYY-MM-DD，取当天结束时）或毫秒时刻。
 * 尚未提交的节（added 为 null）视为此刻新增。
 * @returns {Map<string, { level: 'absent'|'none'|'written'|'learned', f: number, written: boolean }>} 键为节路由
 */
export function snapshot(courses, progress, at, today = dayKey(new Date())) {
  const now = Date.now()
  const t = typeof at === 'number' ? at : endOfDay(at)
  const st = statusesAt(progress, t)
  const out = new Map()
  for (const { course, section: s, route } of flatSections(courses)) {
    if (ms(s.added, Math.min(now, endOfDay(today))) > t) {
      out.set(route, { level: 'absent', f: 0, written: false })
      continue
    }
    const written = s.status === 'written' && ms(s.written, Math.min(now, endOfDay(today))) <= t
    const pts = s.points || []
    const learned = written ? pts.filter((p) => st.get(pointKey(course.slug, p.id)) === 'learned').length : 0
    const f = pts.length ? learned / pts.length : 0
    if (st.get(s.key) === 'known') out.set(route, { level: 'learned', f: 1, written })
    else out.set(route, { level: !written ? 'none' : f >= 1 ? 'learned' : 'written', f, written })
  }
  return out
}

/**
 * 回放的各个时刻（毫秒，从早到晚）：最早记录之前的一刻（空白版图），新增、编写与学习记录发生的时刻（按 step 分钟归并，最多 max 个，多时均匀抽取），最后是现在。
 */
export function replayFrames(courses, progress, { step = 10, max = 90, now = Date.now() } = {}) {
  const q = step * 60000
  const set = new Set()
  for (const { section: s } of flatSections(courses)) {
    if (s.added) set.add(Math.ceil(Date.parse(s.added) / q) * q)
    if (s.written) set.add(Math.ceil(Date.parse(s.written) / q) * q)
  }
  for (const e of progress.log) set.add(Math.ceil(Date.parse(e.t) / q) * q)
  let frames = [...set].filter((t) => t < now).sort((a, b) => a - b)
  if (frames.length > max) frames = Array.from({ length: max }, (_, i) => frames[Math.round((i * (frames.length - 1)) / (max - 1))])
  // 第一帧在最早的记录之前：版图从空白开始
  return frames.length ? [frames[0] - 1, ...frames, now] : [now]
}

/** 课程开始的时刻（毫秒）；尚未提交的课程为 now */
export function courseStartAt(course, now = Date.now()) {
  let first = Infinity
  for (const ch of course.chapters) for (const s of ch.sections) first = Math.min(first, ms(s.added, now))
  return first
}

/** 课程开始的日子：最早新增一节的那天 */
export function courseStart(course, today = dayKey(new Date())) {
  let first = null
  for (const ch of course.chapters) for (const s of ch.sections) {
    const d = dayOf(s.added, today)
    if (!first || d < first) first = d
  }
  return first
}

/** 从第一次新增到今天的每一天 */
export function dayRange(courses, progress, today = dayKey(new Date())) {
  let first = today
  for (const { section: s } of flatSections(courses)) {
    const d = dayOf(s.added, today)
    if (d < first) first = d
  }
  for (const e of progress.log) if (dayKey(e.t) < first) first = dayKey(e.t)
  const out = []
  const d = new Date(`${first}T12:00:00`)
  for (;;) {
    const k = dayKey(d)
    out.push(k)
    if (k >= today) break
    d.setDate(d.getDate() + 1)
  }
  return out
}

/** 某天最后一次操作为指定状态的键 */
function lastOn(progress, day, status) {
  const last = new Map()
  for (const e of progress.log) if (dayKey(e.t) === day) last.set(e.k, e.s)
  return [...last].filter(([, s]) => s === status).map(([k]) => k)
}

/**
 * 学习日志：有进展的每一天，最近的在前。
 * 编写的节按当天这一节的记录分类，优先级为 由提问引出（question）> 按学习目标（goal）> 批量编写（bulk）；
 * 当天没有记录的（按计划补写）归为「按学习目标」。
 * 提问只计读者真正的提问（kind: question）：按学习目标补写时每节都记一条学习目标，不算提问；
 * 同一个提问引出多节时只计一次，questions[].places 列出它涉及的各节。
 */
export function journal(courses, progress, today = dayKey(new Date()), questionPages = []) {
  const days = new Map()
  const get = (d) => {
    if (!days.has(d))
      days.set(d, { day: d, newCourses: [], added: new Map(), written: new Map(), questions: [], goals: [], learned: [], known: [], resolved: [] })
    return days.get(d)
  }
  const meta = questionMeta(courses, questionPages)
  const starts = new Map(courses.map((c) => [c.slug, courseStart(c, today)]))
  const points = new Map()
  for (const c of courses)
    for (const ch of c.chapters)
      for (const s of ch.sections)
        for (const p of s.points || []) points.set(pointKey(c.slug, p.id), { ...p, route: `${c.slug}/${ch.slug}/${s.slug}`, course: c, section: s })

  for (const it of flatSections(courses)) {
    const { course: c, section: s, route } = it
    const ad = dayOf(s.added, today)
    const day = get(ad)
    if (!day.added.has(c.slug)) day.added.set(c.slug, { course: c, items: [] })
    day.added.get(c.slug).items.push(it)
    if (s.status === 'written') {
      const wd = dayOf(s.written, today)
      const qs = s.questions.filter((q) => q.date === wd)
      const kind = qs.some((q) => q.kind === 'question') ? 'question' : qs.some((q) => q.kind === 'goal') || !qs.length ? 'goal' : 'bulk'
      const w = get(wd)
      if (!w.written.has(c.slug)) w.written.set(c.slug, { course: c, items: [] })
      w.written.get(c.slug).items.push({ ...it, kind })
    }
    for (const q of s.questions) {
      if (!q.date || q.kind !== 'question') continue
      const list = get(q.date).questions
      const same = list.find((x) => x.q === q.q)
      if (same) same.places.push(it)
      else list.push({ ...q, title: meta.title(q.q), places: [it] })
    }
  }
  for (const c of courses) {
    const d = starts.get(c.slug)
    if (d) get(d).newCourses.push(c)
    for (const g of c.goals || []) if (g.date) get(g.date).goals.push({ ...g, course: c })
  }
  const sectionsByKey = new Map(flatSections(courses).map((it) => [it.section.key, it]))
  const logDays = new Set(progress.log.map((e) => dayKey(e.t)))
  for (const d of logDays) {
    const learned = lastOn(progress, d, 'learned').map((k) => points.get(k)).filter(Boolean)
    const known = lastOn(progress, d, 'known').map((k) => sectionsByKey.get(k)).filter(Boolean)
    if (learned.length || known.length) Object.assign(get(d), { learned, known })
  }
  for (const t of questionTracks(courses, progress, today, questionPages)) if (t.status === 'resolved' && t.resolvedOn) get(t.resolvedOn).resolved.push(t)

  return [...days.values()]
    .map((d) => {
      const newSlugs = new Set(d.newCourses.map((c) => c.slug))
      const added = [...d.added.values()]
      const written = [...d.written.values()]
      const writtenItems = written.flatMap((g) => g.items)
      return {
        day: d.day,
        newCourses: d.newCourses,
        // 新开课程当天新增的节数，与 newCourses 顺序相同
        opened: d.newCourses.map((c) => ({ course: c, count: d.added.get(c.slug)?.items.length || 0 })),
        // 新增到已有课程中的节（新开课程的节不再逐节列出）
        added: added.filter((g) => !newSlugs.has(g.course.slug)),
        addedCount: added.reduce((n, g) => n + g.items.length, 0),
        written,
        writtenCount: writtenItems.length,
        byGoal: writtenItems.filter((x) => x.kind === 'goal').length,
        byQuestion: writtenItems.filter((x) => x.kind === 'question').length,
        byBulk: writtenItems.filter((x) => x.kind === 'bulk').length,
        questions: d.questions,
        goals: d.goals,
        learned: d.learned,
        known: d.known,
        resolved: d.resolved,
      }
    })
    .filter((d) => d.addedCount || d.writtenCount || d.learned.length || d.known.length || d.questions.length || d.goals.length || d.resolved.length)
    .sort((a, b) => b.day.localeCompare(a.day))
}

/** 全程汇总：天数、涉猎的课程与节、已编写的节、已学会的知识点、已掌握的节 */
export function totals(courses, progress, today = dayKey(new Date())) {
  const all = flatSections(courses)
  const st = statusesAt(progress, today)
  let learned = 0
  for (const [k, s] of st) if (s === 'learned' && !k.includes(':§')) learned += 1
  return {
    since: dayRange(courses, progress, today)[0],
    courses: courses.length,
    sections: all.length,
    written: all.filter((x) => x.section.status === 'written').length,
    learned,
    known: [...st].filter(([k, s]) => s === 'known' && k.includes(':§')).length,
  }
}

/**
 * 每个提问（kind: question，按原话区分）的标题，以及它是否在追问、更正另一个提问。
 * 同一提问的各条记录中写了 title、follows、correction 的以先出现的为准；有问题页的取问题页的标题。
 * root(q) 给出它最终归入的提问：沿 follows 一直找到最早的那个；follows 指向不存在的提问或互相追问成环时，仍算独立的提问。
 */
export function questionMeta(courses, questionPages = []) {
  const m = new Map()
  const get = (q) => m.get(q) || m.set(q, { title: '', follows: '', correction: false }).get(q)
  for (const p of questionPages) if (p.q && !get(p.q).title) get(p.q).title = p.title || ''
  for (const c of courses)
    for (const ch of c.chapters)
      for (const s of ch.sections)
        for (const r of s.questions || []) {
          if (r.kind !== 'question' || !r.q) continue
          const x = get(r.q)
          x.title ||= r.title || ''
          x.follows ||= r.follows || ''
          x.correction ||= r.correction === true
        }
  const root = (q) => {
    const seen = new Set([q])
    let cur = q
    for (;;) {
      const next = m.get(cur)?.follows
      if (!next || !m.has(next)) return cur
      if (seen.has(next)) return q
      seen.add(next)
      cur = next
    }
  }
  return { title: (q) => m.get(q)?.title || '', correction: (q) => !!m.get(q)?.correction, root }
}

/**
 * 提问追踪：读者的每个具体提问（kind: question）引出了哪些节，学到了哪一步。
 * 原话相同的记录视为同一个提问（不同日子再问也只算一条，日期取最早的一次，记录键由它与原话决定）。
 * 一个提问可以有多个解答节（分属不同课程的各部分各自写在所属的节，不强定一个最主要的）。
 * 各节按学习顺序排列：记录写了 step 的按 step 从小到大，排在没写的之前；没写的先前置知识（role: prerequisite），再直接解答的节，各自按书中顺序。
 * 记录写了 at（本节的知识点 ID）时，链接直达该知识点。
 * questionPages：问题页（见 lib/questions.mjs，按 q 与提问对应）。有问题页的提问，问题页排在最前（role: summary，「综合解答」），
 * 它的知识点同样计入进度：各节与问题页的知识点全部学会才算自动解决。
 * 追问与勘误（记录写了 follows，见 questionMeta）不另列一条，归入它所针对的提问：follows 中列出各次的原话、标题与涉及的各节，
 * 新引出的节接在学习路径末尾，一并计入进度。原提问的原话不改动。
 * 追问晚于手动标记的日子时，手动标记不再有效（之后又有了新内容），改回按学习进度判断。
 * 状态：读者手动标为已解决，或各节的知识点全部学会（未编写的节标为已掌握也算）→ resolved；
 * 读者手动标为暂时搁置 → shelved（手动标记优先于自动判断）；有知识点已学会或学习中 → learning；否则 open。
 * manual 为手动标记的状态（resolved / shelved），没有时为 null。
 * resolvedOn 为解决的日子：手动标记的取标记时间，自动解决的取最后一个知识点学会的时间。
 * 返回顺序：未解决的在前，问得越早越靠前；其次暂时搁置的，搁置得越晚越靠前；已解决的在最后，解决得越晚越靠前。
 */
export function questionTracks(courses, progress, today = dayKey(new Date()), questionPages = []) {
  const meta = questionMeta(courses, questionPages)
  const map = new Map()
  for (const it of flatSections(courses))
    for (const q of it.section.questions || []) {
      if (q.kind !== 'question' || !q.date || !q.q) continue
      if (!map.has(q.q)) map.set(q.q, { q: q.q, date: q.date, places: [] })
      const t = map.get(q.q)
      if (q.date < t.date) t.date = q.date
      const old = t.places.find((p) => p.route === it.route)
      if (!old)
        t.places.push({ ...it, role: q.role === 'prerequisite' ? 'prerequisite' : 'answer', step: Number.isInteger(q.step) && q.step > 0 ? q.step : null, at: typeof q.at === 'string' && q.at ? q.at : null })
      else {
        // 同一节对同一提问有多条记录（例如又问了一次）时，以写了 step、at 的为准
        if (old.step == null && Number.isInteger(q.step) && q.step > 0) old.step = q.step
        if (old.at == null && typeof q.at === 'string' && q.at) old.at = q.at
      }
    }
  for (const qp of questionPages) {
    if (!qp.q || !qp.date) continue
    if (!map.has(qp.q)) map.set(qp.q, { q: qp.q, date: qp.date, places: [] })
    const t = map.get(qp.q)
    if (qp.date < t.date) t.date = qp.date
    if (t.page) continue
    t.page = qp.route
    t.places.unshift({ route: qp.route, role: 'summary', step: null, at: null, course: { slug: QUESTIONS, title: '' }, section: { key: null, title: qp.title, number: '', points: qp.points || [] } })
  }
  const rec = (k) => progress.points[k]
  const out = []
  const groups = new Map() // 最早的提问 → 归入它的追问与勘误
  for (const t of map.values()) {
    t.title = meta.title(t.q)
    t.follows = []
    const root = meta.root(t.q)
    if (root !== t.q) groups.set(root, [...(groups.get(root) || []), { ...t, correction: meta.correction(t.q) }])
    t.places.sort((a, b) => {
      if (a.role === 'summary' || b.role === 'summary') return a.role === 'summary' ? -1 : 1
      if (a.step != null || b.step != null) return a.step == null ? 1 : b.step == null ? -1 : a.step - b.step
      return a.role === b.role ? 0 : a.role === 'prerequisite' ? -1 : 1
    })
    // 写了的 at 若不是本节现有的知识点（例如之后合并掉了），退回链接到节首
    for (const p of t.places) if (p.at && !(p.section.points || []).some((pt) => pt.id === p.at)) p.at = null
  }
  for (const [root, list] of groups) {
    const t = map.get(root)
    t.follows = list.sort((a, b) => a.date.localeCompare(b.date))
    for (const f of t.follows) {
      map.delete(f.q)
      for (const p of f.places) if (!t.places.some((x) => x.route === p.route)) t.places.push({ ...p, step: null })
    }
  }
  for (const t of map.values()) {
    t.key = questionKey(t.date, t.q)
    let total = 0
    let learned = 0
    let learning = false
    let last = null
    for (const p of t.places) {
      const pts = p.section.points || []
      const known = p.section.key != null && rec(p.section.key)?.s === 'known'
      let n = 0
      for (const pt of pts) {
        const r = rec(pointKey(p.course.slug, pt.id))
        if (known || r?.s === 'learned') {
          n += 1
          const at = known ? rec(p.section.key).t : r.t
          if (!last || at > last) last = at
        } else if (r?.s === 'learning') learning = true
      }
      if (known && !pts.length) {
        const at = rec(p.section.key).t
        if (!last || at > last) last = at
      }
      p.total = pts.length
      p.learned = n
      p.done = known || (pts.length > 0 && n === pts.length)
      total += pts.length
      learned += n
    }
    const lastAsked = t.follows.at(-1)?.date || ''
    const mark = ['resolved', 'shelved'].includes(rec(t.key)?.s) && dayKey(rec(t.key).t) >= lastAsked ? rec(t.key) : null
    const auto = t.places.length > 0 && t.places.every((p) => p.done)
    const status = mark ? mark.s : auto ? 'resolved' : learned > 0 || learning ? 'learning' : 'open'
    const resolvedAt = status !== 'resolved' ? null : mark ? mark.t : last
    const shelvedAt = mark?.s === 'shelved' ? mark.t : null
    const days = Math.max(0, Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${t.date}T12:00:00`)) / 86400000))
    out.push({ ...t, total, learned, status, manual: mark ? mark.s : null, auto, resolvedAt, resolvedOn: resolvedAt ? dayKey(resolvedAt) : null, shelvedAt, days })
  }
  const open = out.filter((t) => t.status === 'open' || t.status === 'learning').sort((a, b) => a.date.localeCompare(b.date))
  const shelved = out.filter((t) => t.status === 'shelved').sort((a, b) => b.shelvedAt.localeCompare(a.shelvedAt))
  const done = out.filter((t) => t.status === 'resolved').sort((a, b) => (b.resolvedAt || '').localeCompare(a.resolvedAt || ''))
  return [...open, ...shelved, ...done]
}

/** 提问记录的动作：added 新增一节、written 补写未编写的节、revised 修订已编写的节；早先的记录写的是中文 */
export const QUESTION_ACTIONS = { added: 'added', written: 'written', revised: 'revised', 新增: 'added', 补写: 'written', 修订: 'revised' }
export const questionAction = (action) => QUESTION_ACTIONS[action]

/** 节末的提问记录：只列读者真正的提问（kind: question），批量编写与学习目标的记录不列；同一问题只列一次，日期与动作合在一起 */
export function askedQuestions(questions) {
  const m = new Map()
  for (const q of questions || []) {
    if (q.kind !== 'question' || !q.q) continue
    if (!m.has(q.q)) m.set(q.q, { q: q.q, title: '', times: [] })
    m.get(q.q).title ||= q.title || ''
    const times = m.get(q.q).times
    if (!times.some((x) => x.date === q.date && x.action === q.action)) times.push({ date: q.date, action: q.action })
  }
  return [...m.values()]
}
