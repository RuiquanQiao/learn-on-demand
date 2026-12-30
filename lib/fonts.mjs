// 把开源字体按「实际用到的字」裁剪后内嵌为 @font-face（woff2，base64），
// 使网页离线、双击打开时也能显示同样的字体，且体积只取决于用到多少字。
// 字体来源为 npm 上的 OFL 许可字体包，它们把一套字体按 unicode-range 切成多片，
// 这里只处理含有所需字符的那几片。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import subsetFont from 'subset-font'

function parseRanges(s) {
  if (!s) return null
  return s.split(',').map((part) => {
    const m = /U\+([0-9A-F?]+)(?:-([0-9A-F]+))?/i.exec(part.trim())
    if (!m) return [0, -1]
    if (m[1].includes('?')) return [parseInt(m[1].replace(/\?/g, '0'), 16), parseInt(m[1].replace(/\?/g, 'F'), 16)]
    const a = parseInt(m[1], 16)
    return [a, m[2] ? parseInt(m[2], 16) : a]
  })
}

/** 把码位列表压缩为 unicode-range 写法 */
export function toUnicodeRange(codes) {
  const sorted = [...new Set(codes)].sort((a, b) => a - b)
  const out = []
  for (let i = 0; i < sorted.length; i++) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
    const hex = (n) => n.toString(16).toUpperCase()
    out.push(i === j ? `U+${hex(sorted[i])}` : `U+${hex(sorted[i])}-${hex(sorted[j])}`)
    i = j
  }
  return out.join(', ')
}

/** 读取字体包的 CSS，列出其中每一片：文件路径、字重、字形、覆盖范围 */
export function readFaces(cssFile) {
  const css = fs.readFileSync(cssFile, 'utf8')
  const faces = []
  for (const m of css.matchAll(/@font-face\s*{([^}]*)}/g)) {
    const body = m[1]
    const url = /url\((['"]?)([^'")]+\.woff2)\1\)/.exec(body)?.[2]
    if (!url) continue
    faces.push({
      file: path.resolve(path.dirname(cssFile), url),
      weight: Number(/font-weight:\s*(\d+)/.exec(body)?.[1] || 400),
      style: /font-style:\s*(\w+)/.exec(body)?.[1] || 'normal',
      ranges: parseRanges(/unicode-range:\s*([^;}]+)/.exec(body)?.[1]),
    })
  }
  return faces
}

/**
 * @param {object} o
 * @param {string} o.css 字体包中的 CSS 文件
 * @param {string} o.family 输出时使用的字体名
 * @param {number} [o.weight] 只取此字重（并以此字重输出，可用 outWeight 改写）
 * @param {string} o.text 需要显示的全部文字
 * @param {ReturnType<import('./cache.mjs').openCache> | null} [cache] 构建缓存：按「字体分片、其中用到的字」存裁剪结果，
 *   新内容带来新字时只重新裁剪含这个字的分片（楷体分成近百片）
 * @returns {Promise<{css: string, bytes: number}>}
 */
export async function embedFont({ css, family, weight, outWeight, style = 'normal', text }, cache = null) {
  const codes = [...new Set([...text].map((c) => c.codePointAt(0)))].sort((a, b) => a - b) // 与文字顺序无关，缓存的结果才与重新裁剪的相同
  const faces = readFaces(css).filter((f) => (weight == null || f.weight === weight) && f.style === style)
  const rules = []
  let bytes = 0
  const remaining = new Set(codes)
  for (const f of faces) {
    const mine = [...remaining].filter((c) => !f.ranges || f.ranges.some(([a, b]) => c >= a && c <= b))
    if (!mine.length) continue
    // 键用字体包内的相对路径：主目录与各工作树的 node_modules 位置不同，也能共用。
    // 没有分片的字体（Noto 的整套中文字体是一个文件）出现新字时整套重新裁剪；不自行按码位分组，
    // 因为每组都要重复字体的公共表，字体文件会大 15%–19%，读者多下载的比构建省下的时间更不值
    const ck = cache?.key(['font-slice', f.file.split(/node_modules[\\/]/).pop().replace(/\\/g, '/'), mine])
    const hit = ck && cache.get(ck)
    const buf = hit ? Buffer.from(hit.b64, 'base64') : await subsetFont(fs.readFileSync(f.file), String.fromCodePoint(...mine), { targetFormat: 'woff2' })
    if (ck && !hit) cache.set(ck, { b64: buf.toString('base64') })
    if (buf.length < 100) continue
    for (const c of mine) remaining.delete(c)
    bytes += buf.length
    rules.push(
      `@font-face{font-family:'${family}';font-style:${style};font-weight:${outWeight ?? f.weight};font-display:swap;` +
        `unicode-range:${toUnicodeRange(mine)};src:url(data:font/woff2;base64,${buf.toString('base64')}) format('woff2')}`,
    )
  }
  return { css: rules.join('\n'), bytes }
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
/** 字体包中文件的位置：本工具作为依赖安装时，字体包可能被提升到上级的 node_modules，因此逐级向上查找 */
function nm(p) {
  for (let dir = ROOT; ; dir = path.dirname(dir)) {
    const file = path.join(dir, 'node_modules', p)
    if (fs.existsSync(file)) return file
    if (path.dirname(dir) === dir) return path.join(ROOT, 'node_modules', p)
  }
}

/**
 * 网页可选的正文字体。每套字体构建为一个 fonts/<key>.js，选用时才加载。
 * family 名称与 app/style.css 中的 --body、--head 对应。
 */
export const FONT_SETS = {
  song: [
    { css: nm('@fontsource/noto-serif-sc/chinese-simplified-400.css'), family: 'LOD Song', weight: 400 },
    { css: nm('@fontsource/noto-serif-sc/chinese-simplified-700.css'), family: 'LOD Song', weight: 700 },
    { css: nm('@fontsource/noto-sans-sc/chinese-simplified-700.css'), family: 'LOD Hei', weight: 700 },
    { css: nm('@fontsource/source-serif-4/latin-400.css'), family: 'LOD Serif Latin', weight: 400 },
    { css: nm('@fontsource/source-serif-4/latin-400-italic.css'), family: 'LOD Serif Latin', weight: 400, style: 'italic' },
    { css: nm('@fontsource/source-serif-4/latin-700.css'), family: 'LOD Serif Latin', weight: 700 },
  ],
  hei: [
    { css: nm('@fontsource/noto-sans-sc/chinese-simplified-400.css'), family: 'LOD Hei', weight: 400 },
    { css: nm('@fontsource/noto-sans-sc/chinese-simplified-700.css'), family: 'LOD Hei', weight: 700 },
  ],
  kai: [
    { css: nm('lxgw-wenkai-webfont/lxgwwenkai-regular.css'), family: 'LOD Kai', weight: 400 },
    { css: nm('lxgw-wenkai-webfont/lxgwwenkai-bold.css'), family: 'LOD Kai', weight: 700 },
  ],
  cmu: [
    { css: nm('computer-modern/cmu-serif.css'), family: 'CMU Serif', weight: 500, outWeight: 400, style: 'roman', outStyle: 'normal' },
    { css: nm('computer-modern/cmu-serif.css'), family: 'CMU Serif', weight: 500, outWeight: 400, style: 'italic' },
    { css: nm('computer-modern/cmu-serif.css'), family: 'CMU Serif', weight: 700, style: 'roman', outStyle: 'normal' },
    // ctex 的组合：西文 Computer Modern，中文正文宋体、标题黑体
    { css: nm('@fontsource/noto-serif-sc/chinese-simplified-400.css'), family: 'LOD Song', weight: 400 },
    { css: nm('@fontsource/noto-sans-sc/chinese-simplified-700.css'), family: 'LOD Hei', weight: 700 },
  ],
}

/**
 * 生成一套字体的加载脚本：执行后向页面插入 @font-face 样式。
 * 传入构建缓存时，网页用到的字与上次相同就直接取用上次的结果（裁剪一套中文字体要十几秒）。
 */
export async function buildFontScript(key, text, cache = null) {
  const ck = cache?.key(['font', key, [...new Set(text)].sort().join('')])
  const hit = ck && cache.get(ck)
  if (hit) return hit
  const out = await subsetFontScript(key, text, cache)
  if (ck) cache.set(ck, out)
  return out
}

/** 一套字体的 @font-face 样式 */
export async function buildFontCss(key, text, cache = null) {
  let css = ''
  let bytes = 0
  for (const f of FONT_SETS[key]) {
    const r = await embedFont({ ...f, text }, cache)
    css += (f.outStyle ? r.css.replaceAll(`font-style:${f.style}`, `font-style:${f.outStyle}`) : r.css) + '\n'
    bytes += r.bytes
  }
  return { css, bytes }
}

async function subsetFontScript(key, text, cache) {
  const { css, bytes } = await buildFontCss(key, text, cache)
  const js = `(function(){var s=document.createElement('style');s.setAttribute('data-lod-font',${JSON.stringify(key)});s.textContent=${JSON.stringify(css)};document.head.appendChild(s)})();\n`
  return { js, bytes }
}
