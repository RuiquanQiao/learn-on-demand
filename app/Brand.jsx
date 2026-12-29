// 标志：字母 L 为书脊与书架，D 为按需放入的一块，合为 Learn on Demand 的首字母。
// 图形在 26×26 的格子上绘制，尺寸取 ICON_SIZE.brand（26）时每条边都落在整像素上。
// 源文件与各用途的导出见 docs/brand/；网页标签上的图标在 app/index.html 中，图形相同。
import { ICON_SIZE } from './icons.jsx'
import { ui } from './i18n.js'

export const MARK = { l: 'M1 0H8V18H26V26H1Z', d: 'M11 0H18.5A7.5 7.5 0 0 1 18.5 15H11Z' }

export function Mark({ size = 'brand' }) {
  const n = ICON_SIZE[size]
  return (
    <svg className="lod-mark" width={n} height={n} viewBox="0 0 26 26" aria-hidden="true">
      <path className="lod-mark-l" d={MARK.l} />
      <path className="lod-mark-d" d={MARK.d} />
    </svg>
  )
}

/** 总览页末尾的版权页式落款 */
export function Colophon() {
  return (
    <footer className="lod-colophon">
      <Mark size="button" />
      <span className="lod-colophon-name">{ui.name}</span>
      <span>{ui.tagline}</span>
    </footer>
  )
}

/** 顶栏左上角：标志与名称，点击返回全部课程 */
export function BrandLink() {
  return (
    <a className="lod-brand" href="#/">
      <Mark />
      <span className="lod-brand-name">{ui.name}</span>
    </a>
  )
}
