// 自定义弹出层：菜单与提示气泡。全站不使用浏览器自带的下拉框与 title 提示，统一用这里的组件。
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { IconCheck } from './icons.jsx'

/** 打开覆盖整个窗口的界面时锁住页面滚动，并补上滚动条的宽度；返回解除锁定的函数 */
export function lockScroll() {
  const el = document.documentElement
  el.style.setProperty('--scrollbar', `${innerWidth - document.body.getBoundingClientRect().width}px`)
  el.classList.add('lod-noscroll')
  return () => el.classList.remove('lod-noscroll')
}

/**
 * 打开时：点击别处或按 Esc 关闭；Esc 关闭后焦点回到触发按钮。
 * 多层同时打开时（例如修订记录面板上又打开了状态菜单），Esc 只关闭最上层：
 * 点击别处即关闭的菜单在捕获阶段先处理并标记为已处理，面板等常驻层遇到已处理的 Esc 不再关闭。
 */
export function useDismiss(open, close, ref, { outside = true, returnTo = null } = {}) {
  useEffect(() => {
    if (!open) return
    const onDoc = (e) => outside && ref.current && !ref.current.contains(e.target) && close()
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      close()
      ;(returnTo ? document.querySelector(returnTo) : ref.current?.querySelector('[aria-haspopup], [data-trigger]'))?.focus()
    }
    document.addEventListener('pointerdown', onDoc)
    document.addEventListener('keydown', onKey, outside)
    return () => {
      document.removeEventListener('pointerdown', onDoc)
      document.removeEventListener('keydown', onKey, outside)
    }
  }, [open, close, ref, outside, returnTo])
}

/**
 * 菜单：上下键、Home、End 移动焦点，Enter 或空格选择；打开时焦点落在当前选中项或第一项。
 * 超出屏幕边缘时平移回屏幕内。
 * @param {{ label: string, items: {key: string, label: string, note?: string, tone?: string, checked?: boolean, onSelect: () => void}[], align?: 'left'|'right', className?: string }} props
 */
export function Menu({ label, items, align = 'left', className = '' }) {
  const ref = useRef(null)
  // 打开时量一次位置：超出屏幕左右边缘就平移回屏幕内（只移动一次，不来回切换对齐方式）
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    let dx = 0
    if (r.right > innerWidth - 8) dx = innerWidth - 8 - r.right
    if (r.left + dx < 8) dx = 8 - r.left
    // 用 left 而非 transform：transform 移动后，浏览器仍按原位置计算页面宽度，会出现横向滚动
    if (dx) Object.assign(el.style, { left: `${Math.round(el.offsetLeft + dx)}px`, right: 'auto' })
    // 下方空间不足、上方足够时向上打开
    const above = el.parentNode.getBoundingClientRect().top - 6 - r.height
    if (r.bottom > innerHeight - 8 && above >= 8) el.classList.add('is-up')
    const focus = el.querySelector('[aria-checked="true"]') || el.querySelector('[role^="menuitem"]')
    focus?.focus({ preventScroll: true })
  }, [])
  const onKeyDown = (e) => {
    const all = [...ref.current.querySelectorAll('[role^="menuitem"]')]
    const i = all.indexOf(document.activeElement)
    const go = (j) => (e.preventDefault(), all[(j + all.length) % all.length]?.focus())
    if (e.key === 'ArrowDown') go(i + 1)
    else if (e.key === 'ArrowUp') go(i - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(all.length - 1)
  }
  const radio = items.some((it) => it.checked !== undefined)
  return (
    <div ref={ref} className={`lod-menu is-${align} ${className}`} role="menu" aria-label={label} onKeyDown={onKeyDown}>
      {items.map((it) =>
        it.sep ? (
          <div key={it.key} className="lod-menu-sep" role="separator" />
        ) : (
          <button
            key={it.key}
            type="button"
            role={radio ? 'menuitemradio' : 'menuitem'}
            aria-checked={radio ? Boolean(it.checked) : undefined}
            className={`lod-menu-item${it.tone ? ' is-' + it.tone : ''}`}
            onClick={it.onSelect}
          >
            {it.swatch && <i className={`lod-menu-swatch is-${it.swatch}`} aria-hidden="true" />}
            <span className="lod-menu-text">
              <span className="lod-menu-label">{it.label}</span>
              {it.note && <span className="lod-menu-note">{it.note}</span>}
            </span>
            {radio && it.checked && (
              <span className="lod-menu-check">
                <IconCheck size="note" />
              </span>
            )}
          </button>
        ),
      )}
    </div>
  )
}

/**
 * 提示气泡：给元素加 data-tip="文字"，鼠标悬停或键盘聚焦时在元素上方显示（空间不足时在下方）。
 * 全站只挂一个，取代浏览器自带的 title 提示。
 */
export function TipLayer() {
  const [tip, setTip] = useState(null)
  const ref = useRef(null)
  useEffect(() => {
    let timer = 0
    let target = null
    const show = (e) => {
      const el = e.target.closest?.('[data-tip]')
      // 点击后由脚本移入的焦点（如打开查看器时聚焦关闭按钮）不显示提示；用键盘移入时才显示
      if (e.type === 'focusin' && el && !el.matches(':focus-visible')) return
      const text = el && el.dataset.tip
      if (el === target && text) return
      clearTimeout(timer)
      // 按钮的菜单或面板已打开时不显示提示，以免盖住它；文字末尾的收起按钮照常显示
      target = text && !el.matches('[aria-expanded="true"]:not(.is-inline)') ? el : null
      if (!target) return setTip(null)
      timer = setTimeout(() => setTip({ text, rect: el.getBoundingClientRect() }), e.type === 'focusin' ? 0 : 350)
    }
    const hide = () => {
      clearTimeout(timer)
      target = null
      setTip(null)
    }
    // 滚动时提示跟随元素移动，而不是消失（顶栏按钮不随页面滚动，提示应保持显示）
    const follow = () => target && setTip((t) => t && { ...t, rect: target.getBoundingClientRect() })
    document.addEventListener('pointerover', show)
    document.addEventListener('focusin', show)
    document.addEventListener('focusout', hide)
    document.addEventListener('pointerdown', hide)
    window.addEventListener('scroll', follow, { passive: true, capture: true })
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerover', show)
      document.removeEventListener('focusin', show)
      document.removeEventListener('focusout', hide)
      document.removeEventListener('pointerdown', hide)
      window.removeEventListener('scroll', follow, { capture: true })
    }
  }, [])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !tip) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    const { rect } = tip
    const left = Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2))
    const top = rect.top - h - 8 >= 4 ? rect.top - h - 8 : rect.bottom + 8
    el.style.left = `${left}px`
    el.style.top = `${top}px`
    el.style.visibility = 'visible'
  }, [tip])
  if (!tip) return null
  return (
    <div ref={ref} className="lod-tip" role="tooltip" style={{ visibility: 'hidden' }}>
      {tip.text}
    </div>
  )
}
