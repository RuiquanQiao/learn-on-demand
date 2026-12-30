// 在全书中查找一个概念讲在哪里。写新内容之前先查：书中已经讲解过的只链接过去，不再讲一遍。
// 只读正文（唯一的来源），不另存索引。一个概念的几个名称（中文名、英文名、缩写）一起查，结果合并。
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { privateRoutes, privateNote } from './private.mjs'
import { msg } from './lang.mjs'

const HEADING = /^(#{2,6})\s+(.*?)\s*(?:\{#([a-z0-9-]+)\})?\s*$/

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 一个名称的匹配规则：纯 ASCII 的名称按整词、不分大小写匹配（避免 GC 匹配到 GCC，可带复数词尾），含汉字的按子串匹配 */
export function termPattern(term) {
  const t = term.trim()
  return /^[\x00-\x7f]+$/.test(t) ? new RegExp(`(?<![A-Za-z0-9])${escape(t)}(?:e?s)?(?![A-Za-z0-9])`, 'i') : new RegExp(escape(t), 'i')
}

/**
 * 查找一组名称（同一概念的不同叫法）在全书中出现的地方。
 * 每一处按讲解的程度分为三级：
 *   heading：小标题或节标题含这个名称（专门讲解它的知识点或节；未编写的节标题也算，说明它已有预定的位置）
 *   defined：正文中以粗体出现（本书在首次讲解一个术语时加粗）
 *   mentioned：只是提到
 * @returns {{ route: string, title: string, status: string, level: 'heading'|'defined'|'mentioned', hits: { line: number, text: string, id?: string, level: string }[] }[]}
 */
export function findConcept(coursesDir, terms) {
  const secret = privateRoutes(coursesDir)
  const pats = terms.map(termPattern)
  const any = (s) => pats.some((p) => p.test(s))
  const bold = (s) => [...s.matchAll(/\*\*([^*]+)\*\*/g)].some((m) => any(m[1]))
  const out = []
  const visit = (abs, route) => {
    let parsed
    const raw = fs.readFileSync(abs, 'utf8')
    try {
      parsed = matter(raw, {})
    } catch {
      return
    }
    const fm = parsed.data || {}
    const title = String(fm.title ?? '')
    const status = route.startsWith('questions/') ? 'written' : fm.status === 'written' ? 'written' : 'planned'
    const offset = raw.slice(0, raw.length - parsed.content.length).split('\n').length - 1
    const hits = []
    if (title && any(title)) hits.push({ line: 1, text: msg(`节标题：${title}`, `Section title: ${title}`), level: 'heading' })
    let fence = false
    let current // 正在读的知识点（二级小标题）的 ID
    parsed.content.split('\n').forEach((text, i) => {
      if (/^\s*(```|~~~)/.test(text)) fence = !fence
      const h = !fence && text.match(HEADING)
      if (h && h[1] === '##') current = h[3]
      if (!any(text)) return
      const line = offset + i + 1
      if (h && any(h[2])) hits.push({ line, text: text.trim(), id: h[3] || current, level: 'heading' })
      else hits.push({ line, text: text.trim(), id: current, level: !fence && bold(text) ? 'defined' : 'mentioned' })
    })
    if (!hits.length) return
    const level = hits.some((h) => h.level === 'heading') ? 'heading' : hits.some((h) => h.level === 'defined') ? 'defined' : 'mentioned'
    out.push({ route, title, status, level, hits, ...(secret(route) ? { private: true } : {}) })
  }
  const walk = (dir, rel) => {
    if (!fs.existsSync(dir)) return
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.name === 'public' && !rel) continue
      const abs = path.join(dir, e.name)
      const r = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) walk(abs, r)
      else if (e.name.endsWith('.md') && e.name !== 'index.md') visit(abs, r.replace(/\.md$/, ''))
    }
  }
  walk(coursesDir, '')
  walk(path.join(path.dirname(coursesDir), 'questions'), 'questions')
  const rank = { heading: 0, defined: 1, mentioned: 2 }
  return out.sort((a, b) => rank[a.level] - rank[b.level] || b.hits.length - a.hits.length || a.route.localeCompare(b.route))
}

/** 命令行输出：先列讲解它的节，再列定义它的节，最后是只提到它的节（默认只列前 limit 处） */
export function formatFind(results, terms, { limit = 20 } = {}) {
  const name = terms.join(' / ')
  if (!results.length) return msg(`全书中没有出现「${name}」。`, `"${name}" does not appear in the textbook.`)
  const clip = (s, n = 110) => (s.length > n ? s.slice(0, n) + '…' : s)
  const lines = []
  const groups = [
    ['heading', msg('专门讲解（小标题或节标题含此名称）', 'Explained (a heading or section title contains the name)')],
    ['defined', msg('加粗定义（正文中首次讲解时加粗）', 'Defined in bold (bold marks the first explanation in the text)')],
    ['mentioned', msg('只是提到', 'Mentioned only')],
  ]
  for (const [level, label] of groups) {
    const list = results.filter((r) => r.level === level)
    if (!list.length) continue
    lines.push(msg(`\n${label}：${list.length} 节`, `\n${label}: ${list.length} section(s)`))
    const shown = level === 'mentioned' ? list.slice(0, limit) : list
    for (const r of shown) {
      const best = r.hits.find((h) => h.level === level) || r.hits[0]
      const anchor = best.id ? `#${best.id}` : ''
      const tag = (r.status === 'written' ? '' : msg('（未编写）', ' (not written)')) + (r.private ? msg('（私密）', ' (private)') : '')
      lines.push(msg(`  /${r.route}${anchor}${tag}  ${r.hits.length} 处`, `  /${r.route}${anchor}${tag}  ${r.hits.length} place(s)`))
      lines.push(`      ${r.route}.md:${best.line}  ${clip(best.text)}`)
    }
    if (shown.length < list.length) lines.push(msg(`  ……另有 ${list.length - shown.length} 节只是提到，加 --all 全部列出`, `  … and ${list.length - shown.length} more section(s) that only mention it; add --all to list them`))
  }
  if (results.some((r) => r.private)) lines.push('\n' + privateNote())
  return msg(`「${name}」出现在 ${results.length} 节中：`, `"${name}" appears in ${results.length} section(s):`) + lines.join('\n')
}
