// 把一节导出为通用的 Markdown 文件：在任何 Markdown 阅读器中都能正常显示，离开本网站也能读。
// 站内链接、演示与公共文件改为线上网址；小标题补上编号、去掉固定 ID；提示框改为引用块；末尾附参考教材。
// 线上网址来自学习数据目录的 lod.config.json（site），构建时与网页加载时各设置一次；未配置时为空，链接退化为相对地址。
import { bookText } from './lang.mjs'

export let SITE_URL = ''

export function setSite(url) {
  SITE_URL = url ? (url.endsWith('/') ? url : url + '/') : ''
}

/** 本节（或某个锚点）的线上网址 */
export const onlineUrl = (route, anchor = '') => `${SITE_URL}#/${route}${anchor ? '#' + anchor : ''}`

/** 对不在代码块中的每一行调用 fn */
function mapLines(md, fn) {
  let fence = null
  return md
    .split('\n')
    .map((line) => {
      const m = /^\s*(`{3,}|~{3,})/.exec(line)
      if (m) {
        if (!fence) fence = m[1][0]
        else if (m[1][0] === fence) fence = null
        return line
      }
      return fence ? line : fn(line)
    })
    .join('\n')
}

function attr(attrs, name) {
  const m = new RegExp(`(?:^|\\s):?${name}="([^"]*)"`).exec(attrs)
  return m ? m[1] : null
}

/**
 * @param {string} body 正文（不含 frontmatter）
 * @param {{ route: string, number: string, title: string, courseTitle: string, chapterNumber: number|string, chapterTitle: string, refs?: string[], lang?: string, private?: boolean }} meta
 *   private：私密课程。线上没有可直接打开的附件，只写明附件的名称
 */
export function sectionMarkdown(body, meta) {
  const { route, number, title } = meta
  const t = bookText(meta.lang)
  // 指向公共文件的链接；私密课程的附件在线上是密文，不写网址
  const link = (label, src) => (meta.private ? t.attachment(label, src) : `[${label}](${SITE_URL}${src})`)
  let h2 = 0
  let h3 = 0
  let callout = false
  let md = mapLines(body.replace(/\r\n/g, '\n'), (line) => {
    // 提示框 ::: tip 标题 …… ::: → 引用块
    const open = /^:::\s*(tip|info|warning|danger)\b\s*(.*)$/.exec(line)
    if (open) {
      callout = true
      return `> **${open[2].trim() || t.callouts[open[1]]}**\n>`
    }
    if (callout && /^:::\s*$/.test(line)) {
      callout = false
      return ''
    }
    // 小标题：去掉固定 ID，二级、三级小标题补上编号（与网页相同）
    line = line.replace(/^(#{2,6})\s+(.*?)\s*\{#[^\s{}]+\}\s*$/, '$1 $2')
    const h = /^##\s+(.*)$/.exec(line)
    const h3m = /^###\s+(.*)$/.exec(line)
    if (h) {
      h3 = 0
      line = `## ${number}.${++h2}${t.gap}${h[1]}`
    } else if (h3m && h2 > 0) line = `### ${number}.${h2}.${++h3}${t.gap}${h3m[1]}`
    // 交互演示 → 链接
    line = line.replace(/<Demo\b([^>]*?)\/>/g, (_, a) => {
      const src = (attr(a, 'src') || '').replace(/^\//, '')
      return link(t.demoLink(attr(a, 'title') || t.demo), src)
    })
    // 原始手稿 → 指向照片的链接
    line = line.replace(/<Scan\b((?:[^>"]|"[^"]*")*?)\/>/g, (_, a) => {
      const src = (attr(a, 'src') || '').replace(/^\//, '')
      const label = [t.scan, attr(a, 'title'), attr(a, 'date')].filter(Boolean).join(t.colon)
      return link(label, src)
    })
    // 链接：站内页面 → 线上网址；公共文件 → 线上文件；页内锚点 → 本节线上网址
    if (meta.private) line = line.replace(/!?\[([^\]]*)\]\(\/([^)#\s]*\.(?:html?|pdf|png|jpe?g|svg|gif|webp|avif))(?:\s+"[^"]*")?\)/gi, (_, label, src) => link(label, src))
    line = line.replace(/\]\((\/[^)\s]*|#[^)\s]*)(\s+"[^"]*")?\)/g, (m, href, title = '') => {
      if (href.startsWith('#')) return `](${onlineUrl(route, href.slice(1))}${title})`
      if (/^\/[^#]*\.(html?|pdf|png|jpe?g|svg|gif|webp|avif)$/i.test(href)) return `](${SITE_URL}${href.slice(1)}${title})`
      const [p, hash] = href.slice(1).split('#')
      return `](${onlineUrl(p.replace(/\.(md|html)$/, '').replace(/\/(index)?$/, ''), hash)}${title})`
    })
    return callout && line ? `> ${line}` : callout ? '>' : line
  })
  md = md.replace(/\n{3,}/g, '\n\n').trim()

  const head = [
    `# ${number}${t.gap}${title}`,
    '',
    `> ${t.source(meta.courseTitle, meta.chapterNumber, meta.chapterTitle, onlineUrl(route))}`,
  ]
  const refs = meta.refs?.length ? ['', `## ${t.refs}`, '', ...meta.refs.map((r, i) => `${i + 1}. ${r}`)] : []
  return [...head, '', md, ...refs, ''].join('\n')
}

/** 把一节的 Markdown 的标题整体降一级，用于合并成整门课程的文件 */
export const demote = (md) => mapLines(md, (line) => (/^#{1,5}\s/.test(line) ? '#' + line : line))

/**
 * 整门课程的 Markdown：已编写的节按大纲顺序合并，未编写的节只列标题。
 * 分部的课程（章的 part）：部为二级标题，章、节及其小标题各降一级；章号跨部连续。没有分部的课程与以往相同。
 */
export function courseMarkdown(course, mdOf) {
  const t = bookText(course.lang)
  const out = [`# ${course.title}`, '', `> ${t.online(`${SITE_URL}#/${course.slug}`)}`, '']
  if (course.description) out.push(course.description, '')
  const parted = course.chapters.some((ch) => ch.part)
  const h = (n) => '#'.repeat(n + (parted ? 1 : 0))
  course.chapters.forEach((ch, i) => {
    if (startsPart(course.chapters, i)) out.push(`## ${ch.part}`, '')
    out.push(`${h(2)} ${t.chapter(ch.number, ch.title)}`, '')
    for (const s of ch.sections) {
      const md = s.status === 'written' && mdOf(`${course.slug}/${ch.slug}/${s.slug}`)
      if (md) out.push((parted ? demote(demote(demote(md))) : demote(demote(md))).trim(), '')
      else out.push(`${h(3)} ${s.number}${t.gap}${s.title}`, '', t.stub, '')
    }
  })
  return out.join('\n')
}

/** 一部的起点：这一章的部名与上一章不同（没写部名的章不另起一部） */
export const startsPart = (chapters, i) => !!chapters[i].part && chapters[i].part !== chapters[i - 1]?.part

/** 下载文件名：去掉 Windows 等系统不允许出现在文件名中的字符 */
export const safeFileName = (name) => name.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim()
