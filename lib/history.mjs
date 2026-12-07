// 一节的修订历史：从 Git 取出这一节以往的版本，与当前版本按「块」（段落、标题、列表、表格、图等
// 正文最外层的元素）比较，得出新增、修改、删除的块。构建时在 Node 中运行，网页只负责标记。
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import path from 'node:path'

/** 正文内容的版本号：同样的内容得到同样的版本号 */
export const versionOf = (body) => createHash('sha1').update(body.replace(/\r\n/g, '\n').trim()).digest('hex').slice(0, 10)

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])

/** 把渲染好的 HTML 拆成最外层的块（字符串数组）；块之间的空白忽略 */
export function splitBlocks(html) {
  const blocks = []
  const tag = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)\b[^>]*?(\/?)>/g
  let depth = 0
  let start = -1
  let last = 0
  let m
  const text = (a, b) => {
    const t = html.slice(a, b)
    if (t.trim()) blocks.push(t.trim())
  }
  while ((m = tag.exec(html))) {
    if (m[0].startsWith('<!--')) {
      // 最外层的注释不算块，但要把它之前的文字收好，之后的文字从注释后面算起
      if (depth === 0) {
        text(last, m.index)
        last = tag.lastIndex
      }
      continue
    }
    const [, close, name, self] = m
    const isVoid = self === '/' || VOID.has(name.toLowerCase())
    if (close) {
      depth = Math.max(0, depth - 1)
      if (depth === 0 && start >= 0) {
        blocks.push(html.slice(start, tag.lastIndex))
        start = -1
        last = tag.lastIndex
      }
    } else if (depth === 0) {
      text(last, m.index)
      if (isVoid) {
        blocks.push(m[0])
        last = tag.lastIndex
      } else {
        start = m.index
        depth = 1
      }
    } else if (!isVoid) depth += 1
  }
  if (start < 0) text(last, html.length)
  else blocks.push(html.slice(start))
  return blocks
}

// 知识点状态按钮的占位：旧版在知识点末尾（lod-kp-slot），新版在知识点开头（lod-kp-rail）
const isSlot = (b) => /^<div class="lod-kp-(slot|rail)"/.test(b)

const SEC = '<section class="lod-kp-sec"'
const innerOf = (b) => b.slice(b.indexOf('>') + 1, b.lastIndexOf('</section>'))

/** 正文的块：知识点外层的 section 展开为其中的块，去掉知识点状态的占位 */
export const contentBlocks = (html) =>
  splitBlocks(html)
    .flatMap((b) => (b.startsWith(SEC) ? splitBlocks(innerOf(b)) : [b]))
    .filter((b) => !isSlot(b))

/** 比较用的键：忽略小标题编号与 id，忽略空白差异 */
const keyOf = (b) =>
  b
    .replace(/<span class="lod-hnum">[^<]*<\/span>/g, '')
    .replace(/<span class="lod-kp-chip-slot"[^>]*><\/span>/g, '')
    .replace(/\s(id|data-kp)="[^"]*"/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** 去掉旧版本块中的 id，以免与当前正文中的 id 重复 */
const stripIds = (b) => b.replace(/<span class="lod-kp-chip-slot"[^>]*><\/span>/g, '').replace(/\s(id|data-kp)="[^"]*"/g, '')

/**
 * 按块比较旧版本与当前版本。
 * @returns {{ added: number[], modified: {i: number, old: string}[], deleted: {at: number, old: string[]}[] }}
 *   i、at 是当前版本中块的序号；deleted.at 表示删除的块原本位于当前第 at 块之前（等于块数时位于末尾）。
 *   一处改动中，删除与新增的块按顺序两两配对为「修改」，多出的部分为新增或删除。
 */
export function diffBlocks(oldBlocks, newBlocks) {
  const a = oldBlocks.map(keyOf)
  const b = newBlocks.map(keyOf)
  const n = a.length
  const m = b.length
  // 最长公共子序列
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])

  const out = { added: [], modified: [], deleted: [] }
  let i = 0
  let j = 0
  let dels = []
  let inss = []
  const flush = () => {
    const k = Math.min(dels.length, inss.length)
    for (let x = 0; x < k; x++) out.modified.push({ i: inss[x], old: stripIds(oldBlocks[dels[x]]) })
    for (let x = k; x < inss.length; x++) out.added.push(inss[x])
    if (dels.length > k) out.deleted.push({ at: j, old: dels.slice(k).map((d) => stripIds(oldBlocks[d])) })
    dels = []
    inss = []
  }
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      flush()
      i++
      j++
    } else if (j < m && (i === n || L[i][j + 1] >= L[i + 1][j])) inss.push(j++)
    else dels.push(i++)
  }
  flush()
  return out
}

/**
 * 从 Git 读出一个文件以往各次提交中的内容，最新的在前。不在 Git 仓库中或 Git 不可用时返回空数组。
 * @returns {{ date: string, text: string }[]}
 */
export function gitVersions(file, { limit = 20 } = {}) {
  const cwd = path.dirname(file)
  const run = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 })
  try {
    const rel = run(['ls-files', '--full-name', '--', path.basename(file)]).trim()
    if (!rel) return []
    const log = run(['log', '--follow', `-n${limit}`, '--format=%H %cI', '--name-only', '--', path.basename(file)])
    const out = []
    // 每条记录：「提交 时间」一行，空行，当时的文件路径一行（--follow 可跟踪改名）
    const lines = log.split('\n').filter(Boolean)
    for (let k = 0; k + 1 < lines.length; k += 2) {
      const [hash, date] = lines[k].split(' ')
      try {
        out.push({ date, text: run(['show', `${hash}:${lines[k + 1]}`]) })
      } catch {
        // 该提交中文件已被删除，跳过
      }
    }
    return out
  } catch {
    return []
  }
}
