// 把一节的 Markdown 渲染成网页用的 HTML（构建时在 Node 中运行）。
// 支持：标准 Markdown 与内嵌 HTML、LaTeX 公式（MathJax，输出 SVG）、
// ::: tip 标题 / ::: warning 标题 提示框、<Demo src=... title=... :height=... /> 交互演示、
// <Scan src=... title=... date=... /> 原始手稿、单独成段的图片（带图注，可点击放大）。
import MarkdownIt from 'markdown-it'
import anchor from 'markdown-it-anchor'
import container from 'markdown-it-container'
import cjkFriendly from 'markdown-it-cjk-friendly'
import mathjax from 'markdown-it-mathjax3'
import { SITE_URL } from './export.mjs'
import { compactMath, addGlyphs } from './math.mjs'
import { decodeEntities } from './search-index.mjs'
import { mathPlugin, fillMath } from './mathjax.mjs'
import { bookText } from './lang.mjs'

/** 标题锚点：保留中文，去掉标点，空白与标点替换为连字符。 */
export function slugify(s) {
  return (
    String(s)
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      .replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'<>,.?/，。：；、（）？！—《》「」『』“”‘’…·]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'section'
  )
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
}

function createMd() {
  const md = new MarkdownIt({ html: true, linkify: false, typographer: false })
  // 加粗、斜体的边界按 CJK 友好规则判断：CommonMark 原规则要求标点旁的 ** 外侧是空格或标点，中文不写空格，
  // 「**思路：**先用」「只要求**“概念”**，」这类写法会原样显示星号
  md.use(cjkFriendly)
  md.use(anchor, { slugify, level: [2, 3, 4, 5, 6], tabIndex: false })
  // 标题末尾的 {#id}（Pandoc 等工具通用的写法）作为固定 ID；须在 anchor 之前运行，anchor 会沿用已有的 id
  md.core.ruler.after('inline', 'heading-id', (state) => {
    const t = state.tokens
    for (let i = 0; i < t.length; i++) {
      if (t[i].type !== 'heading_open') continue
      const inline = t[i + 1]
      const last = inline.children?.at(-1)
      const m = last?.type === 'text' && /\s*\{#([^\s{}]+)\}\s*$/.exec(last.content)
      if (!m) continue
      last.content = last.content.slice(0, m.index)
      inline.content = inline.content.replace(/\s*\{#[^\s{}]+\}\s*$/, '')
      t[i].attrSet('id', m[1])
      ;(state.env.explicitIds ||= new Set()).add(m[1])
    }
  })
  mathPlugin(md, mathjax)
  for (const name of ['tip', 'info', 'warning', 'danger']) {
    md.use(container, name, {
      render(tokens, idx, options, env) {
        const t = tokens[idx]
        if (t.nesting !== 1) return '</div>\n'
        const title = t.info.trim().slice(name.length).trim() || bookText(env.lang).callouts[name]
        return `<div class="lod-callout lod-callout-${name}"><p class="lod-callout-title">${escapeHtml(title)}</p>\n`
      },
    })
  }
  return md
}
const md = createMd()

function attr(attrs, name) {
  const m = new RegExp(`(?:^|\\s):?${name}="([^"]*)"`).exec(attrs)
  return m ? m[1] : null
}

/** <Demo src="/demos/x.html" title="说明" :height="470" /> → 嵌入框 */
function renderDemos(src, lang) {
  return src.replace(/<Demo\b([^>]*?)\/>/g, (_, attrs) => {
    const file = (attr(attrs, 'src') || '').replace(/^\//, '')
    const title = attr(attrs, 'title') || bookText(lang).demo
    const height = Number(attr(attrs, 'height')) || 420
    return (
      `<figure class="lod-demo"><iframe src="${escapeHtml(file)}" title="${escapeHtml(title)}" style="height:${height}px" loading="lazy"></iframe>` +
      `<figcaption>${escapeHtml(title)}<a href="${escapeHtml(file)}" data-online="${escapeHtml(SITE_URL + file)}" target="_blank" rel="noopener" aria-label="lod-ui:openTab" data-tip="lod-ui:openTab"><svg class="lod-ext" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg></a></figcaption></figure>\n`
    )
  })
}

/**
 * <Scan src="/scans/x.jpg" title="说明" date="2026-12-08" /> → 原始手稿入口：缩略图加说明的按钮，点击后在查看器中打开。
 * 外面包一层 div，使它在 Markdown 中成为独立的块。
 */
function renderScans(src, lang) {
  const label = bookText(lang).scan
  return src.replace(/<Scan\b((?:[^>"]|"[^"]*")*?)\/>/g, (_, attrs) => {
    const file = (attr(attrs, 'src') || '').replace(/^\//, '')
    const title = attr(attrs, 'title') || ''
    const date = attr(attrs, 'date') || ''
    const caption = [label, title, date].filter(Boolean).join(bookText(lang).gap)
    return (
      `<div class="lod-scan-row"><button type="button" class="lod-scan" data-view="${escapeHtml(file)}" data-caption="${escapeHtml(caption)}">` +
      `<img class="lod-scan-thumb" src="${escapeHtml(file)}" alt="" loading="lazy">` +
      `<span class="lod-scan-text"><span class="lod-scan-label">${label}</span>` +
      (title ? `<span class="lod-scan-title">${escapeHtml(title)}</span>` : '') +
      (date ? `<span class="lod-scan-date">${escapeHtml(date)}</span>` : '') +
      `</span></button></div>\n`
    )
  })
}

const PUBLIC_FILE = /^\/[^#?]*\.(html?|pdf|png|jpe?g|svg|gif|webp|avif)$/i

/**
 * 操作按钮的名称随界面语言，构建时只写 lod-ui:名称，网页显示前换成文字（app/i18n.js 的 localizeDoc）。
 *
 * 单独成段的图片 → 带图注的 figure，图片可点击放大。
 * Markdown 写法 ![图注](/images/x.jpg "出处与许可")：alt 作图注，title 作出处（不保留为 title 属性，避免浏览器自带的提示）。
 */
function renderFigures(html, lang) {
  return html.replace(/<p>\s*(<img\b[^>]*>)\s*<\/p>/g, (m, img) => {
    const src = /\ssrc="([^"]*)"/.exec(img)?.[1] || ''
    const alt = /\salt="([^"]*)"/.exec(img)?.[1] || ''
    const credit = /\stitle="([^"]*)"/.exec(img)?.[1] || ''
    const cap = [alt, credit].filter(Boolean).join(bookText(lang).stop)
    return (
      `<figure class="lod-figure"><button type="button" class="lod-zoom" data-view="${src}" data-caption="${cap}" aria-label="lod-ui:zoom${alt ? '|' + alt : ''}">` +
      `<img src="${src}" alt="${alt}" loading="lazy"></button>` +
      (alt || credit
        ? `<figcaption>${alt}${credit ? `<span class="lod-credit">${credit}</span>` : ''}</figcaption>`
        : '') +
      `</figure>`
    )
  })
}

/**
 * @param {string} markdown 正文（不含 frontmatter）
 * @param {object} opts
 * @param {string} opts.route 本节路由，例如 computer-networks/security/ipsec-vpn
 * @param {string} [opts.lang] 正文的语言，决定提示框默认标题等固定文字
 * @param {string} opts.number 本节编号，例如 8.7；用于给二级标题编号 8.7.1、8.7.2……
 * @param {(route: string) => boolean} [opts.routeExists] 用于检查站内链接
 * @returns {{ html: string, outline: {level: number, id: string, num: string, text: string}[], links: string[] }}
 */
export function renderSection(markdown, { route, number, lang, routeExists }) {
  const env = { lang }
  let html = fillMath(md.render(renderScans(renderDemos(markdown, lang), lang), env), env)
  const explicit = env.explicitIds || new Set()
  const links = []
  const refs = [] // 站内链接：{ href: 原文写法, target: 路由 }，缓存的渲染结果据此重新检查失效链接
  // 引用的公共文件（courses/public 下），供检查是否存在
  const files = new Set()
  for (const m of markdown.matchAll(/<(?:Demo|Scan)\b[^>]*?\ssrc="([^"]+)"/g)) files.add(m[1].replace(/^\//, ''))

  // 图片：公共文件改为相对路径（双击打开的本地网页与线上网页都能找到），单独成段的图片改为带图注的 figure
  html = html.replace(/(<img\b[^>]*\ssrc=")([^"]*)"/g, (m, head, src) => {
    if (!PUBLIC_FILE.test(src)) return m
    files.add(src.slice(1))
    return `${head}${src.slice(1)}"`
  })
  html = renderFigures(html, lang)

  // 站内链接改为 #/路由；页内锚点补上本节路由；公共文件（demos 等）改为相对路径
  html = html.replace(/\shref="([^"]*)"/g, (m, href) => {
    if (/^(https?:|mailto:|#\/)/.test(href)) return m
    if (href.startsWith('#')) return ` href="#/${route}${href}"`
    if (href.startsWith('/')) {
      if (PUBLIC_FILE.test(href)) {
        files.add(href.slice(1))
        return ` href="${href.slice(1)}"`
      }
      const [p, hash] = href.slice(1).split('#')
      const target = p.replace(/\.(md|html)$/, '').replace(/\/(index)?$/, '')
      links.push(target)
      refs.push({ href, target })
      if (routeExists && !routeExists(target)) links.broken = [...(links.broken || []), href]
      return ` href="#/${target}${hash ? '#' + hash : ''}"`
    }
    return m
  })

  // 小标题编号（二级 8.7.1，三级 8.7.1.1；四级及以下不编号，沿用 LaTeX 的习惯），并收集本节目录（二至六级）
  const outline = []
  let h2 = 0
  let h3 = 0
  html = html.replace(/<h([2-6])\b([^>]*)\bid="([^"]+)"([^>]*)>([\s\S]*?)<\/h\1>/g, (m, lv, a, id, b, inner) => {
    const level = Number(lv)
    let num = ''
    if (level === 2) {
      h2 += 1
      h3 = 0
      num = number ? `${number}.${h2}` : String(h2)
    } else if (level === 3 && h2 > 0) {
      h3 += 1
      num = `${number ? number + '.' : ''}${h2}.${h3}`
    }
    // 目录文本由网页按纯文本显示，须还原为原字符，否则引号会显示成 &quot;
    const text = decodeEntities(inner.replace(/<[^>]+>/g, '')).trim()
    outline.push({ level, id, num, text, explicit: explicit.has(id) })
    const numHtml = num ? `<span class="lod-hnum">${num}</span>` : ''
    return `<h${lv}${a}id="${id}"${b}>${numHtml}${inner}</h${lv}>`
  })

  // 每个二级小标题是一个知识点：从小标题到下一个二级小标题之前（或正文末尾）包进一个 section。
  // section 的第一个子元素是左侧状态按钮的位置（lod-kp-rail），滚动时按钮停在顶部，直到这个知识点滚出屏幕。
  const h2s = outline.filter((h) => h.level === 2)
  if (h2s.length) {
    const mark = (id) => `<!--lod-kp-end:${id}-->`
    let i = 0
    html = html.replace(/<h2\b[^>]*\bid="[^"]+"/g, (m) => (i++ === 0 ? m : mark(h2s[i - 2].id) + m)) + mark(h2s.at(-1).id)
    for (const { id } of h2s) {
      const start = html.lastIndexOf('<h2', html.indexOf(` id="${id}"`))
      const end = html.indexOf(mark(id), start)
      const rail = `<div class="lod-kp-rail" data-kp="${id}"></div>`
      html = `${html.slice(0, start)}<section class="lod-kp-sec" data-kp="${id}">${rail}${html.slice(start, end).trimEnd()}</section>\n${html.slice(end + mark(id).length)}`
    }
  }

  // 须在改写 href 之后：公式中的 <use href="#字形"> 不是页内锚点
  const used = new Map()
  html = compactMath(html, used)
  return { html, outline, links, refs, broken: links.broken || [], files: [...files], glyphs: Object.fromEntries(used) }
}

/**
 * 与 renderSection 相同，但结果按「路由、编号、正文」缓存（见 lib/cache.mjs）；cache 为空时直接渲染。
 * 失效链接按当前的 routeExists 重新检查，不随缓存保存。
 */
export function renderCached(cache, markdown, { route, number, lang, routeExists }) {
  const key = cache?.key(['render', SITE_URL, route, number, bookText(lang).demo, markdown]) // 演示的线上地址随配置的网址变化
  let r = key && cache.get(key)
  if (r) addGlyphs(r.glyphs)
  else {
    const x = renderSection(markdown, { route, number, lang })
    r = { html: x.html, outline: x.outline, refs: x.refs, files: x.files, glyphs: x.glyphs }
    if (key) cache.set(key, r)
  }
  const broken = routeExists ? r.refs.filter((l) => !routeExists(l.target)).map((l) => l.href) : []
  return { ...r, links: r.refs.map((l) => l.target), broken }
}
