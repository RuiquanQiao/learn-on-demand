// 学习足迹：按天汇总「新增 → 编写 → 学会」三个层次的进展，并给出任一天结束时各节的状态（用于版图回放）。
// 纯函数，网页与单元测试共用。
//   新增：节文件首次提交（构建时从 Git 读出），代表开始涉猎这一领域；
//   编写：节首次提交为已编写，代表从这些节深入；按来由分为由提问引出、按学习目标编写、批量编写（为用满额度补写整本书等）三类；
//   学会：知识点标为已学会（浏览器中的学习记录）；未编写的节标为「已掌握」单独计数。
import { dayKey, pointKey, questionKey } from './progress.mjs'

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
export function journal(courses, progress, today = dayKey(new Date())) {
  const days = new Map()
  const get = (d) => {
    if (!days.has(d))
      days.set(d, { day: d, newCourses: [], added: new Map(), written: new Map(), questions: [], goals: [], learned: [], known: [], resolved: [] })
    return days.get(d)
  }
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
      else list.push({ ...q, places: [it] })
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
  for (const t of questionTracks(courses, progress, today)) if (t.status === 'resolved' && t.resolvedOn) get(t.resolvedOn).resolved.push(t)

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
 * 提问追踪：读者的每个具体提问（kind: question）引出了哪些节，学到了哪一步。
 * 同一天、同一原话的记录视为同一个提问；各节按学习顺序排列：先前置知识（role: prerequisite），再直接解答的节，各自按书中顺序。
 * 状态：读者标为已解决，或各节的知识点全部学会（未编写的节标为已掌握也算）→ resolved；
 * 有知识点已学会或学习中 → learning；否则 open。
 * resolvedOn 为解决的日子：手动标记的取标记时间，自动解决的取最后一个知识点学会的时间。
 * 返回顺序：未解决的在前，问得越早越靠前；已解决的在后，解决得越晚越靠前。
 */
export function questionTracks(courses, progress, today = dayKey(new Date())) {
  const map = new Map()
  for (const it of flatSections(courses))
    for (const q of it.section.questions || []) {
      if (q.kind !== 'question' || !q.date || !q.q) continue
      const key = questionKey(q.date, q.q)
      if (!map.has(key)) map.set(key, { key, q: q.q, date: q.date, places: [] })
      const t = map.get(key)
      if (!t.places.some((p) => p.route === it.route)) t.places.push({ ...it, role: q.role === 'prerequisite' ? 'prerequisite' : 'answer' })
    }
  const rec = (k) => progress.points[k]
  const out = []
  for (const t of map.values()) {
    t.places.sort((a, b) => (a.role === b.role ? 0 : a.role === 'prerequisite' ? -1 : 1))
    let total = 0
    let learned = 0
    let learning = false
    let last = null
    for (const p of t.places) {
      const pts = p.section.points || []
      const known = rec(p.section.key)?.s === 'known'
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
    const manual = rec(t.key)?.s === 'resolved' ? rec(t.key).t : null
    const auto = t.places.length > 0 && t.places.every((p) => p.done)
    const status = manual || auto ? 'resolved' : learned > 0 || learning ? 'learning' : 'open'
    const resolvedAt = manual || (auto ? last : null)
    const days = Math.max(0, Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${t.date}T12:00:00`)) / 86400000))
    out.push({ ...t, total, learned, status, manual: !!manual, auto, resolvedAt, resolvedOn: resolvedAt ? dayKey(resolvedAt) : null, days })
  }
  const open = out.filter((t) => t.status !== 'resolved').sort((a, b) => a.date.localeCompare(b.date))
  const done = out.filter((t) => t.status === 'resolved').sort((a, b) => (b.resolvedAt || '').localeCompare(a.resolvedAt || ''))
  return [...open, ...done]
}
