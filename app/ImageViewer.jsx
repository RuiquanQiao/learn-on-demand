// 图片查看器：正文中的原始手稿入口（.lod-scan）与可放大的图片（.lod-zoom）点开后全屏查看。
// 同一节内的所有可查看图片组成一组，左右键或两侧按钮切换；「实际大小」便于看清手写细节。
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const ICON = {
  close: 'M6 6l12 12M18 6L6 18',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
}
const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

export default function ImageViewer() {
  const [view, setView] = useState(null) // { items: [{src, caption}], index }
  const [actual, setActual] = useState(false)
  const closeRef = useRef(null)
  const openerRef = useRef(null)

  // 点击正文中的可查看图片时打开
  useEffect(() => {
    const onClick = (e) => {
      const btn = e.target.closest?.('.lod-doc [data-view]')
      if (!btn) return
      e.preventDefault()
      const all = [...btn.closest('.lod-doc').querySelectorAll('[data-view]')]
      openerRef.current = btn
      setActual(false)
      setView({
        items: all.map((b) => ({ src: b.dataset.view, caption: b.dataset.caption || '' })),
        index: all.indexOf(btn),
      })
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [])

  const close = () => {
    setView(null)
    openerRef.current?.focus()
  }
  const go = (d) => {
    setActual(false)
    setView((v) => (!v || v.items.length < 2 ? v : { ...v, index: (v.index + d + v.items.length) % v.items.length }))
  }

  useEffect(() => {
    if (!view) return
    closeRef.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'Tab') {
        // 焦点留在查看器内
        const f = [...document.querySelectorAll('.lod-viewer button')]
        const i = f.indexOf(document.activeElement)
        if (e.shiftKey && i <= 0) (e.preventDefault(), f.at(-1).focus())
        else if (!e.shiftKey && i === f.length - 1) (e.preventDefault(), f[0].focus())
      }
    }
    document.addEventListener('keydown', onKey)
    const overflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.documentElement.style.overflow = overflow
    }
  }, [!!view])

  if (!view) return null
  const item = view.items[view.index]
  const many = view.items.length > 1
  return createPortal(
    <div className="lod-viewer" role="dialog" aria-modal="true" aria-label={item.caption || '查看图片'}>
      <div className="lod-viewer-bar">
        <span className="lod-viewer-cap">{item.caption}</span>
        {many && (
          <span className="lod-viewer-count">
            {view.index + 1} / {view.items.length}
          </span>
        )}
        <button type="button" className="lod-viewer-btn" aria-pressed={actual} onClick={() => setActual((a) => !a)}>
          {actual ? '适应窗口' : '实际大小'}
        </button>
        <button type="button" className="lod-viewer-btn is-icon" ref={closeRef} onClick={close} aria-label="关闭" data-tip="关闭（Esc）">
          <Icon d={ICON.close} />
        </button>
      </div>
      <div
        className={`lod-viewer-stage${actual ? ' is-actual' : ''}`}
        onClick={(e) => e.target === e.currentTarget && close()}
      >
        <img src={item.src} alt={item.caption} onClick={() => setActual((a) => !a)} />
      </div>
      {many && (
        <>
          <button type="button" className="lod-viewer-nav is-prev" onClick={() => go(-1)} aria-label="上一张" data-tip="上一张（←）">
            <Icon d={ICON.prev} />
          </button>
          <button type="button" className="lod-viewer-nav is-next" onClick={() => go(1)} aria-label="下一张" data-tip="下一张（→）">
            <Icon d={ICON.next} />
          </button>
        </>
      )}
    </div>,
    document.body,
  )
}
