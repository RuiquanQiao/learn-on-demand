// 学习足迹的构建时数据：每一节何时新增（文件首次提交）、何时编写（首次提交为 status: written）。
// 从数据仓库的 Git 历史一次读出，跟踪改名；同一提交在本地与 CI 上得到相同结果（时间取作者时间）。
import { execFileSync } from 'node:child_process'

const run = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 << 20, windowsHide: true })

/** 解析 git log --name-status 的输出：[{ date, changes: [{ s, a, b }] }]，从早到晚 */
function parseLog(text) {
  const commits = []
  for (const line of text.split('\n')) {
    if (line.startsWith('@@')) commits.push({ date: line.slice(2).trim(), changes: [] })
    else if (line && commits.length) {
      const [s, a, b] = line.split('\t')
      commits[commits.length - 1].changes.push({ s: s[0], a, b })
    }
  }
  return commits
}

/**
 * @param {string} coursesDir 课程目录（courses/）
 * @returns {Map<string, { added: string, written: string | null }>} 键为相对课程目录的路径（a/b/c.md），值为 ISO 时间
 */
export function gitTimeline(coursesDir) {
  const out = new Map()
  let prefix
  try {
    prefix = run(coursesDir, ['rev-parse', '--show-prefix']).trim()
  } catch {
    return out
  }
  const rel = (p) => (p.startsWith(prefix) ? p.slice(prefix.length) : null)
  const base = ['-c', 'core.quotepath=false', 'log', '--reverse', '-M', '--format=@@%aI', '--name-status']
  let all, written
  try {
    all = parseLog(run(coursesDir, [...base, '--', '.']))
    written = parseLog(run(coursesDir, [...base, '-Sstatus: written', '--', '.']))
  } catch {
    return out
  }
  // 以提交时间与路径对应两份日志：先按全部提交重放改名，得到每个文件当前的路径
  const life = new Map() // 当时的路径 → 记录（改名时整条记录随之移动）
  const writtenAt = new Map() // `${date}\t${当时的路径}`
  for (const c of written) for (const ch of c.changes) writtenAt.set(`${c.date}\t${ch.b || ch.a}`, true)
  for (const c of all) {
    for (const ch of c.changes) {
      if (ch.s === 'A') life.set(ch.a, { added: c.date, written: null })
      else if (ch.s === 'D') life.delete(ch.a)
      else if (ch.s === 'R' || ch.s === 'C') {
        const r = ch.s === 'R' ? life.get(ch.a) : { ...(life.get(ch.a) || {}) }
        if (ch.s === 'R') life.delete(ch.a)
        life.set(ch.b, r && r.added ? r : { added: c.date, written: null })
      }
      const now = ch.b || ch.a
      const r = life.get(now)
      if (r && !r.written && writtenAt.has(`${c.date}\t${now}`)) r.written = c.date
    }
  }
  for (const [p, r] of life) {
    const k = rel(p)
    if (k && k.endsWith('.md')) out.set(k, r)
  }
  return out
}
