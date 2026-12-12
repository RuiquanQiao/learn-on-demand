// 学习足迹（#/footprint）：提问追踪 + 版图回放 + 学习日志。
// 三个层次与全站的三级亮度一致：新增（涉猎，最暗）→ 编写（深入，较亮）→ 学会（最亮）。
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import content from 'virtual:lod-content'
import { href } from './route.js'
import { useProgress, setPointStatus } from './progress-store.js'
import { dayKey } from '../lib/progress.mjs'
import { journal, snapshot, dayRange, totals, courseStart, courseStartAt, replayFrames, endOfDay, questionTracks } from '../lib/footprint.mjs'
import { IconChevron } from './icons.jsx'
import { Menu, useDismiss } from './Popover.jsx'

const WEEK = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']
const md = (day) => `${Number(day.slice(5, 7))} 月 ${Number(day.slice(8))} 日`
const weekday = (day) => WEEK[new Date(`${day}T12:00:00`).getDay()]
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------- 版图：某天结束时每门课程、每一节的状态 ---------- */
function CourseMap({ course, snap, t }) {
  const absent = courseStartAt(course) > t
  return (
    <li className={`lod-fp-course${absent ? ' is-absent' : ''}`} style={{ '--course': course.color }}>
      <a className="lod-fp-cname" href={href(course.slug)} tabIndex={absent ? -1 : undefined}>
        {course.title}
      </a>
      <span className="lod-fp-grid" aria-hidden="true">
        {course.chapters.map((ch) => (
          <span key={ch.slug} className="lod-fp-col">
            {ch.sections.map((s) => {
              const st = snap.get(`${course.slug}/${ch.slug}/${s.slug}`)
              return <span key={s.slug} className={`lod-fp-cell is-${st.level}`} style={st.level === 'written' ? { '--f': st.f } : undefined} />
            })}
          </span>
        ))}
      </span>
    </li>
  )
}

/** 每天的活动量：新增、编写、学会三层，供时间轴上的小柱使用 */
function activity(days, entries) {
  const by = new Map(entries.map((e) => [e.day, e]))
  return days.map((d) => {
    const e = by.get(d)
    return { day: d, added: e?.addedCount || 0, written: e?.writtenCount || 0, learned: (e?.learned.length || 0) + (e?.known.length || 0) }
  })
}

/* ---------- 时间轴：自绘滑块，可拖动、点击、用方向键逐日移动 ---------- */
function Timeline({ days, index, pos = index, onChange, acts }) {
  const trackRef = useRef(null)
  const max = Math.max(1, ...acts.map((a) => Math.max(a.added, a.written, a.learned)))
  // 柱高按平方根缩放：一天新增几百节时，学会几个知识点的柱子仍然看得见
  const h = (n) => (n ? Math.max(3, Math.sqrt(n / max) * 100) : 0)
  const pick = (clientX) => {
    const r = trackRef.current.getBoundingClientRect()
    const i = Math.round(((clientX - r.left) / r.width) * days.length - 0.5)
    onChange(Math.min(days.length - 1, Math.max(0, i)))
  }
  const onKey = (e) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -7, PageUp: 7 }[e.key]
    if (step) onChange(Math.min(days.length - 1, Math.max(0, index + step)))
    else if (e.key === 'Home') onChange(0)
    else if (e.key === 'End') onChange(days.length - 1)
    else return
    e.preventDefault()
  }
  return (
    <div
      className="lod-fp-track"
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label="查看日期"
      aria-valuemin={0}
      aria-valuemax={days.length - 1}
      aria-valuenow={index}
      aria-valuetext={`${md(days[index])} ${weekday(days[index])}`}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        pick(e.clientX)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e.clientX)
      }}
    >
      {acts.map((a, i) => (
        <span key={a.day} className={`lod-fp-day${i === index ? ' is-current' : ''}${i > pos ? ' is-future' : ''}`}>
          <span className="lod-fp-bars">
            <i className="is-added" style={{ height: `${h(a.added)}%` }} />
            <i className="is-written" style={{ height: `${h(a.written)}%` }} />
            <i className="is-learned" style={{ height: `${h(a.learned)}%` }} />
          </span>
        </span>
      ))}
      <span className="lod-fp-thumb" style={{ left: `${((pos + 0.5) / days.length) * 100}%` }} aria-hidden="true" />
    </div>
  )
}

const IconPlay = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" />
  </svg>
)
const IconPause = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" fill="currentColor" />
  </svg>
)

function stateText(snap) {
  let seen = 0
  let written = 0
  let learned = 0
  for (const s of snap.values()) {
    if (s.level === 'absent') continue
    seen += 1
    if (s.written) written += 1
    if (s.level === 'learned') learned += 1
  }
  return { seen, written, learned }
}

function MapPanel({ entries, progress, today }) {
  const days = useMemo(() => dayRange(content.courses, progress, today), [progress, today])
  const [index, setIndex] = useState(days.length - 1)
  // 回放按实际发生的时刻逐帧播放（新增、编写、学会的时刻，按 10 分钟归并），
  // 只有几天的记录时也能看到版图一点点长出来；拖动或按键时按天查看。
  const [frame, setFrame] = useState(null)
  const frames = useMemo(() => (frame == null ? null : replayFrames(content.courses, progress)), [frame == null, progress])
  const playing = frame != null
  const i = Math.min(index, days.length - 1)
  const t = playing ? frames[frame] : endOfDay(days[i])
  const day = playing ? dayKey(new Date(t)) : days[i]
  const di = playing ? Math.max(0, days.indexOf(day)) : i
  const pos = playing ? di + Math.min(1, (t - new Date(`${day}T00:00`).getTime()) / 864e5) - 0.5 : i
  const snap = useMemo(() => snapshot(content.courses, progress, t, today), [progress, t, today])
  const acts = useMemo(() => activity(days, entries), [days, entries])
  const courses = content.courses.filter((c) => courseStart(c, today))
  const started = courses.filter((c) => courseStartAt(c) <= t).length
  const s = stateText(snap)

  useEffect(() => {
    if (!playing) return
    if (frame >= frames.length - 1) {
      setIndex(days.length - 1)
      setFrame(null)
      return
    }
    // 整段回放约 8 秒
    const id = setTimeout(() => setFrame(frame + 1), Math.min(650, Math.max(60, 8000 / frames.length)))
    return () => clearTimeout(id)
  }, [playing, frame, frames, days.length])

  const play = () => {
    if (playing) {
      setIndex(di)
      return setFrame(null)
    }
    if (reduceMotion()) return setIndex(days.length - 1)
    setFrame(0)
  }
  const hm = (ms) => {
    const d = new Date(ms)
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  }

  return (
    <section className="lod-fp-map" aria-label="学习版图">
      <p className="lod-fp-state" aria-live="polite">
        <span className="lod-fp-date">
          {md(day)}
          <span className="lod-fp-week">{playing ? hm(t) : day === today ? '今天' : weekday(day)}</span>
        </span>
        <span className="lod-fp-state-text">
          涉猎 {started} 门课程、{s.seen} 节；已编写 {s.written} 节；已学会或已掌握 {s.learned} 节
        </span>
      </p>
      <ul className="lod-fp-courses">
        {courses.map((c) => (
          <CourseMap key={c.slug} course={c} snap={snap} t={t} />
        ))}
      </ul>
      <div className="lod-fp-controls">
        <button type="button" className="lod-btn lod-fp-play" onClick={play} aria-pressed={playing}>
          {playing ? <IconPause /> : <IconPlay />}
          {playing ? '暂停' : '回放'}
        </button>
        <div className="lod-fp-scale">
          <Timeline
            days={days}
            index={di}
            pos={pos}
            acts={acts}
            onChange={(n) => {
              setFrame(null)
              setIndex(n)
            }}
          />
          <div className="lod-fp-ends">
            <span>{md(days[0])}</span>
            <span>今天</span>
          </div>
        </div>
      </div>
      <p className="lod-fp-legend">
        <span>
          <i className="is-none" />
          新增，尚未编写
        </span>
        <span>
          <i className="is-written" />
          已编写
        </span>
        <span>
          <i className="is-learned" />
          已学会或已掌握
        </span>
      </p>
    </section>
  )
}

/* ---------- 提问追踪 ---------- */
const QSTATE = { open: '未开始', learning: '学习中', resolved: '已解决', shelved: '暂时搁置' }
// 状态按钮沿用知识点状态按钮的外观（lod-kp-chip）：已解决与已学会同色
const QCHIP = { open: 'none', learning: 'learning', resolved: 'learned', shelved: 'shelved' }

function PlaceState({ p }) {
  if (p.role === 'summary') return <span className={`lod-qt-frac${p.done ? ' is-done' : ''}`}>{p.done ? '已学会' : `已学会 ${p.learned}/${p.total}`}</span>
  if (p.section.status !== 'written') return <span className="lod-qt-frac">{p.done ? '已掌握' : '未编写'}</span>
  return <span className={`lod-qt-frac${p.done ? ' is-done' : ''}`}>{p.done ? '已学会' : `已学会 ${p.learned}/${p.total}`}</span>
}

/**
 * 提问的状态按钮：与知识点的状态按钮相同，一个按钮显示当前状态，点开在菜单中更改。
 * 未手动标记时状态按学习进度自动判断（未开始、学习中、全部学会即已解决）；手动可标为已解决或暂时搁置，也可改回按学习进度判断。
 */
function QuestionStatus({ t }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(open, close, ref)
  const pick = (s) => () => {
    setOpen(false)
    setPointStatus(t.key, s)
    ref.current?.querySelector('[aria-haspopup]')?.focus()
  }
  const items = [
    { key: 'resolved', label: '已解决', swatch: 'learned', checked: t.status === 'resolved', onSelect: pick('resolved') },
    { key: 'shelved', label: '暂时搁置', swatch: 'shelved', checked: t.status === 'shelved', onSelect: pick('shelved') },
    ...(t.manual ? [{ key: 'sep', sep: true }, { key: 'auto', label: '按学习进度判断', tone: 'muted', checked: false, onSelect: pick(null) }] : []),
  ]
  const chip = QCHIP[t.status]
  return (
    <span className="lod-kp-chip-wrap is-label lod-qt-status" ref={ref}>
      <button
        type="button"
        className={`lod-kp-chip is-${chip}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`提问的状态：${QSTATE[t.status]}`}
        onClick={() => setOpen((o) => !o)}
      >
        <i className="lod-kp-chip-dot" aria-hidden="true" />
        <span className="lod-kp-chip-text">{QSTATE[t.status]}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M2 3.5l3 3 3-3" />
        </svg>
      </button>
      {open && <Menu label="提问的状态" items={items} />}
    </span>
  )
}

const ROLE_LABELS = { summary: '综合解答', prerequisite: '前置知识', answer: '解答' }

/** 提问的学习路径：各节（与问题页）按学习顺序排列，带作用、所属课程（分属多门课程时）与学习进度 */
export function QuestionPath({ places, label }) {
  // 各节分属多门课程时才标出课程名；问题页不属于任何课程
  const multi = new Set(places.filter((p) => p.role !== 'summary').map((p) => p.course.slug)).size > 1
  return (
    <ol className="lod-qt-path" aria-label={label}>
      {places.map((p) => (
        <li key={p.route} className={p.done ? 'is-done' : undefined}>
          <span className={`lod-qt-role is-${p.role}`}>{ROLE_LABELS[p.role]}</span>
          <a href={href(p.route, p.at)}>
            {p.section.number && <span className="lod-fp-num">{p.section.number}</span>}
            {p.section.title}
          </a>
          {multi && p.role !== 'summary' && <CourseName course={p.course} />}
          <PlaceState p={p} />
        </li>
      ))}
    </ol>
  )
}

/** 提问原话：超过两行时只显示前两行，可展开全文（一条消息可能很长，记录的是完整原话） */
export function QuestionText({ text, className = '', as: Tag = 'p' }) {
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
    return () => ro?.disconnect()
  }, [text, open])
  return (
    <div className="lod-qclamp">
      <Tag ref={ref} className={`${className} lod-qclamp-text${open ? '' : ' is-clamped'}`}>
        {text}
      </Tag>
      {(long || open) && (
        <button type="button" className="lod-fp-more lod-qclamp-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? '收起' : '展开全文'}
        </button>
      )}
    </div>
  )
}

/** 一个提问：原话、状态、引出的各节（按学习顺序）；compact 时只读（学习概况页），不列各节，给出下一节入口 */
export function QuestionItem({ t, compact = false }) {
  const meta = [`${md(t.date)}提问` + (t.days > 0 && t.status !== 'resolved' ? `，已过 ${t.days} 天` : '')]
  if (t.status === 'resolved') meta.push(t.manual ? `${md(t.resolvedOn)}标为已解决` : `${md(t.resolvedOn)}全部学会`)
  else if (t.total > 0) meta.push(`已学会 ${t.learned}/${t.total} 个知识点`)
  if (compact) meta.unshift(QSTATE[t.status])
  const first = t.places.find((p) => !p.done) || t.places[0]
  return (
    <li className={`lod-qt-item is-${t.status}`}>
      <span className="lod-qt-mark" aria-hidden="true" />
      <div className="lod-qt-body">
        <QuestionText className="lod-qt-q" text={t.q} />
        <div className="lod-qt-meta">
          {!compact && <QuestionStatus t={t} />}
          <span>{meta.join('；')}</span>
          {compact && first && (
            <a className="lod-qt-go" href={href(first.route, first.at)}>
              继续学习：{first.role === 'summary' ? '综合解答' : first.section.number} {first.section.title}
            </a>
          )}
        </div>
        {!compact && t.places.length > 0 && <QuestionPath places={t.places} label="引出的各节，按学习顺序排列" />}
      </div>
    </li>
  )
}

/** 收起的一组提问（暂时搁置、已解决） */
function QuestionGroup({ id, title, tracks }) {
  const [open, setOpen] = useState(false)
  if (!tracks.length) return null
  return (
    <div className="lod-qt-group">
      <button type="button" className="lod-fp-more lod-qt-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <IconChevron open={open} />
        {title}（{tracks.length}）
      </button>
      {open && (
        <ol className="lod-qt-list" id={id}>
          {tracks.map((t) => (
            <QuestionItem key={t.key} t={t} />
          ))}
        </ol>
      )}
    </div>
  )
}

function QuestionTracks({ tracks }) {
  const open = tracks.filter((t) => t.status === 'open' || t.status === 'learning')
  const shelved = tracks.filter((t) => t.status === 'shelved')
  const done = tracks.filter((t) => t.status === 'resolved')
  return (
    <section className="lod-qt" aria-labelledby="lod-qt-h">
      <h2 id="lod-qt-h">提问追踪</h2>
      {tracks.length === 0 ? (
        <p className="lod-muted">暂无提问记录。在 Claude Code 中提出具体问题后，由此引出的各节及其学习进度将列在此处。</p>
      ) : (
        <>
          <p className="lod-qt-sum">
            待解决 {open.length} 个{shelved.length > 0 && `，暂时搁置 ${shelved.length} 个`}，已解决 {done.length} 个。各节按学习顺序排列；涉及多节的提问另有综合解答，排在最前。全部知识点学会后自动视为已解决。
          </p>
          {open.length > 0 && (
            <ol className="lod-qt-list">
              {open.map((t) => (
                <QuestionItem key={t.key} t={t} />
              ))}
            </ol>
          )}
          <QuestionGroup id="lod-qt-shelved" title="暂时搁置的提问" tracks={shelved} />
          <QuestionGroup id="lod-qt-done" title="已解决的提问" tracks={done} />
        </>
      )}
    </section>
  )
}

/* ---------- 学习日志 ---------- */
function Row({ level, label, summary, children }) {
  const [open, setOpen] = useState(false)
  const id = useRef(`lod-fp-${Math.random().toString(36).slice(2, 9)}`).current
  return (
    <div className={`lod-fp-row is-${level}`}>
      <span className="lod-fp-mark" aria-hidden="true" />
      <span className="lod-fp-label">{label}</span>
      <div className="lod-fp-sum">
        {summary}
        {children && (
          <button type="button" className="lod-fp-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            <IconChevron open={open} />
            {open ? '收起' : '明细'}
          </button>
        )}
        {children && open && (
          <div className="lod-fp-detail" id={id}>
            {children}
          </div>
        )}
      </div>
    </div>
  )
}

const KIND_LABEL = { question: '提问', goal: '学习目标', bulk: '批量编写' }

const CourseName = ({ course }) => <span className="lod-fp-cref" style={{ '--course': course.color }}>{course.title}</span>

function SectionLinks({ groups, tag }) {
  return groups.map((g) => (
    <div key={g.course.slug} className="lod-fp-group">
      <CourseName course={g.course} />
      <ul>
        {g.items.map((it) => (
          <li key={it.route}>
            <a href={href(it.route)}>
              <span className="lod-fp-num">{it.section.number}</span>
              {it.section.title}
            </a>
            {tag && <span className={`lod-fp-tag is-${it.kind}`}>{KIND_LABEL[it.kind]}</span>}
          </li>
        ))}
      </ul>
    </div>
  ))
}

/** 编写的节按来由分项：只有一类时写「均……」 */
function writtenBreakdown(e) {
  const parts = [
    e.byQuestion > 0 && ['由提问引出', e.byQuestion],
    e.byGoal > 0 && ['按学习目标编写', e.byGoal],
    e.byBulk > 0 && ['批量编写', e.byBulk],
  ].filter(Boolean)
  if (parts.length === 1) return `，均${parts[0][0]}`
  return '：' + parts.map(([l, n]) => `${l.replace('编写', '')} ${n} 节`).join('，')
}

function Day({ e }) {
  const existing = e.added.reduce((n, g) => n + g.items.length, 0)
  const added = e.addedCount > 0 && (
    <Row
      level="none"
      label="新增"
      summary={
        <span>
          {e.newCourses.length > 3 && `新开 ${e.newCourses.length} 门课程，共 ${e.addedCount - existing} 节`}
          {e.newCourses.length > 0 && e.newCourses.length <= 3 && (
            <>
              新开 {e.newCourses.length} 门课程：
              {e.newCourses.map((c, k) => (
                <span key={c.slug}>
                  {k > 0 && '、'}
                  <a href={href(c.slug)} className="lod-fp-cref" style={{ '--course': c.color }}>
                    {c.title}
                  </a>
                </span>
              ))}
              ，共 {e.addedCount - existing} 节
            </>
          )}
          {e.newCourses.length > 0 && existing > 0 && '；'}
          {existing > 0 &&
            (e.added.length <= 3 ? (
              <>
                在
                {e.added.map((g, k) => (
                  <span key={g.course.slug}>
                    {k > 0 && '、'}
                    <CourseName course={g.course} />
                  </span>
                ))}
                中新增 {existing} 节
              </>
            ) : (
              `在 ${e.added.length} 门已有课程中新增 ${existing} 节`
            ))}
          。
        </span>
      }
    >
      {e.newCourses.length > 3 || e.added.length > 0 ? (
        <>
          {e.newCourses.length > 3 && (
            <div className="lod-fp-group">
              <span>新开课程</span>
              <ul>
                {e.opened.map(({ course: c, count }) => (
                  <li key={c.slug}>
                    <a href={href(c.slug)} className="lod-fp-cref" style={{ '--course': c.color }}>
                      {c.title}
                    </a>
                    <span className="lod-fp-num">{count} 节</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {e.added.length > 0 && <SectionLinks groups={e.added} />}
        </>
      ) : null}
    </Row>
  )
  const written = (e.writtenCount > 0 || e.questions.length > 0) && (
    <Row
      level="written"
      label="编写"
      summary={
        <span>
          {[
            e.writtenCount > 0 && `编写 ${e.writtenCount} 节` + writtenBreakdown(e),
            e.questions.length > 0 && `提问 ${e.questions.length} 次`,
          ]
            .filter(Boolean)
            .join('；')}
          。
        </span>
      }
    >
      {e.written.length > 0 && <SectionLinks groups={e.written} tag />}
      {e.questions.length > 0 && (
        <div className="lod-fp-group">
          <span className="lod-fp-sub">当天的提问</span>
          <ol className="lod-fp-qs">
            {e.questions.map((q, k) => (
              <li key={k}>
                <QuestionText as="span" className="lod-fp-qtext" text={q.q} />
                {q.places.map((it) => (
                  <a key={it.route} href={href(it.route)} className="lod-fp-qwhere">
                    {it.section.number}　{it.section.title}
                  </a>
                ))}
              </li>
            ))}
          </ol>
        </div>
      )}
    </Row>
  )
  // 批量新开的课程合为一行，不逐门列出
  const bulkGoals = e.goals.filter((g) => g.kind === 'bulk')
  const learnedN = e.learned.length
  const learned = (learnedN > 0 || e.known.length > 0 || e.resolved.length > 0) && (
    <Row
      level="learned"
      label="学会"
      summary={
        <span>
          {[
            learnedN > 0 && `学会 ${learnedN} 个知识点`,
            e.known.length > 0 && `${e.known.length} 节标为已掌握，无需编写`,
            e.resolved.length > 0 && `解决 ${e.resolved.length} 个提问`,
          ]
            .filter(Boolean)
            .join('；')}
          。
        </span>
      }
    >
      {learnedN > 0 && (
        <ul className="lod-fp-list">
          {e.learned.map((p) => (
            <li key={`${p.course.slug}:${p.id}`}>
              <a href={href(p.route, p.id)}>
                <span className="lod-fp-num">{p.num}</span>
                {p.text}
              </a>
              <CourseName course={p.course} />
            </li>
          ))}
        </ul>
      )}
      {e.known.length > 0 && <SectionLinks groups={groupBy(e.known)} />}
      {e.resolved.length > 0 && (
        <div className="lod-fp-group">
          <span className="lod-fp-sub">解决的提问</span>
          <ul className="lod-fp-qs">
            {e.resolved.map((t) => (
              <li key={t.key}>
                <QuestionText as="span" className="lod-fp-qtext" text={t.q} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Row>
  )
  return (
    <li className="lod-fp-entry">
      <h3 className="lod-fp-dayhead">
        {md(e.day)}
        <span className="lod-fp-week">{weekday(e.day)}</span>
      </h3>
      {e.goals.length > 0 && (
        <ul className="lod-fp-goals">
          {e.goals
            .filter((g) => g.kind !== 'bulk')
            .map((g, k) => (
              <li key={k}>
                <span className="lod-fp-sub">学习目标</span>
                <span>{g.text}</span>
                <CourseName course={g.course} />
              </li>
            ))}
          {bulkGoals.length > 0 && (
            <li className="lod-fp-bulk">
              <span className="lod-fp-sub">批量编写</span>
              <span>
                批量新开 {bulkGoals.length} 门课程：
                {bulkGoals.map((g, k) => (
                  <span key={g.course.slug}>
                    {k > 0 && '、'}
                    <CourseName course={g.course} />
                  </span>
                ))}
              </span>
            </li>
          )}
        </ul>
      )}
      <div className="lod-fp-rows">
        {added}
        {written}
        {learned}
      </div>
    </li>
  )
}

function groupBy(items) {
  const m = new Map()
  for (const it of items) {
    if (!m.has(it.course.slug)) m.set(it.course.slug, { course: it.course, items: [] })
    m.get(it.course.slug).items.push(it)
  }
  return [...m.values()]
}

/** 学习概况与学习足迹之间的切换（窄屏顶栏放不下两个入口时，靠它互相到达） */
export function ProgressTabs({ current }) {
  return (
    <nav className="lod-ptabs" aria-label="学习记录">
      <a href="#/progress" className={current === 'progress' ? 'is-current' : undefined} aria-current={current === 'progress' ? 'page' : undefined}>
        学习概况
      </a>
      <a href="#/footprint" className={current === 'footprint' ? 'is-current' : undefined} aria-current={current === 'footprint' ? 'page' : undefined}>
        学习足迹
      </a>
    </nav>
  )
}

export function FootprintPage() {
  const progress = useProgress()
  const today = dayKey(new Date())
  const entries = useMemo(() => journal(content.courses, progress, today, content.questions), [progress, today])
  const t = totals(content.courses, progress, today)
  const tracks = useMemo(() => questionTracks(content.courses, progress, today, content.questions), [progress, today])
  return (
    <div className="lod-page lod-footprint">
      <ProgressTabs current="footprint" />
      <header className="lod-page-head">
        <h1>学习足迹</h1>
        {t.courses > 0 && (
          <p className="lod-page-sub">
            自 {md(t.since)}起，涉猎 {t.courses} 门课程、{t.sections} 节，编写 {t.written} 节，学会 {t.learned} 个知识点
            {t.known > 0 && `，另有 ${t.known} 节已掌握、无需编写`}。
          </p>
        )}
      </header>
      {t.courses === 0 ? (
        <p className="lod-empty">暂无学习足迹。在 Claude Code 中提出第一个问题后，新增、编写与学会的进展将记录在此处。</p>
      ) : (
        <>
          <QuestionTracks tracks={tracks} />
          <MapPanel entries={entries} progress={progress} today={today} />
          <section className="lod-fp-journal" aria-labelledby="lod-fp-jt">
            <h2 id="lod-fp-jt">学习日志</h2>
            <ol className="lod-fp-entries">
              {entries.map((e) => (
                <Day key={e.day} e={e} />
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  )
}
