// 站内链接索引：哪些节链接到了某一节。链接本身就写在正文里（唯一的来源），这里只是从正文中读出来，
// 不另存一份，所以不会与正文不一致。修订一节之前用 `lod links <节>` 看哪些地方引用了它，检查那几处的说法是否仍然成立。
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'

// Markdown 链接 [文字](/路由#锚点) 与 HTML 链接 href="/路由#锚点"；公共文件（/images 等）不算
const LINK = /\]\(\s*<?(\/[^)\s>]*)>?(?:\s+"[^"]*")?\s*\)|\shref="(\/[^"]*)"/g
const PUBLIC = /^\/(images|scans|demos)\//

export const decode = (s) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** 一节网页中所有可作为锚点的 id（小标题等） */
export const anchorIds = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => decode(m[1])))

/** 把正文中的链接写法转成「路由」与「锚点」，与渲染时的转换相同（去掉 .md / .html 与结尾的 /、/index） */
export function parseLink(href) {
  const [p, hash = ''] = href.slice(1).split('#')
  return { target: p.replace(/\.(md|html)$/, '').replace(/\/(index)?$/, ''), anchor: hash }
}

/**
 * 读出全部课程正文中的站内链接。
 * @returns {{ from: string, target: string, anchor: string, line: number, text: string }[]} from 为链接所在的节（课程/章/节）
 */
export function collectLinks(coursesDir) {
  const out = []
  const walk = (dir, rel) => {
    if (!fs.existsSync(dir)) return
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'public' && !rel) continue
      const abs = path.join(dir, e.name)
      const r = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) walk(abs, r)
      else if (e.name.endsWith('.md') && e.name !== 'index.md') {
        const from = r.replace(/\.md$/, '')
        const raw = fs.readFileSync(abs, 'utf8')
        let body
        try {
          body = matter(raw, {}).content
        } catch {
          continue
        }
        const offset = raw.slice(0, raw.length - body.length).split('\n').length - 1
        body.split('\n').forEach((text, i) => {
          for (const m of text.matchAll(LINK)) {
            const href = m[1] || m[2]
            if (PUBLIC.test(href)) continue
            out.push({ from, ...parseLink(href), line: offset + i + 1, text: text.trim() })
          }
        })
      }
    }
  }
  walk(coursesDir, '')
  // 问题页（questions/<ID>.md）也会链接到各节
  walk(path.join(path.dirname(coursesDir), 'questions'), 'questions')
  return out
}

/** 链接到某一节（或其中某个小标题）的各处；target 写成 课程/章/节，可带 #锚点 只看指向这个小标题的链接 */
export function linksTo(coursesDir, target) {
  const { target: route, anchor } = parseLink('/' + target.replace(/^\/+/, ''))
  return collectLinks(coursesDir).filter((l) => l.target === route && l.from !== route && (!anchor || l.anchor === anchor))
}
