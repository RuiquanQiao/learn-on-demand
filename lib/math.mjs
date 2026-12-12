// 公式的 SVG 瘦身（构建时在 Node 中运行）。
// MathJax 在每个公式里都写一遍用到的字形轮廓（一个字形约 400 字节），并给每个元素内联同样的样式。
// 全书几千个公式只用到几百种字形，所以：字形轮廓只在网页中定义一次（app/App.jsx 中的 lod-glyphs），公式里改为 <use> 引用；
// 每个公式都相同的内联样式去掉，改由 app/style.css 中的 mjx-container、mjx-assistive-mml 规则给出。显示效果不变。
import { createHash } from 'node:crypto'

/** 本次构建用到的字形：id → 轮廓 */
const glyphs = new Map()

const GLYPH = /<path data-c="[^"]*" d="([^"]*)"( transform="[^"]*")? style="stroke-width: 3;"\/>/g
const CONTAINER =
  /(<mjx-container class="MathJax" jax="SVG"(?: display="true")?) style="direction: ltr;(?: display: block; text-align: center; margin: 1em 0;)? position: relative;"/g
const ASSISTIVE = /(<mjx-assistive-mml unselectable="on" display="(?:inline|block)") style="[^"]*"/g

/**
 * 把一段 HTML 中的公式改为引用共用的字形，并去掉每个公式都相同的内联样式。
 * @param {Map<string, string>} [used] 另外记下这段 HTML 用到的字形（供构建缓存在下次构建时重新登记，见 addGlyphs）
 */
export function compactMath(html, used) {
  if (!html.includes('<mjx-container')) return html
  return html
    .replace(GLYPH, (_, d, transform = '') => {
      const id = 'mjg-' + createHash('sha1').update(d).digest('hex').slice(0, 8)
      glyphs.set(id, d)
      used?.set(id, d)
      return `<use href="#${id}"${transform}/>`
    })
    .replace(CONTAINER, '$1')
    .replace(ASSISTIVE, '$1')
}

/** 登记取自构建缓存的渲染结果所用的字形 */
export function addGlyphs(list) {
  for (const [id, d] of Object.entries(list || {})) glyphs.set(id, d)
}

/** 本次构建用到的全部字形，按 id 排序（本地与 CI 的构建结果逐字节相同） */
export function usedGlyphs() {
  return Object.fromEntries([...glyphs].sort(([a], [b]) => (a < b ? -1 : 1)))
}
