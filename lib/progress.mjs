// 知识点学习状态与统计。纯函数，网页与单元测试共用；存储方式（浏览器、日后的 GitHub 同步）不在此处。
//
// 知识点 = 已编写的节中的二级小标题（例如 8.7.1），每个都有在 Markdown 中写定的固定 ID（{#vpn-goals}），
// 键为「课程:ID」：改小标题文字、把知识点移到别的节都不影响状态；不同课程的同名 ID 互不干扰。
// 记录格式：{ v: 1, points: { 键: { s: 状态, t: ISO 时间 } }, log: [{ k: 键, s: 状态或 null, t: ISO 时间 }] }
import { renameCourse } from './formerly.mjs'

// 知识点的状态；known 用于整节：未编写的节，读者已经掌握、无需编写时标为「已掌握」
export const POINT_STATUSES = ['learning', 'learned', 'shelved']
// resolved 用于提问：读者把一个提问标为已解决（键见 questionKey）；提问也可标为 shelved（暂时搁置）
export const STATUSES = [...POINT_STATUSES, 'known', 'resolved']
export const STATUS_LABELS = { learning: '学习中', learned: '已学会', shelved: '暂时搁置', known: '已掌握', resolved: '已解决' }

export const emptyProgress = () => ({ v: 1, points: {}, log: [] })

export const pointKey = (course, id) => `${course}:${id}`

/** 问题页（见 lib/questions.mjs）的路由前缀，也是其知识点记录键中的「课程」名：questions:<知识点 ID> */
export const QUESTIONS = 'questions'

/** 整节的记录键（「已掌握」）：以 § 开头，不会与知识点 ID 相同 */
export const sectionKey = (course, chapter, section) => `${course}:§${chapter}/${section}`

/** 提问的记录键：以 ? 开头，由提问日期与原话决定（同一提问引出的各节共用一个键） */
export function questionKey(date, q) {
  let h = 5381
  for (const ch of String(q)) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0
  return `?${date}|${h.toString(36)}`
}

/** 把旧记录中「节路由#标题锚点」形式的键换成新键；返回 null 表示无需迁移 */
export function migrateKeys(progress, points) {
  const map = new Map(points.filter((p) => p.legacy).map((p) => [p.legacy, p.key]))
  const rename = (k) => map.get(k) || k
  if (!Object.keys(progress.points).some((k) => map.has(k)) && !progress.log.some((e) => map.has(e.k))) return null
  const next = {}
  for (const [k, p] of Object.entries(progress.points)) {
    const nk = rename(k)
    if (!next[nk] || next[nk].t < p.t) next[nk] = p
  }
  return { v: 1, points: next, log: progress.log.map((e) => ({ ...e, k: rename(e.k) })) }
}

/**
 * 课程改名或合并后（见 lib/formerly.mjs）：键中的课程名是旧课程名的，改为新课程名，points 与 log 都改；
 * 提问的键（以 ? 开头）不含课程名，不变。新旧两个键都有记录时保留时间较晚的一条。返回 null 表示无需改动。
 * @param {Map<string, string>} map 旧课程名 → 新课程名（formerMap）
 */
export function renameCourseKeys(progress, map) {
  if (!map.size) return null
  const rename = (k) => renameCourse(k, map)
  if (!Object.keys(progress.points).some((k) => rename(k) !== k) && !progress.log.some((e) => rename(e.k) !== e.k)) return null
  const next = {}
  for (const [k, p] of Object.entries(progress.points)) {
    const nk = rename(k)
    if (!next[nk] || next[nk].t < p.t) next[nk] = p
  }
  return { v: 1, points: next, log: progress.log.map((e) => (rename(e.k) === e.k ? e : { ...e, k: rename(e.k) })) }
}

/** 本地日期，例如 2026-12-06 */
export function dayKey(d) {
  const x = new Date(d)
  const p = (n) => String(n).padStart(2, '0')
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`
}

/** 设置状态；status 为 null 表示清除。返回新记录，不修改原记录。 */
export function setStatus(progress, key, status, now = new Date()) {
  if (status != null && !STATUSES.includes(status)) throw new Error(`未知状态：${status}`)
  const t = new Date(now).toISOString()
  const points = { ...progress.points }
  if (status == null) delete points[key]
  else points[key] = { s: status, t }
  return { v: 1, points, log: [...progress.log, { k: key, s: status, t }] }
}

export const statusOf = (progress, key) => progress.points[key]?.s || null

/** 某天学会的知识点：当天对它的最后一次操作是「已学会」 */
export function learnedOn(progress, day) {
  const last = new Map()
  for (const e of progress.log) if (dayKey(e.t) === day) last.set(e.k, e.s)
  return [...last].filter(([, s]) => s === 'learned').map(([k]) => k)
}

/** 最近 days 天每天学会的知识点数，从早到晚 */
export function dailyCounts(progress, days, now = new Date()) {
  const out = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const day = dayKey(d)
    out.push({ day, n: learnedOn(progress, day).length })
  }
  return out
}

/** 按课程顺序列出全部知识点 */
export function allPoints(courses) {
  const out = []
  for (const c of courses)
    for (const ch of c.chapters)
      for (const s of ch.sections)
        for (const p of s.points || []) {
          const route = `${c.slug}/${ch.slug}/${s.slug}`
          out.push({ key: pointKey(c.slug, p.id), route, id: p.id, num: p.num, text: p.text, course: c.slug, courseTitle: c.title, legacy: p.legacy ? `${route}#${p.legacy}` : null })
        }
  return out
}

/** 某门课程（或全部课程）中各状态的知识点数 */
export function countStatuses(points, progress, course) {
  const r = { total: 0, learning: 0, learned: 0, shelved: 0 }
  for (const p of points) {
    if (course && p.course !== course) continue
    r.total += 1
    const s = statusOf(progress, p.key)
    if (s) r[s] += 1
  }
  return r
}

/** 「继续学习」的目标：最近标为学习中的知识点；没有则按课程顺序取第一个未标注的知识点 */
export function continueTarget(points, progress) {
  const learning = points
    .filter((p) => statusOf(progress, p.key) === 'learning')
    .sort((a, b) => progress.points[b.key].t.localeCompare(progress.points[a.key].t))
  if (learning.length) return { point: learning[0], reason: 'learning' }
  const fresh = points.find((p) => !statusOf(progress, p.key))
  return fresh ? { point: fresh, reason: 'next' } : null
}

/** 解析导入的备份；格式不对时抛出错误 */
export function parseProgress(text) {
  let o
  try {
    o = JSON.parse(text)
  } catch {
    throw new Error('文件不是有效的学习记录（JSON 格式错误）')
  }
  if (!o || o.v !== 1 || typeof o.points !== 'object' || !Array.isArray(o.log)) throw new Error('文件不是有效的学习记录')
  for (const [k, p] of Object.entries(o.points))
    if (!STATUSES.includes(p?.s) || typeof p.t !== 'string') throw new Error(`学习记录中「${k}」的状态无效`)
  return { v: 1, points: o.points, log: o.log.filter((e) => e && typeof e.k === 'string' && typeof e.t === 'string') }
}

/** 合并两份记录：同一知识点取较晚的状态，历史按时间合并去重 */
export function mergeProgress(a, b) {
  const points = { ...a.points }
  for (const [k, p] of Object.entries(b.points)) if (!points[k] || points[k].t < p.t) points[k] = p
  const seen = new Set()
  const log = [...a.log, ...b.log]
    .filter((e) => {
      const id = `${e.k}|${e.s}|${e.t}`
      return seen.has(id) ? false : seen.add(id)
    })
    .sort((x, y) => x.t.localeCompare(y.t))
  return { v: 1, points, log }
}

/**
 * 一节的进度：未编写、已编写（已开辟）、其中已学会的比例。
 * 三级亮度：已学会最亮，已编写未学会次之，未编写最暗。
 */
export function sectionLevel(courseSlug, section, progress) {
  const written = section.status === 'written'
  const pts = section.points || []
  const learned = pts.filter((p) => statusOf(progress, pointKey(courseSlug, p.id)) === 'learned').length
  // 读者标为「已掌握」的节（通常未编写）按学会计
  const known = !!section.key && statusOf(progress, section.key) === 'known'
  if (known) return { written, known, learned: 1, points: pts.length, learnedPoints: learned }
  return { written, known, learned: written && pts.length ? learned / pts.length : 0, points: pts.length, learnedPoints: learned }
}

/**
 * 一组节（一章或一门课）的进度。整门课的进度按节计算：节数在建课时由大纲确定，是稳定的分母；
 * 知识点个数会随编写与学习增加，不用作进度的分母。
 * learnedSections：知识点全部学会的节数；learned：按比例折算的已学会节数（用于进度条亮度）。
 */
export function levelTotals(courseSlug, sections, progress) {
  let written = 0
  let learned = 0
  let learnedSections = 0
  for (const s of sections) {
    const l = sectionLevel(courseSlug, s, progress)
    if (l.written) written += 1
    learned += l.learned
    if ((l.written && l.points && l.learned >= 1) || l.known) learnedSections += 1
  }
  return { total: sections.length, written, learned, learnedSections }
}

/** 进度的文字说明，例如「已学会 3 节，已编写 12 节，共 57 节」 */
export const levelText = (t) => `已学会 ${t.learnedSections} 节，已编写 ${t.written} 节，共 ${t.total} 节`
