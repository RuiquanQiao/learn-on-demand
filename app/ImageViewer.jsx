// 图片查看器：正文中的原始手稿入口（.lod-scan）与可放大的图片（.lod-zoom）点开后全屏查看。
// 同一节内的所有可查看图片组成一组，左右键或两侧按钮切换；「实际大小」便于看清手写细节。
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { lockScroll } from './Popover.jsx'
import { ui } from './i18n.js'
import { IconClose, IconPrev, IconNext, IconActual, IconFit } from './icons.jsx'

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
    const unlock = lockScroll()
    return () => {
      document.removeEventListener('keydown', onKey)
      unlock()
    }
  }, [!!view])

  if (!view) return null
  const item = view.items[view.index]
  const many = view.items.length > 1
  return createPortal(
    <div className="lod-viewer" role="dialog" aria-modal="true" aria-label={item.caption || ui.viewer.label}>
      <div className="lod-viewer-bar">
        <span className="lod-viewer-cap">{item.caption}</span>
        {many && (
          <span className="lod-viewer-count">
            {view.index + 1} / {view.items.length}
          </span>
        )}
        <button type="button" className="lod-viewer-btn is-icon is-actual-btn" onClick={() => setActual((a) => !a)} aria-label={actual ? ui.viewer.fit : ui.viewer.actual} data-tip={actual ? ui.viewer.fit : ui.viewer.actual}>
          {actual ? <IconFit size="window" /> : <IconActual size="window" />}
        </button>
        <button type="button" className="lod-viewer-btn is-icon" ref={closeRef} onClick={close} aria-label={ui.close} data-tip={ui.viewer.closeTip}>
          <IconClose size="window" />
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
          <button type="button" className="lod-viewer-nav is-prev" onClick={() => go(-1)} aria-label={ui.viewer.prev} data-tip={ui.viewer.prevTip}>
            <IconPrev size="window" />
          </button>
          <button type="button" className="lod-viewer-nav is-next" onClick={() => go(1)} aria-label={ui.viewer.next} data-tip={ui.viewer.nextTip}>
            <IconNext size="window" />
          </button>
        </>
      )}
    </div>,
    document.body,
  )
}
