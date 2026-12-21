// 修订记录：顶栏的「修订记录」按钮、右侧的修订记录面板、标题下的未读提示，以及正文中的修改标记。
// 标记按 VS Code 的样式：新增的块左侧为绿色竖条，修改的块左侧为斜线填充的竖条，删除的块以红底显示在原位置。
// 默认对比「上次阅读时的版本」：读者打开某节时记下当时的版本号，之后本节被修订，再次打开即标出改动，
// 选择「标为已读」后不再提示。读者也可以在面板中选任一以往版本对比，或不标出修改。
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import content, { pageOf } from './content.js'
import { formerMap, renameRouteKeys } from '../lib/formerly.mjs'
import { useDismiss } from './Popover.jsx'

/* ---------- 状态：当前节的对比设置，顶栏、面板、正文共用 ---------- */
const SEEN = 'lod-seen'
// 课程改名或合并后，已读版本按旧课程名的路由记录的，改到新课程名下并写回（见 lib/formerly.mjs）
const FORMER = formerMap(content.courses)
function readSeen() {
  try {
    const seen = JSON.parse(localStorage.getItem(SEEN) || '{}') || {}
    const renamed = renameRouteKeys(seen, FORMER)
    if (renamed) localStorage.setItem(SEEN, JSON.stringify(renamed))
    return renamed || seen
  } catch {
    return {}
  }
}
function markSeen(route, h) {
  try {
    localStorage.setItem(SEEN, JSON.stringify({ ...readSeen(), [route]: h }))
  } catch {
    // 存储被禁用时不记录
  }
}

/** 进入某节时决定默认对比的版本；首次打开或没有新修订时记下当前版本 */
function init(route) {
  const page = pageOf(route)
  const rev = page?.rev
  // 课程内容尚未加载时不记作「没有修订」，加载完成后重新判断（见 snapshot）
  if (!rev) return { route, rev: null, loaded: !!page }
  const seen = readSeen()[route]
  if (seen && seen !== rev.h && rev.versions.some((v) => v.h === seen))
    return { route, rev, base: seen, mode: 'mark', unread: true, lastRead: seen, open: false }
  markSeen(route, rev.h)
  return rev.versions.length ? { route, rev, base: '', mode: 'mark', unread: false, lastRead: null, open: false } : { route, rev: null, loaded: true }
}

let cur = { route: undefined, rev: null }
const listeners = new Set()
const emit = () => listeners.forEach((f) => f())
const subscribe = (f) => (listeners.add(f), () => listeners.delete(f))
function snapshot(route) {
  if (cur.route !== route || (route && !cur.loaded && !cur.rev && pageOf(route))) cur = init(route)
  return cur
}
function update(patch) {
  cur = { ...cur, ...patch }
  emit()
}
/** route 为当前节的路由；不在节页面时传 null */
export const useRevisions = (route) => useSyncExternalStore(subscribe, () => snapshot(route))

const total = (v) => v.added.length + v.modified.length + v.deleted.reduce((n, d) => n + d.old.length, 0)
const pad = (n) => String(n).padStart(2, '0')
function formatTime(iso) {
  const d = new Date(iso)
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
function markRead(s) {
  markSeen(s.route, s.rev.h)
  update({ unread: false, base: '' })
}

/* ---------- 顶栏按钮 ---------- */
export function RevisionButton({ route }) {
  const s = useRevisions(route)
  if (!s.rev) return null
  return (
    <button
      type="button"
      className={`lod-top-btn lod-rev-btn-top${s.unread ? ' has-dot' : ''}`}
      aria-expanded={s.open}
      aria-controls="lod-rev-panel"
      data-tip-narrow="修订记录"
      onClick={() => update({ open: !s.open })}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </svg>
      <span className="lod-top-btn-text">修订记录</span>
      {s.unread && <span className="lod-dot" aria-label="有未读修订" />}
    </button>
  )
}

/* ---------- 右侧面板 ---------- */
export function RevisionPanel({ route }) {
  const s = useRevisions(route)
  const ref = useRef(null)
  const close = useCallback(() => update({ open: false }), [])
  // 面板打开时可继续阅读正文，点击别处不关闭；按 Esc 或「关闭」关闭
  useDismiss(Boolean(s.open), close, ref, { outside: false, returnTo: '.lod-rev-btn-top' })
  useEffect(() => {
    if (s.open) ref.current?.querySelector('.lod-rev-item[aria-pressed="true"]')?.focus({ preventScroll: true })
  }, [s.open])
  if (!s.rev || !s.open) return null
  const v = s.rev.versions.find((x) => x.h === s.base)
  const choose = (h) => update({ base: h })
  return (
    <aside id="lod-rev-panel" className="lod-rev-panel" ref={ref} aria-label="修订记录">
      <div className="lod-panel-head">
        <span>修订记录</span>
        <button type="button" className="lod-panel-close" onClick={close}>
          关闭
        </button>
      </div>
      <p className="lod-rev-intro">选择一个以往版本，正文中将标出此后的修改。</p>
      <div className="lod-rev-list" role="group" aria-label="对比版本">
        <button type="button" className="lod-rev-item" aria-pressed={!s.base} onClick={() => choose('')}>
          <span className="lod-rev-item-title">不标出修改</span>
          <span className="lod-rev-item-note">正文按当前版本显示</span>
        </button>
        {s.rev.versions.map((x) => {
          const counts = [
            ['新增', x.added.length],
            ['修改', x.modified.length],
            ['删除', x.deleted.reduce((n, d) => n + d.old.length, 0)],
          ].filter((c) => c[1] > 0)
          return (
            <button key={x.h} type="button" className="lod-rev-item" data-h={x.h} aria-pressed={s.base === x.h} onClick={() => choose(x.h)}>
              <span className="lod-rev-item-title">
                {formatTime(x.date)}
                {x.h === s.lastRead && <span className="lod-rev-badge">上次阅读时</span>}
              </span>
              <span className="lod-rev-item-note">此后{counts.map(([l, n]) => `${l} ${n} 处`).join('，')}</span>
            </button>
          )
        })}
      </div>
      {v && v.modified.length > 0 && (
        <div className="lod-rev-mode" role="group" aria-label="修改的显示方式">
          <button type="button" aria-pressed={s.mode === 'mark'} onClick={() => update({ mode: 'mark' })}>
            只标出修改
          </button>
          <button type="button" aria-pressed={s.mode === 'old'} onClick={() => update({ mode: 'old' })}>
            同时显示原文
          </button>
        </div>
      )}
      {v && (
        <p className="lod-rev-legend" aria-hidden="true">
          <span><i className="lod-rev-swatch is-add" />新增</span>
          <span><i className="lod-rev-swatch is-mod" />修改</span>
          <span><i className="lod-rev-swatch is-del" />删除或修改前的原文</span>
        </p>
      )}
      {s.unread && (
        <button type="button" className="lod-btn is-primary lod-rev-read" onClick={() => markRead(s)}>
          标为已读
        </button>
      )}
    </aside>
  )
}

/* ---------- 标题下的未读提示：只在上次阅读后有修订时出现 ---------- */
export function RevisionNotice({ route }) {
  const s = useRevisions(route)
  if (!s.rev || !s.unread) return null
  const v = s.rev.versions.find((x) => x.h === s.lastRead)
  return (
    <p className="lod-rev-notice" role="status">
      <span>
        本节自上次阅读后有 {total(v)} 处修改{s.base === s.lastRead ? '，已在正文中标出' : ''}。
      </span>
      <button type="button" className="lod-link-btn" onClick={() => update({ open: true })}>
        查看修订记录
      </button>
      <button type="button" className="lod-link-btn" onClick={() => markRead(s)}>
        标为已读
      </button>
    </p>
  )
}

/* ---------- 正文中的修改标记 ---------- */
const isSlot = (e) => e.classList.contains('lod-kp-rail')
const isSec = (e) => e.classList.contains('lod-kp-sec')

/** 正文的块：知识点外层的 section 展开为其中的块，不含状态按钮的位置与插入的旧内容 */
function blocksOf(doc) {
  return [...doc.children].flatMap((e) => (isSec(e) ? [...e.children] : [e])).filter((e) => !isSlot(e) && !e.classList.contains('lod-rev-old'))
}

function oldBlock(html, kind) {
  const el = document.createElement('div')
  el.className = `lod-rev-old is-${kind}`
  el.setAttribute('role', 'note')
  el.setAttribute('aria-label', kind === 'del' ? '已删除的内容' : '修改前的原文')
  el.innerHTML = html
  return el
}

/** 删除的内容放回原位置：不以小标题开头的，归入上一个知识点的末尾 */
function insertDeleted(doc, blocks, at, el, startsWithHeading) {
  const intoEnd = (sec) => sec.append(el)
  const ref = blocks[at]
  if (!ref) {
    const sec = blocks.at(-1)?.closest('.lod-kp-sec')
    return sec ? intoEnd(sec) : doc.append(el)
  }
  const sec = ref.parentNode
  // 知识点的第一个块是小标题（其前是状态按钮的位置）
  if (!isSec(sec) || ref !== sec.querySelector(':scope > :not(.lod-kp-rail)')) return sec.insertBefore(el, ref)
  // 位于两个知识点之间：以小标题开头的放在下一个知识点之前，其余放进上一个知识点的末尾
  const prev = sec.previousElementSibling
  if (!startsWithHeading && prev && isSec(prev)) return intoEnd(prev)
  sec.parentNode.insertBefore(el, sec)
}

export function RevisionMarks({ route, docRef, html }) {
  const s = useRevisions(route)
  const v = s.rev?.versions.find((x) => x.h === s.base)
  const showOld = s.mode === 'old'
  // 用 useEffect 而非 useLayoutEffect：首次渲染时正文的 ref 在本组件的 layout effect 之后才赋值
  useEffect(() => {
    const doc = docRef.current
    if (!doc || !v) return
    const blocks = blocksOf(doc)
    const inserted = []
    const marked = []
    const mark = (el, cls) => el && (el.classList.add(cls), marked.push([el, cls]))
    v.added.forEach((i) => mark(blocks[i], 'lod-rev-add'))
    for (const { i, old } of v.modified) {
      mark(blocks[i], 'lod-rev-mod')
      if (showOld && blocks[i]) inserted.push(blocks[i].insertAdjacentElement('beforebegin', oldBlock(old, 'was')))
    }
    for (const { at, old } of v.deleted) {
      const el = oldBlock(old.join(''), 'del')
      insertDeleted(doc, blocks, at, el, /^<h2\b/.test(old[0]))
      inserted.push(el)
    }
    return () => {
      inserted.forEach((e) => e.remove())
      marked.forEach(([e, c]) => e.classList.remove(c))
    }
  }, [v, showOld, html, docRef])
  return null
}
