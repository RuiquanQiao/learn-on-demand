// 课程改名与合并：课程 index.md 的 frontmatter 写 formerly: [旧课程名, ...]（本课程以往用过或并入的课程名）。
// 合并时章名、节名与知识点 ID 保持不变，只有路由与记录键的第一段（课程名）改变，所以旧网址、学习记录、
// 已读版本都可以按「旧课程名 → 新课程名」逐条改写。纯函数，网页与单元测试共用。
import { msg } from './lang.mjs'

/**
 * 课程不能使用的名称：与网页自身的页面或问题页（questions，即 lib/progress.mjs 的 QUESTIONS）的路由冲突。
 * lib/questions.mjs 由此引入；本文件不读文件，只引入 lib/lang.mjs（lib/progress.mjs 引入本文件），网页也能用。
 */
export const RESERVED_SLUGS = ['questions', 'progress', 'footprint']

/** 旧课程名 → 现在的课程名 */
export function formerMap(courses) {
  const map = new Map()
  for (const c of courses) for (const old of c.formerly || []) if (!map.has(old)) map.set(old, c.slug)
  return map
}

/** 路由（a/b/c）或记录键（a:id、a:§ch/sec、旧版的 a/b/c#锚点）中的课程名改为新课程名；不涉及旧课程名时原样返回 */
export function renameCourse(key, map) {
  const m = /^([^:/?#]+)([:/#].*)?$/.exec(key)
  if (!m || !map.has(m[1])) return key
  return map.get(m[1]) + (m[2] || '')
}

/**
 * 网址 # 之后的部分：#/旧课程名/章/节#小标题 → #/新课程名/章/节#小标题。
 * 返回新的 hash；不是旧课程名时返回 null。
 */
export function renamedHash(hash, map) {
  const m = /^#\/([^/#]+)(.*)$/.exec(String(hash || ''))
  if (!m) return null
  let first = m[1]
  try {
    first = decodeURIComponent(first)
  } catch {
    // 无法解码时按原样比较
  }
  if (!map.has(first)) return null
  return `#/${map.get(first)}${m[2]}`
}

/**
 * 以路由为键的记录（修订记录的已读版本 lod-seen）：旧课程名的键改为新课程名。
 * 新旧两个键都有记录时保留新键的记录（改名后读过的版本更新）。没有要改的键时返回 null。
 */
export function renameRouteKeys(obj, map) {
  if (!obj || typeof obj !== 'object') return null
  const keys = Object.keys(obj)
  if (!keys.some((k) => renameCourse(k, map) !== k)) return null
  const out = {}
  for (const k of keys) if (renameCourse(k, map) === k) out[k] = obj[k]
  for (const k of keys) {
    const nk = renameCourse(k, map)
    if (nk !== k && !(nk in out)) out[nk] = obj[k]
  }
  return out
}

/**
 * formerly 的检查：旧课程名不得仍是一门现有课程，不得被两门课程同时认领，不得是网页自身页面的路由，不得是本课程自己的名称。
 * @param {{ slug: string, formerly?: string[], rawFormerly?: unknown }[]} courses
 */
export function formerlyProblems(courses) {
  const problems = []
  const slugs = new Set(courses.map((c) => c.slug))
  const claimed = new Map()
  for (const c of courses) {
    const raw = c.rawFormerly
    if (raw != null && !Array.isArray(raw) && typeof raw !== 'string') {
      problems.push(msg(`${c.slug}/index.md: formerly 应为课程名列表，例如 formerly: [job-search, industry-landscape]`, `${c.slug}/index.md: formerly must be a list of course names, for example formerly: [job-search, industry-landscape]`))
      continue
    }
    for (const old of c.formerly || []) {
      const where = `${c.slug}/index.md`
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(old)) problems.push(msg(`${where}: formerly 中的「${old}」不是有效的课程名（只能由小写英文字母、数字和连字符组成）`, `${where}: "${old}" in formerly is not a valid course name (lowercase letters, digits and hyphens only)`))
      else if (old === c.slug) problems.push(msg(`${where}: formerly 中不应列出本课程自己的名称「${old}」`, `${where}: formerly must not list the course's own name "${old}"`))
      else if (RESERVED_SLUGS.includes(old)) problems.push(msg(`${where}: formerly 中的「${old}」是网页自身页面的路由，不能作为课程名`, `${where}: "${old}" in formerly is the route of a page of the site and cannot be a course name`))
      else if (slugs.has(old)) problems.push(msg(`${where}: formerly 中的「${old}」仍是一门现有课程（courses/${old}/）。旧课程名不得再次使用：合并后应删除旧课程目录，新课程另起名称`, `${where}: "${old}" in formerly is still a course (courses/${old}/). Old names cannot be reused: delete the old course directory after merging and give new courses another name`))
      else if (claimed.has(old)) problems.push(msg(`${where}: formerly 中的「${old}」已由 ${claimed.get(old)} 认领，一个旧课程名只能归入一门课程`, `${where}: "${old}" in formerly is already claimed by ${claimed.get(old)}. An old name belongs to one course only`))
      else claimed.set(old, c.slug)
    }
  }
  return problems
}
