// 学习足迹（#/footprint）：提问追踪 + 版图回放 + 学习日志。
// 三个层次与全站的三级亮度一致：新增（涉猎，最暗）→ 编写（深入，较亮）→ 学会（最亮）。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import content from 'virtual:lod-content'
import { href } from './route.js'
import { ui, Rich, listed } from './i18n.js'
import { useProgress, setPointStatus } from './progress-store.js'
import { dayKey } from '../lib/progress.mjs'
import { journal, snapshot, dayRange, totals, courseStart, courseStartAt, replayFrames, endOfDay, questionTracks } from '../lib/footprint.mjs'
import { IconButton, IconChevron, IconCaret, IconPlay, IconPause, IconArrow } from './icons.jsx'
import Clamp from './Clamp.jsx'
import { Menu, useDismiss } from './Popover.jsx'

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
      aria-label={ui.footprint.pickDate}
      aria-valuemin={0}
      aria-valuemax={days.length - 1}
      aria-valuenow={index}
      aria-valuetext={`${ui.md(days[index])} ${ui.weekday(days[index])}`}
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
    <section className="lod-fp-map" aria-label={ui.footprint.map}>
      <p className="lod-fp-state" aria-live="polite">
        <span className="lod-fp-date">
          {ui.md(day)}
          <span className="lod-fp-week">{playing ? hm(t) : day === today ? ui.today : ui.weekday(day)}</span>
        </span>
        <span className="lod-fp-state-text">{ui.footprint.state(started, s)}</span>
      </p>
      <ul className="lod-fp-courses">
        {courses.map((c) => (
          <CourseMap key={c.slug} course={c} snap={snap} t={t} />
        ))}
      </ul>
      <div className="lod-fp-controls">
        <IconButton icon={playing ? IconPause : IconPlay} label={playing ? ui.footprint.pause : ui.footprint.play} className="lod-fp-play" aria-pressed={playing} onClick={play} />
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
            <span>{ui.md(days[0])}</span>
            <span>{ui.today}</span>
          </div>
        </div>
      </div>
      <p className="lod-fp-legend">
        <span>
          <i className="is-none" />
          {ui.footprint.legendNone}
        </span>
        <span>
          <i className="is-written" />
          {ui.footprint.legendWritten}
        </span>
        <span>
          <i className="is-learned" />
          {ui.footprint.legendLearned}
        </span>
      </p>
    </section>
  )
}

/* ---------- 提问追踪 ---------- */
// 状态按钮沿用知识点状态按钮的外观（lod-kp-chip）：已解决与已学会同色
const QCHIP = { open: 'none', learning: 'learning', resolved: 'learned', shelved: 'shelved' }

function PlaceState({ p }) {
  if (p.role !== 'summary' && p.section.status !== 'written') return <span className="lod-qt-frac">{p.done ? ui.level.known : ui.level.none}</span>
  return <span className={`lod-qt-frac${p.done ? ' is-done' : ''}`}>{p.done ? ui.level.learned : ui.question.learnedOf(p.learned, p.total)}</span>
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
    { key: 'resolved', label: ui.question.state.resolved, swatch: 'learned', checked: t.status === 'resolved', onSelect: pick('resolved') },
    { key: 'shelved', label: ui.question.state.shelved, swatch: 'shelved', checked: t.status === 'shelved', onSelect: pick('shelved') },
    ...(t.manual ? [{ key: 'sep', sep: true }, { key: 'auto', label: ui.question.byProgress, tone: 'muted', checked: false, onSelect: pick(null) }] : []),
  ]
  const chip = QCHIP[t.status]
  return (
    <span className="lod-kp-chip-wrap is-label lod-qt-status" ref={ref}>
      <button
        type="button"
        className={`lod-kp-chip is-${chip}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ui.question.statusIs(ui.question.state[t.status])}
        onClick={() => setOpen((o) => !o)}
      >
        <i className="lod-kp-chip-dot" aria-hidden="true" />
        <span className="lod-kp-chip-text">{ui.question.state[t.status]}</span>
        <IconCaret />
      </button>
      {open && <Menu label={ui.question.status} items={items} />}
    </span>
  )
}

/** 提问的学习路径：各节（与问题页）按学习顺序排列，带作用、所属课程（分属多门课程时）与学习进度 */
export function QuestionPath({ places, label }) {
  // 各节分属多门课程时才标出课程名；问题页不属于任何课程
  const multi = new Set(places.filter((p) => p.role !== 'summary').map((p) => p.course.slug)).size > 1
  return (
    <ol className="lod-qt-path" aria-label={label}>
      {places.map((p) => (
        <li key={p.route} className={p.done ? 'is-done' : undefined}>
          <span className={`lod-qt-role is-${p.role}`}>{ui.question.roles[p.role]}</span>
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

/** 读者的原话：显示在标题之下；没有标题的提问（旧记录）以原话为标题，不再重复 */
function Asked({ q, title }) {
  return title && title !== q ? <Clamp className="lod-qask" text={q} /> : null
}
/** 提问的标题；没有标题时以原话代替，过长则折叠 */
const QuestionTitle = ({ q, title, className }) => <Clamp className={className} text={title || q} lines={title ? 3 : 2} />

/** 归入一个提问的追问与勘误：各自的标题、原话，以及因此新增或修订的知识点 */
function Follows({ items }) {
  return (
    <ul className="lod-qt-follow" aria-label={ui.question.follows}>
      {items.map((f) => (
        <li key={f.q}>
          <div className="lod-qt-fhead">
            <span className={`lod-qt-role is-${f.correction ? 'correction' : 'follow'}`}>{f.correction ? ui.question.correction : ui.question.follow}</span>
            <b>{f.title || f.q}</b>
            <span className="lod-qt-fday">{ui.md(f.date)}</span>
          </div>
          <Asked q={f.q} title={f.title} />
          <p className="lod-qt-fplaces">
            {f.correction ? ui.question.corrected : ui.question.answered}
            {f.places.map((p, k) => (
              <span key={p.route}>
                {k > 0 && ui.listSep}
                <a href={href(p.route, p.at)}>{placeName(p)}</a>
              </span>
            ))}
          </p>
        </li>
      ))}
    </ul>
  )
}
/** 链接文字：写了 at 时用知识点的编号与名称，否则用节的 */
function placeName(p) {
  const pt = p.at && (p.section.points || []).find((x) => x.id === p.at)
  return pt ? `${pt.num ? pt.num + ' ' : ''}${pt.text}` : `${p.section.number ? p.section.number + ' ' : ''}${p.section.title}`
}

/** 一个提问：标题、原话、状态、追问与勘误、引出的各节（按学习顺序）；compact 时只读（学习概况页），只有标题，不列原话与各节，给出下一节入口 */
export function QuestionItem({ t, compact = false }) {
  const meta = [ui.question.asked(t.date) + (t.days > 0 && t.status !== 'resolved' ? ui.comma + ui.question.daysOpen(t.days) : '')]
  if (t.status === 'resolved') meta.push((t.manual ? ui.question.resolvedManually : ui.question.resolvedByLearning)(t.resolvedOn))
  else if (t.total > 0) meta.push(ui.question.pointsLearned(t.learned, t.total))
  if (compact) meta.unshift(ui.question.state[t.status])
  const first = t.places.find((p) => !p.done) || t.places[0]
  return (
    <li className={`lod-qt-item is-${t.status}`}>
      <span className="lod-qt-mark" aria-hidden="true" />
      <div className="lod-qt-body">
        <QuestionTitle className="lod-qt-q" q={t.q} title={t.title} />
        {!compact && <Asked q={t.q} title={t.title} />}
        <div className="lod-qt-meta">
          {!compact && <QuestionStatus t={t} />}
          <span>{meta.join(ui.semicolon).replace(/^[a-z]/, (c) => c.toUpperCase())}</span>
          {compact && first && (
            <a className="lod-qt-go" href={href(first.route, first.at)}>
              <IconArrow size="note" />
              {first.role === 'summary' ? ui.question.summary : `${first.section.number} ${first.section.title}`}
            </a>
          )}
        </div>
        {!compact && t.follows.length > 0 && <Follows items={t.follows} />}
        {!compact && t.places.length > 0 && <QuestionPath places={t.places} label={ui.question.path} />}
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
      <button type="button" className="lod-qt-toggle" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <IconChevron open={open} />
        {title}
        <span>{ui.question.count(tracks.length)}</span>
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
      <h2 id="lod-qt-h">{ui.question.tracks}</h2>
      {tracks.length === 0 ? (
        <p className="lod-muted">{ui.question.tracksEmpty}</p>
      ) : (
        <>
          <p className="lod-qt-sum">{ui.question.tracksSum(open.length, shelved.length, done.length)}</p>
          {open.length > 0 && (
            <ol className="lod-qt-list">
              {open.map((t) => (
                <QuestionItem key={t.key} t={t} />
              ))}
            </ol>
          )}
          <QuestionGroup id="lod-qt-shelved" title={ui.question.shelvedGroup} tracks={shelved} />
          <QuestionGroup id="lod-qt-done" title={ui.question.doneGroup} tracks={done} />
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
          <IconButton inline className="lod-fp-toggle" label={open ? ui.footprint.closeDetail(label) : ui.footprint.openDetail(label)} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            <IconCaret open={open} />
          </IconButton>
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
            {tag && <span className={`lod-fp-tag is-${it.kind}`}>{ui.footprint.kinds[it.kind]}</span>}
          </li>
        ))}
      </ul>
    </div>
  ))
}

/** 并列的几门课程名；link 为真时链接到课程 */
const courseNames = (courses, link = false) =>
  listed(
    courses.map((c) =>
      link ? (
        <a href={href(c.slug)} className="lod-fp-cref" style={{ '--course': c.color }}>
          {c.title}
        </a>
      ) : (
        <CourseName course={c} />
      ),
    ),
  )

/** 一行小结：各项以分号相连，以句号结束 */
const Summary = ({ items }) => <span>{items.filter(Boolean).join(ui.semicolon) + ui.period}</span>

function Day({ e }) {
  const existing = e.added.reduce((n, g) => n + g.items.length, 0)
  const added = e.addedCount > 0 && (
    <Row
      level="none"
      label={ui.footprint.added}
      summary={
        <span>
          {e.newCourses.length > 3 && ui.footprint.addedMany(e.newCourses.length, e.addedCount - existing)}
          {e.newCourses.length > 0 && e.newCourses.length <= 3 && <Rich parts={ui.footprint.addedFew(e.newCourses.length, courseNames(e.newCourses, true), e.addedCount - existing)} />}
          {e.newCourses.length > 0 && existing > 0 && ui.semicolon}
          {existing > 0 &&
            (e.added.length <= 3 ? <Rich parts={ui.footprint.addedTo(courseNames(e.added.map((g) => g.course)), existing)} /> : ui.footprint.addedToMany(e.added.length, existing))}
          {ui.period}
        </span>
      }
    >
      {e.newCourses.length > 3 || e.added.length > 0 ? (
        <>
          {e.newCourses.length > 3 && (
            <div className="lod-fp-group">
              <span>{ui.footprint.newCourses}</span>
              <ul>
                {e.opened.map(({ course: c, count }) => (
                  <li key={c.slug}>
                    <a href={href(c.slug)} className="lod-fp-cref" style={{ '--course': c.color }}>
                      {c.title}
                    </a>
                    <span className="lod-fp-num">{ui.footprint.sections(count)}</span>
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
      label={ui.footprint.written}
      summary={
        <Summary
          items={[
            e.writtenCount > 0 && ui.footprint.writtenSum(e.writtenCount, { question: e.byQuestion, goal: e.byGoal, bulk: e.byBulk }),
            e.questions.length > 0 && ui.footprint.askedSum(e.questions.length),
          ]}
        />
      }
    >
      {e.written.length > 0 && <SectionLinks groups={e.written} tag />}
      {e.questions.length > 0 && (
        <div className="lod-fp-group">
          <span className="lod-fp-sub">{ui.footprint.askedToday}</span>
          <ol className="lod-fp-qs">
            {e.questions.map((q, k) => (
              <li key={k}>
                <QuestionTitle className="lod-fp-qtext" q={q.q} title={q.title} />
                <Asked q={q.q} title={q.title} />
                {q.places.map((it) => (
                  <a key={it.route} href={href(it.route)} className="lod-fp-qwhere">
                    {it.section.number + ui.gap + it.section.title}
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
      label={ui.footprint.learned}
      summary={
        <Summary
          items={[
            learnedN > 0 && ui.footprint.learnedSum(learnedN),
            e.known.length > 0 && ui.footprint.knownSum(e.known.length),
            e.resolved.length > 0 && ui.footprint.resolvedSum(e.resolved.length),
          ]}
        />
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
          <span className="lod-fp-sub">{ui.footprint.resolvedToday}</span>
          <ul className="lod-fp-qs">
            {e.resolved.map((t) => (
              <li key={t.key}>
                <QuestionTitle className="lod-fp-qtext" q={t.q} title={t.title} />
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
        {ui.md(e.day)}
        <span className="lod-fp-week">{ui.weekday(e.day)}</span>
      </h3>
      {e.goals.length > 0 && (
        <ul className="lod-fp-goals">
          {e.goals
            .filter((g) => g.kind !== 'bulk')
            .map((g, k) => (
              <li key={k}>
                <span className="lod-fp-sub">{ui.footprint.goal}</span>
                <span>{g.text}</span>
                <CourseName course={g.course} />
              </li>
            ))}
          {bulkGoals.length > 0 && (
            <li className="lod-fp-bulk">
              <span className="lod-fp-sub">{ui.footprint.bulk}</span>
              <span>
                <Rich parts={ui.footprint.bulkCourses(bulkGoals.length, courseNames(bulkGoals.map((g) => g.course)))} />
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

export function FootprintPage() {
  const progress = useProgress()
  const today = dayKey(new Date())
  const entries = useMemo(() => journal(content.courses, progress, today, content.questions), [progress, today])
  const t = totals(content.courses, progress, today)
  const tracks = useMemo(() => questionTracks(content.courses, progress, today, content.questions), [progress, today])
  return (
    <div className="lod-page lod-index lod-footprint">
      <header className="lod-page-head">
        <h1>{ui.nav.footprint}</h1>
        {t.courses > 0 && (
          <p className="lod-page-sub">{ui.footprint.since(t)}</p>
        )}
      </header>
      {t.courses === 0 ? (
        <p className="lod-empty">{ui.footprint.empty}</p>
      ) : (
        <>
          <QuestionTracks tracks={tracks} />
          <MapPanel entries={entries} progress={progress} today={today} />
          <section className="lod-fp-journal" aria-labelledby="lod-fp-jt">
            <h2 id="lod-fp-jt">{ui.footprint.journal}</h2>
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
