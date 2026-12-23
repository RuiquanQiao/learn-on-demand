// 搜索索引的构建（Node）与查询（浏览器）共用此文件，均为纯函数。
// 索引条目：{ t: 页标题, r: 路由, c: 位置说明, stub: 是否未编写, s: [{ h: 小标题, a: 锚点, x: 正文 }] }

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&nbsp;': ' ' }

/** 把 HTML 实体还原为字符，每个实体只还原一次（`&amp;lt;` 还原为 `&lt;`）。结果是纯文本，不可再当作 HTML 插入网页。 */
export const decodeEntities = (s) => s.replace(/&(?:amp|lt|gt|quot|nbsp|#(\d+));/g, (m, d) => (d ? String.fromCodePoint(Number(d)) : ENTITIES[m]))

export function htmlToText(html) {
  const text = String(html)
    .replace(/<(script|style|svg|mjx-container|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
  return decodeEntities(text).replace(/\s+/g, ' ').trim()
}

/** 按小标题（二至六级）把一节切成若干段，每段带小标题与锚点，搜索结果可直达任一级小标题。 */
export function splitByHeadings(html) {
  const out = []
  const re = /<h([2-6])\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g
  let last = { h: '', a: '', start: 0 }
  let m
  while ((m = re.exec(html))) {
    out.push({ h: last.h, a: last.a, x: htmlToText(html.slice(last.start, m.index)) })
    last = { h: htmlToText(m[3]), a: m[2], start: m.index + m[0].length }
  }
  out.push({ h: last.h, a: last.a, x: htmlToText(html.slice(last.start)) })
  return out
}

export function searchTerms(q) {
  return String(q).toLowerCase().split(/\s+/).filter(Boolean)
}

/** 每个词都必须出现；命中页标题得分最高，其次小标题，再次正文。 */
export function search(index, q, limit = 30) {
  const ts = searchTerms(q)
  if (!ts.length) return []
  const out = []
  for (const page of index) {
    const pt = page.t.toLowerCase()
    for (const sec of page.s) {
      const title = (page.t + ' ' + (sec.h || '')).toLowerCase()
      const body = (sec.x || '').toLowerCase()
      let score = 0
      let ok = true
      for (const t of ts) {
        if (pt.includes(t)) score += 10
        else if (title.includes(t)) score += 6
        else if (body.includes(t)) score += 1
        else {
          ok = false
          break
        }
      }
      if (!ok) continue
      if (!sec.h) score += 2
      out.push({ page, sec, score })
    }
  }
  out.sort((a, b) => b.score - a.score)
  return out.slice(0, limit)
}

/** 截取包含第一个命中词的片段，返回 [{ text, hit }] 片段数组，由界面负责高亮。 */
export function snippet(text, q, width = 90) {
  if (!text) return []
  const ts = searchTerms(q)
  const low = text.toLowerCase()
  let pos = -1
  for (const t of ts) {
    pos = low.indexOf(t)
    if (pos >= 0) break
  }
  const start = Math.max(0, pos - 24)
  const s = (start > 0 ? '…' : '') + text.slice(start, start + width) + (start + width < text.length ? '…' : '')
  if (!ts.length) return [{ text: s, hit: false }]
  const re = new RegExp(ts.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi')
  const parts = []
  let i = 0
  for (const m of s.matchAll(re)) {
    if (m.index > i) parts.push({ text: s.slice(i, m.index), hit: false })
    parts.push({ text: m[0], hit: true })
    i = m.index + m[0].length
  }
  if (i < s.length) parts.push({ text: s.slice(i), hit: false })
  return parts
}
