// 公式渲染（构建时在 Node 中运行）：TeX → SVG，输出与 markdown-it-mathjax3 逐字节相同，但快得多。
// markdown-it-mathjax3 每个公式都新建 MathJax 文档、向 MathJax 全局注册一个新的处理器（列表越积越长），
// 再生成整份样式表并用 juice 把样式写进这一个公式；一本书几万个公式，大半构建时间花在这里。
// 这里全程共用一个处理器，一节的公式先逐个转换，再合在一起只跑一次 juice。
import { createRequire } from 'node:module'

// 从 markdown-it-mathjax3 的位置解析它的依赖，与它使用同一份 MathJax 与 juice
const base = createRequire(import.meta.url)
const req = createRequire(base.resolve('markdown-it-mathjax3'))
const { mathjax } = req('mathjax-full/js/mathjax.js')
const { TeX } = req('mathjax-full/js/input/tex.js')
const { SVG } = req('mathjax-full/js/output/svg.js')
const { liteAdaptor } = req('mathjax-full/js/adaptors/liteAdaptor.js')
const { RegisterHTMLHandler } = req('mathjax-full/js/handlers/html.js')
const { AllPackages } = req('mathjax-full/js/input/tex/AllPackages.js')
const { AssistiveMmlHandler } = req('mathjax-full/js/a11y/assistive-mml.js')
const juice = req('juice/client')

const adaptor = liteAdaptor()
AssistiveMmlHandler(RegisterHTMLHandler(adaptor))
const documentOptions = {
  InputJax: new TeX({ packages: AllPackages }),
  OutputJax: new SVG({ fontCache: 'none' }),
}
let doc = null
let stylesheet = null
const mathDoc = () => (doc ||= mathjax.document('', documentOptions))

// 同一个公式（如 $x$）在全书中反复出现，旧版本的正文也大多与当前相同：转换结果在本次构建中复用
const memo = new Map()

/** 把一个公式转换为 SVG（尚未写入样式） */
function convert(tex, display) {
  const k = (display ? 'D' : 'I') + tex
  const hit = memo.get(k)
  if (hit !== undefined) return hit
  const d = mathDoc()
  const html = adaptor.outerHTML(d.convert(tex, { display }))
  stylesheet ||= adaptor.outerHTML(documentOptions.OutputJax.styleSheet(d))
  memo.set(k, html)
  return html
}

// 合并 juice 时用来分隔各个公式的元素（juice 不会给它加样式，分隔后丢弃）
const OPEN = (i) => `<lod-math-sep data-i="${i}">`
const CLOSE = '</lod-math-sep>'

/**
 * 一批公式（一节中的全部公式）转换为带内联样式的 SVG。
 * @param {{ tex: string, display: boolean }[]} items
 * @returns {string[]} 与 items 一一对应
 */
export function renderMathBatch(items) {
  if (!items.length) return []
  const parts = items.map(({ tex, display }, i) => OPEN(i) + convert(tex, display) + CLOSE)
  const out = juice(parts.join('') + stylesheet)
  const result = []
  let pos = 0
  for (let i = 0; i < items.length; i++) {
    const open = OPEN(i)
    const start = out.indexOf(open, pos) + open.length
    const end = out.indexOf(CLOSE, start)
    result.push(out.slice(start, end))
    pos = end + CLOSE.length
  }
  return result
}

/**
 * 在 markdown-it 中使用：沿用 markdown-it-mathjax3 的公式语法解析，渲染时先放占位符，
 * 整节渲染完后由 fillMath 一次换成公式。
 */
export function mathPlugin(md, mathjax3) {
  md.use(mathjax3)
  const hold = (display) => (tokens, idx, _opts, env) => {
    const list = (env.math ||= [])
    list.push({ tex: tokens[idx].content, display })
    return `\u0000lod-math-${list.length - 1}\u0000`
  }
  md.renderer.rules.math_inline = hold(false)
  md.renderer.rules.math_block = hold(true)
}

/** 把 mathPlugin 留下的占位符换成渲染好的公式 */
export function fillMath(html, env) {
  if (!env.math?.length) return html
  const out = renderMathBatch(env.math)
  return html.replace(/\u0000lod-math-(\d+)\u0000/g, (_, i) => out[Number(i)])
}
