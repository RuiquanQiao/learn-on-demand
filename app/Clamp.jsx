// 超出行数的文字：末行右端渐隐，展开按钮就在渐隐处；展开后收起按钮跟在最后一个字之后。
// 不用省略号，也不另起一行放「展开全文」：原文本来就可能含省略号，另起一行则看不出按钮属于哪段文字。
import { useLayoutEffect, useRef, useState } from 'react'
import { IconButton, IconCaret } from './icons.jsx'
import { ui } from './i18n.js'

/** @param {{ text: string, lines?: number, className?: string, toggle?: boolean }} props toggle 为假时只渐隐，不可展开（整张卡片是链接时） */
export default function Clamp({ text, lines = 2, className = '', toggle = true }) {
  const ref = useRef(null)
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || open) return undefined
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1)
    measure()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    // 字体加载完成后每行字数会变，而折叠后的高度不变，ResizeObserver 不会触发
    document.fonts?.addEventListener?.('loadingdone', measure)
    return () => {
      ro?.disconnect()
      document.fonts?.removeEventListener?.('loadingdone', measure)
    }
  }, [text, open])
  return (
    <span className={`lod-clamp${open ? ' is-open' : ''}${long ? ' is-long' : ''} ${className}`} style={{ '--lines': lines }}>
      <span className="lod-clamp-text">
        <span ref={ref} className="lod-clamp-inner">
          {text}
        </span>
        {toggle && (long || open) && (
          <IconButton inline className="lod-clamp-toggle" label={open ? ui.clamp.close : ui.clamp.open} aria-expanded={open} onClick={() => setOpen(!open)}>
            <IconCaret open={open} />
          </IconButton>
        )}
      </span>
    </span>
  )
}
