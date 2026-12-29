// 知识点学习状态的界面：知识点左侧（或副栏）的状态按钮、学会时的提示、继续学习入口、学习概况页。
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Menu, useDismiss } from './Popover.jsx'
import { createPortal } from 'react-dom'
import content from 'virtual:lod-content'
import { href } from './route.js'
import { ui } from './i18n.js'
import { CourseCover, LevelBar, LevelLegend, LevelText } from './Levels.jsx'
import { QuestionItem } from './Footprint.jsx'
import { ICON_SIZE, IconCaret, IconExport, IconImport, IconArrow } from './icons.jsx'
import { questionTracks } from '../lib/footprint.mjs'
import { useProgress, setPointStatus, exportProgress, importProgress } from './progress-store.js'
import {
  POINT_STATUSES,
  statusOf,
  allPoints,
  countStatuses,
  continueTarget,
  learnedOn,
  dailyCounts,
  dayKey,
  setStatus as withStatus,
  pointKey,
} from '../lib/progress.mjs'

export const POINTS = allPoints(content.courses)
const keyOf = (route, id) => pointKey(route.split('/')[0], id)

/* ---------- 学会时的提示 ---------- */
let toastState = null
const toastListeners = new Set()
export function showToast(t) {
  toastState = { ...t, id: Date.now() }
  toastListeners.forEach((f) => f())
}
const subscribeToast = (f) => (toastListeners.add(f), () => toastListeners.delete(f))

export function Toaster() {
  const toast = useSyncExternalStore(subscribeToast, () => toastState)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!toast) return
    setVisible(true)
    const t = setTimeout(() => setVisible(false), 3200)
    return () => clearTimeout(t)
  }, [toast])
  if (!toast || !visible) return null
  return (
    <div className="lod-toast" role="status" key={toast.id}>
      <svg className="lod-toast-check" width={ICON_SIZE.toast} height={ICON_SIZE.toast} viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="13" />
        <path d="M8 14.5l4 4 8-9" />
      </svg>
      <span>
        <span className="lod-toast-title">{toast.title}</span>
        {toast.detail && <span className="lod-toast-detail">{toast.detail}</span>}
      </span>
    </div>
  )
}

/* ---------- 节内：小标题上的状态标签与菜单，知识点末尾的「标为已学会」 ---------- */
/** 设定一个知识点的状态；标为已学会时给出反馈：今日累计，以及本节是否全部学会 */
function useChoose(route, point, sectionPoints) {
  const progress = useProgress()
  const key = keyOf(route, point.id)
  const status = statusOf(progress, key)
  const choose = (next) => {
    setPointStatus(key, next)
    if (next !== 'learned' || status === 'learned') return
    const after = withStatus(progress, key, 'learned')
    const today = learnedOn(after, dayKey(new Date())).length
    const allDone = sectionPoints.every((p) => statusOf(after, keyOf(route, p.id)) === 'learned')
    showToast({
      title: ui.toast.learned(point.num, point.text),
      detail: (allDone && sectionPoints.length > 1 ? ui.toast.sectionDone(sectionPoints.length) : '') + ui.toast.today(today),
    })
  }
  return [status, choose]
}

const SWATCH = { learning: 'learning', learned: 'learned', shelved: 'shelved' }

/**
 * 知识点的状态按钮：点击后在菜单中选择学习中、已学会、暂时搁置或清除状态。
 * view：label 为圆点加文字；icon 为只有圆点的圆形按钮（提示气泡显示文字）；bar 为副栏中的按钮，带小标题编号。
 */
function KpButton({ route, point, sectionPoints, view }) {
  const [status, choose] = useChoose(route, point, sectionPoints)
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(open, close, ref)
  // 打开菜单时，给这个知识点加一层浅底色，标明菜单作用于哪一段
  useEffect(() => {
    const sec = document.querySelector(`.lod-kp-sec[data-kp="${CSS.escape(point.id)}"]`)
    sec?.classList.toggle('is-menu-open', open)
    return () => sec?.classList.remove('is-menu-open')
  }, [open, point.id])
  const pick = (s) => () => {
    setOpen(false)
    choose(s)
    ref.current?.querySelector('[aria-haspopup]')?.focus()
  }
  const items = [
    ...POINT_STATUSES.map((s) => ({ key: s, label: ui.status[s], swatch: SWATCH[s], checked: status === s, onSelect: pick(s) })),
    ...(status ? [{ key: 'sep', sep: true }, { key: 'clear', label: ui.status.clear, tone: 'muted', checked: false, onSelect: pick(null) }] : []),
  ]
  const label = status ? ui.status[status] : ui.status.mark
  return (
    <span className={`lod-kp-chip-wrap is-${view}`} ref={ref}>
      <button
        type="button"
        className={`lod-kp-chip is-${status || 'none'}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ui.status.ofIs(point.num, ui.status[status || 'none'])}
        data-tip={view === 'icon' ? point.num + ui.gap + label : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <i className="lod-kp-chip-dot" aria-hidden="true" />
        {view === 'bar' && <span className="lod-kp-chip-num">{point.num}</span>}
        {view !== 'icon' && <span className="lod-kp-chip-text">{label}</span>}
        {view !== 'icon' && <IconCaret />}
      </button>
      {open && <Menu label={ui.status.of(point.num)} items={items} />}
    </span>
  )
}

/* 状态按钮的位置取决于正文左侧的实际空白（随窗口宽度、侧栏、字号变化）：
   够放「圆点 + 文字」用 label，够放圆形按钮用 icon，都不够时放进顶部副栏（bar），显示当前读到的知识点。 */
const GAP = 22 // 按钮右边缘与正文左边缘的距离，让出修订标记的竖条
const LABEL_W = 104
const ICON_W = 28
function gutterOf(doc) {
  const side = document.querySelector('.lod-sidebar')
  const s = side && getComputedStyle(side)
  const left = s && s.position !== 'fixed' && s.display !== 'none' ? side.getBoundingClientRect().right : 0
  return doc.getBoundingClientRect().left - left
}
function modeOf(doc) {
  const g = gutterOf(doc)
  return g >= GAP + LABEL_W + 8 ? 'label' : g >= GAP + ICON_W + 2 ? 'icon' : 'bar'
}

/** 副栏读到的位置：副栏下沿往下一点 */
function currentSection(doc) {
  const bar = document.querySelector('.lod-subbar')
  const top = bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().bottom : document.querySelector('.lod-top').getBoundingClientRect().bottom
  const line = top + 12
  const secs = [...doc.querySelectorAll('.lod-kp-sec')]
  // 读到的知识点：跨过读到位置的那一个；还在引言部分时，取屏幕上出现的第一个知识点
  const cur = secs.find((sec) => {
    const r = sec.getBoundingClientRect()
    return r.top <= line && r.bottom > line
  }) || secs.find((sec) => {
    const r = sec.getBoundingClientRect()
    return r.top > line && r.top < innerHeight
  })
  return cur?.dataset.kp ?? null
}

/** 把状态按钮放进每个知识点左侧（或副栏），并在知识点外层标出状态 */
export function KnowledgePoints({ route, section, docRef, html }) {
  const progress = useProgress()
  const [rails, setRails] = useState([])
  const [mode, setMode] = useState('label')
  const [current, setCurrent] = useState(null)
  const [barSlot, setBarSlot] = useState(null)
  useLayoutEffect(() => {
    const doc = docRef.current
    setRails(doc ? [...doc.querySelectorAll('.lod-kp-rail')] : [])
    setBarSlot(document.getElementById('lod-subbar-kp'))
  }, [html, docRef])

  // 测量正文左侧空白，决定按钮的形式；窗口大小、字号、侧栏变化时重新测量
  useLayoutEffect(() => {
    const doc = docRef.current
    if (!doc || !rails.length) return
    const measure = () => setMode(modeOf(doc))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(doc)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [rails, docRef])
  useEffect(() => {
    const el = document.documentElement
    if (!rails.length) return
    el.dataset.kpMode = mode
    return () => delete el.dataset.kpMode
  }, [mode, rails])

  // 副栏模式：跟随滚动找出当前读到的知识点
  useEffect(() => {
    const doc = docRef.current
    if (mode !== 'bar' || !doc) return
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setCurrent(currentSection(doc)))
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [mode, html, docRef])

  useEffect(() => {
    const doc = docRef.current
    if (!doc) return
    for (const sec of doc.querySelectorAll('.lod-kp-sec')) {
      const s = statusOf(progress, keyOf(route, sec.dataset.kp))
      if (s) sec.dataset.state = s
      else delete sec.dataset.state
    }
  }, [progress, route, html, docRef])

  const find = (id) => section.points.find((p) => p.id === id)
  if (mode === 'bar') {
    const point = current && find(current)
    return point && barSlot
      ? createPortal(<KpButton key={point.id} route={route} point={point} sectionPoints={section.points} view="bar" />, barSlot)
      : null
  }
  return rails.map((el) => {
    const point = find(el.dataset.kp)
    return point ? createPortal(<KpButton route={route} point={point} sectionPoints={section.points} view={mode} />, el, point.id) : null
  })
}

/** 本节目录中小标题前的状态点 */
export function KpDot({ route, id }) {
  const progress = useProgress()
  const s = statusOf(progress, keyOf(route, id))
  return <span className={`lod-kp-dot${s ? ' is-' + s : ''}`} role="img" aria-label={ui.status[s || 'none']} />
}

/** 某节已学会的知识点数 */
export function useSectionLearned(route, section) {
  const progress = useProgress()
  return section.points.filter((p) => statusOf(progress, keyOf(route, p.id)) === 'learned').length
}


/* ---------- 继续学习 ---------- */
export function ContinueCard() {
  const progress = useProgress()
  if (!POINTS.length) return null
  const target = continueTarget(POINTS, progress)
  const today = learnedOn(progress, dayKey(new Date())).length
  if (!target)
    return (
      <div className="lod-continue is-done">
        <span className="lod-continue-label">{ui.continue.label}</span>
        <span className="lod-continue-title">{ui.continue.done}</span>
        <span className="lod-continue-meta">{ui.continue.doneHint + ui.toast.today(today)}</span>
      </div>
    )
  const { point, reason } = target
  const course = content.courses.find((c) => c.slug === point.course)
  return (
    <a className="lod-continue" href={href(point.route, point.id)} style={{ '--course': course.color }}>
      <CourseCover course={course} grid={false} mark className="lod-continue-cover" />
      <span className="lod-continue-text">
        <span className="lod-continue-label">{ui.continue.label}</span>
        <span className="lod-continue-title">
          <span className="lod-continue-num">{point.num}</span>
          {point.text}
        </span>
        <span className="lod-continue-meta">
          {(reason === 'learning' ? ui.continue.learning : ui.continue.next)(point.courseTitle) + (today > 0 ? ui.toast.today(today) : '')}
        </span>
      </span>
      <span className="lod-continue-go" aria-hidden="true">
        <IconArrow />
      </span>
    </a>
  )
}

/* ---------- 学习概况页 ---------- */
function PointList({ items }) {
  return (
    <ol className="lod-pl">
      {items.map((p) => (
        <li key={p.key}>
          <a href={href(p.route, p.id)}>
            <span className="lod-pl-num">{p.num}</span>
            <span className="lod-pl-text">{p.text}</span>
          </a>
          <span className="lod-pl-course">{p.courseTitle}</span>
        </li>
      ))}
    </ol>
  )
}

function DailyChart({ days }) {
  const max = Math.max(1, ...days.map((d) => d.n))
  const W = 600
  const H = 110
  const gap = 4
  const bw = (W - gap * (days.length - 1)) / days.length
  const total = days.reduce((n, d) => n + d.n, 0)
  // 图形按宽度拉伸，文字放在 SVG 之外，窄屏时字号不随之缩小
  return (
    <figure className="lod-chart">
      <figcaption className="lod-chart-cap">
        {ui.progress.chartSum(total, days.some((d) => d.n) ? max : 0)}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={ui.progress.chartLabel(days.length, total)}>
        {days.map((d, i) => {
          const h = d.n ? Math.max(4, (d.n / max) * (H - 6)) : 0
          const x = i * (bw + gap)
          return (
            <g key={d.day} data-tip={ui.progress.chartDay(d.day, d.n)}>
              <rect x={x} y={0} width={bw} height={H} className="lod-chart-hit" />
              {d.n > 0 && <rect x={x} y={H - h} width={bw} height={h} className={i === days.length - 1 ? 'lod-chart-bar is-today' : 'lod-chart-bar'} />}
            </g>
          )
        })}
      </svg>
      <div className="lod-chart-ticks">
        <span>{ui.md(days[0].day)}</span>
        <span>{ui.today}</span>
      </div>
    </figure>
  )
}

/** 待解决的提问：最早的三个，完整列表在学习足迹页 */
function OpenQuestions({ progress }) {
  const today = dayKey(new Date())
  const open = useMemo(() => questionTracks(content.courses, progress, today, content.questions), [progress, today]).filter((t) => t.status !== 'resolved')
  if (!open.length) return null
  return (
    <section className="lod-psec">
      <div className="lod-psec-head">
        <h2>{ui.progress.openQuestions}</h2>
        <a className="lod-psec-more" href="#/footprint">
          {open.length > 3 ? ui.progress.all(open.length) : ui.nav.footprint}
          <IconArrow size="note" />
        </a>
      </div>
      <ol className="lod-qt-list is-compact">
        {open.slice(0, 3).map((t) => (
          <QuestionItem key={t.key} t={t} compact />
        ))}
      </ol>
    </section>
  )
}

export function ProgressPage() {
  const progress = useProgress()
  const fileRef = useRef(null)
  const [message, setMessage] = useState(null)
  const today = learnedOn(progress, dayKey(new Date())).length
  const all = countStatuses(POINTS, progress)
  const byStatus = (s) =>
    POINTS.filter((p) => statusOf(progress, p.key) === s).sort((a, b) => progress.points[b.key].t.localeCompare(progress.points[a.key].t))
  const learning = byStatus('learning')
  const shelved = byStatus('shelved')
  const days = dailyCounts(progress, 30)

  const onImport = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      const merged = await importProgress(file)
      setMessage({ ok: true, text: ui.progress.imported(Object.keys(merged.points).length) })
    } catch (err) {
      setMessage({ ok: false, text: ui.progress.importFailed(ui.progress.errors[err.code]?.(err.key) || err.message) })
    }
  }

  return (
    <div className="lod-page lod-index lod-progress">
      <header className="lod-page-head">
        <h1>{ui.nav.progress}</h1>
        <p className="lod-page-sub">{ui.progress.sub}</p>
      </header>

      <section className="lod-stats" aria-label={ui.progress.stats}>
        <div className="lod-stat is-main">
          <span className="lod-stat-num">{today}</span>
          <span className="lod-stat-label">{ui.progress.statToday}</span>
        </div>
        <div className="lod-stat">
          <span className="lod-stat-num">{all.learned}</span>
          <span className="lod-stat-label">{ui.progress.statLearned}</span>
        </div>
        <div className="lod-stat">
          <span className="lod-stat-num">{all.learning}</span>
          <span className="lod-stat-label">{ui.progress.statLearning}</span>
        </div>
      </section>

      <ContinueCard />

      <OpenQuestions progress={progress} />

      <section className="lod-psec">
        <h2>{ui.progress.daily}</h2>
        <DailyChart days={days} />
      </section>

      <section className="lod-psec">
        <h2>{ui.progress.learning}</h2>
        {learning.length ? <PointList items={learning} /> : <p className="lod-muted">{ui.progress.learningEmpty}</p>}
      </section>

      <section className="lod-psec">
        <h2>{ui.progress.perCourse}</h2>
        <p className="lod-cp-legend">
          <LevelLegend />
        </p>
        <ul className="lod-cp">
          {content.courses.map((c) => {
            return (
              <li key={c.slug} style={{ '--course': c.color }}>
                <a href={href(c.slug)}>{c.title}</a>
                <LevelBar course={c} />
                <span className="lod-cp-num">
                  <LevelText course={c} />
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      {shelved.length > 0 && (
        <section className="lod-psec">
          <h2>{ui.progress.shelved}</h2>
          <PointList items={shelved} />
        </section>
      )}

      <section className="lod-psec">
        <h2>{ui.progress.backup}</h2>
        <p className="lod-muted">{ui.progress.backupHint}</p>
        <div className="lod-backup">
          <button type="button" className="lod-btn" onClick={exportProgress}>
            <IconExport size="text" />
            {ui.progress.export}
          </button>
          <button type="button" className="lod-btn" onClick={() => fileRef.current.click()}>
            <IconImport size="text" />
            {ui.progress.import}
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onImport} />
        </div>
        {message && (
          <p className={message.ok ? 'lod-msg' : 'lod-msg is-error'} role="status">
            {message.text}
          </p>
        )}
      </section>
    </div>
  )
}
