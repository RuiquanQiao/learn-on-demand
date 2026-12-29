import { useEffect, useRef, useState } from 'react'
import { href } from './route.js'
import { KpDot } from './Progress.jsx'
import { IconCaret } from './icons.jsx'
import { visibleHeadings } from '../lib/outline.mjs'
import { ui } from './i18n.js'

/** 滚动时找出当前正在阅读的小标题。 */
function useActiveHeading(outline) {
  const [active, setActive] = useState(outline[0]?.id || '')
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      let cur = outline[0]?.id || ''
      for (const h of outline) {
        const el = document.getElementById(h.id)
        if (el && el.getBoundingClientRect().top < 120) cur = h.id
      }
      // 滚到底时，最后一个小标题视为当前
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2 && outline.length) cur = outline.at(-1).id
      setActive(cur)
    }
    const on = () => frame || (frame = requestAnimationFrame(update))
    update()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => {
      window.removeEventListener('scroll', on)
      window.removeEventListener('resize', on)
      cancelAnimationFrame(frame)
    }
  }, [outline])
  return active
}

function OutlineList({ route, outline, active, onPick }) {
  return (
    <ol className="lod-outline-list">
      {visibleHeadings(outline, active).map((h) => (
        <li key={h.id} className={`lod-outline-l${h.level}`}>
          <a
            className={`lod-outline-link${h.id === active ? ' is-active' : ''}`}
            href={href(route.path, h.id)}
            onClick={() => {
              // 再次点击同一小标题时 hashchange 不会触发，手动滚动
              if (decodeURIComponent(location.hash) === `#/${route.path}#${h.id}`) document.getElementById(h.id)?.scrollIntoView()
              onPick?.()
            }}
          >
            {h.num && <span className="lod-outline-num">{h.num}</span>}
            <span className="lod-outline-text">{h.text}</span>
            {h.level === 2 && <KpDot route={route.path} id={h.id} />}
          </a>
        </li>
      ))}
    </ol>
  )
}

export function AsideOutline({ route, outline }) {
  const active = useActiveHeading(outline)
  return (
    <aside className="lod-aside" aria-label={ui.section.outline}>
      <p className="lod-aside-title">{ui.section.outline}</p>
      <OutlineList route={route} outline={outline} active={active} />
    </aside>
  )
}

export function OutlineDropdown({ route, outline }) {
  const [open, setOpen] = useState(false)
  const active = useActiveHeading(outline)
  const ref = useRef(null)
  useEffect(() => setOpen(false), [route.path])
  useEffect(() => {
    if (!open) return
    const onDoc = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('click', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div className="lod-outline-dd" ref={ref}>
      <button type="button" className="lod-outline-dd-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {ui.section.outline}
        <IconCaret open={open} />
      </button>
      {open && (
        <div className="lod-outline-dd-panel">
          <a
            className="lod-outline-top"
            href={href(route.path)}
            onClick={(e) => {
              e.preventDefault()
              history.replaceState(null, '', href(route.path))
              window.scrollTo(0, 0)
              setOpen(false)
            }}
          >
            {ui.section.toTop}
          </a>
          <OutlineList route={route} outline={outline} active={active} onPick={() => setOpen(false)} />
        </div>
      )}
    </div>
  )
}
