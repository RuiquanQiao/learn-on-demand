// 标志：一叠书，也是一层层的数据。顶面是形状各异的碎片，下面是完整有序的层，即「碎片化摄入，系统化存放」。不含字母。
// 图形在 26×26 的格子上绘制，尺寸取 ICON_SIZE.brand（26）时竖直边都落在整像素上。
// 源文件与各用途的导出见 docs/brand/；网页标签上的图标在 app/index.html 中，图形相同。
import { ICON_SIZE } from './icons.jsx'
import { ui } from './i18n.js'

export const MARK = {
  shards: 'M13 1.9L17.51 4.15L13.95 8.11L7.44 4.68ZM18.67 4.73L25 7.9L19.12 10.84L15.09 8.72ZM7.72 11.26L1 7.9L6.06 5.37L10.58 7.75ZM17.74 11.53L13 13.9L8.86 11.83L11.71 8.34Z',
  layers: 'M1 9.9L13 15.9L25 9.9L25 12.9L13 18.9L1 12.9ZM1 14.9L13 20.9L25 14.9L25 17.9L13 23.9L1 17.9Z',
}

export function Mark({ size = 'brand' }) {
  const n = ICON_SIZE[size]
  return (
    <svg className="lod-mark" width={n} height={n} viewBox="0 0 26 26" aria-hidden="true">
      <path className="lod-mark-layers" d={MARK.layers} />
      <path className="lod-mark-shards" d={MARK.shards} />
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
