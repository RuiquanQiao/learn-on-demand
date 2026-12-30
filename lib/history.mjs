// 一节的修订历史：从 Git 取出这一节以往的版本，与当前版本按「块」（段落、标题、列表、表格、图等
// 正文最外层的元素）比较，得出新增、修改、删除的块。构建时在 Node 中运行，网页只负责标记。
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import path from 'node:path'
import matter from 'gray-matter'
import { renderCached } from './render.mjs'
import { msg } from './lang.mjs'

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

const git = (cwd, args, opts = {}) =>
  execFileSync('git', args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1 << 30, windowsHide: true, ...opts })

/** 课程目录所在的 Git 仓库根目录；不在 Git 仓库中、或仓库还没有任何提交时为 null（此时没有历史可读） */
export function gitTop(dir) {
  try {
    const top = git(dir, ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
    git(dir, ['rev-parse', '--verify', '-q', 'HEAD'])
    return top
  } catch {
    return null
  }
}

/**
 * 读取 Git 历史。确定在有提交的仓库中时，失败不能当作「没有历史」悄悄继续：那样构建出的网页会丢掉修订标记与学习足迹。
 * 别的会话同时推送或整理仓库时 git 偶尔失败，所以先重试，仍失败就报错，中止构建。
 */
export function gitRead(cwd, args, opts = {}) {
  for (let i = 1; ; i++) {
    try {
      return git(cwd, args, opts)
    } catch (e) {
      if (i >= 3) throw new Error(msg(`读取 Git 历史失败（git ${args.join(' ')}）：${String(e.stderr || e.message).trim()}`, `Reading the Git history failed (git ${args.join(' ')}): ${String(e.stderr || e.message).trim()}`))
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500 * i)
    }
  }
}

/**
 * 整个课程目录的修订历史，一次读出：一条 git log 列出每个文件各次提交中的 Git 对象（跟踪改名），
 * 需要旧版本的正文时用一个 git cat-file --batch 进程一次读出。
 * 不要逐个文件运行 git：上千节、每节好几个 git 进程，在 Windows 上要花十分钟。
 * 不在 Git 仓库中或 Git 不可用时，每个文件都没有历史。
 * @returns {{ versions: (file: string) => { date: string, blob: string, path?: string }[], read: (blobs: string[]) => Map<string, string> }}
 *   path 为该版本当时的路径；versions 最新的在前，最多 limit 个（与 git log --follow -n limit 相同）；read 返回 Git 对象 → 文件内容
 */
export function gitHistory(coursesDir, { limit = 20 } = {}) {
  const byPath = new Map() // 当前路径（相对仓库根目录）→ 版本列表
  const top = gitTop(coursesDir)
  if (top) {
    const log = gitRead(coursesDir, ['-c', 'core.quotepath=false', 'log', '-M', '--raw', '--no-abbrev', '--format=@@%cI', '--', '.'], { encoding: 'utf8' })
    // 从新到旧：alias 记下「旧路径 → 当前路径」，遇到改名时把旧路径上更早的版本归到当前的文件
    const alias = new Map()
    const current = (p) => alias.get(p) ?? p
    let date = null
    for (const line of log.split('\n')) {
      if (line.startsWith('@@')) date = line.slice(2).trim()
      else if (line.startsWith(':')) {
        const [meta, a, b] = line.split('\t')
        const [, , , blob, status] = meta.split(' ')
        if (status[0] === 'D') continue
        const now = current(b ?? a)
        const list = byPath.get(now) || []
        if (list.length < limit) list.push({ date, blob, path: b ?? a })
        byPath.set(now, list)
        if (status[0] === 'R') alias.set(a, now)
      }
    }
  }
  return {
    versions(file) {
      if (!top) return []
      return byPath.get(path.relative(top, file).replace(/\\/g, '/')) || []
    },
    read(blobs) {
      const out = new Map()
      const want = [...new Set(blobs)]
      if (!top || !want.length) return out
      const buf = gitRead(top, ['cat-file', '--batch'], { input: want.join('\n') + '\n' })
      // 每个对象：「对象 类型 字节数」一行，随后是内容与一个换行
      let pos = 0
      while (pos < buf.length) {
        const nl = buf.indexOf(10, pos)
        const [id, type, size] = buf.toString('utf8', pos, nl).split(' ')
        if (type === 'missing' || size === undefined) {
          pos = nl + 1
          continue
        }
        const start = nl + 1
        out.set(id, buf.toString('utf8', start, start + Number(size)))
        pos = start + Number(size) + 1
      }
      return out
    },
  }
}

/**
 * 逐个文件读历史的接口（{ date, text }[]，最新的在前）转为 gitHistory 的接口，供测试传入示例历史。
 */
export function historyFrom(fn) {
  const texts = new Map()
  return {
    versions(file) {
      return fn(file).map(({ date, text }) => {
        const blob = createHash('sha1').update(text).digest('hex')
        texts.set(blob, text)
        return { date, blob }
      })
    },
    read: (blobs) => new Map(blobs.filter((b) => texts.has(b)).map((b) => [b, texts.get(b)])),
  }
}

const MAX_VERSIONS = 10

/**
 * 一节的修订记录：当前版本号，以及以往各版本（最新的在前，最多 MAX_VERSIONS 个）与当前版本的逐块差异。
 * 只看正文，frontmatter（提问记录等）的变化不算修订。
 * @param {{ body: string, html: string, opts: object, versions: {date: string, blob: string}[], texts: Map<string, string>, cache: object|null }} job
 *   versions 来自 gitHistory，texts 为其中各 Git 对象的内容
 * @param {Record<string, string>} glyphs 收集旧版本渲染用到的公式字形（修订记录缓存时一并保存）
 */
export function revisions({ body, html, opts, versions: history, texts, cache }, glyphs) {
  const h = versionOf(body)
  const current = contentBlocks(html)
  const seen = new Set([h])
  const versions = []
  const same = []
  for (const v of history) {
    const text = texts.get(v.blob)
    if (text == null) continue
    const old = matter(text, {}).content
    const vh = versionOf(old)
    if (seen.has(vh)) continue
    seen.add(vh)
    const r = renderCached(cache, old, opts)
    Object.assign(glyphs, r.glyphs)
    const d = diffBlocks(contentBlocks(r.html), current)
    // 只改了写法、显示效果相同的版本（例如只补了小标题 ID）视同当前版本
    if (!d.added.length && !d.modified.length && !d.deleted.length) same.push(vh)
    else versions.push({ h: vh, date: v.date, ...d })
    if (versions.length >= MAX_VERSIONS) break
  }
  return { h, same, versions }
}
