import { href } from './route.js'
import { useMemo, useRef } from 'react'
import { htmlLang } from '../lib/lang.mjs'
import { ui, locale, localizeDoc } from './i18n.js'
import { LevelBar, CourseCover, LevelLegend, LevelText } from './Levels.jsx'
import { Mark } from './Brand.jsx'
import { ContinueCard, KnowledgePoints, useSectionLearned } from './Progress.jsx'
import { RevisionNotice, RevisionMarks } from './Revisions.jsx'
import { useProgress, setPointStatus } from './progress-store.js'
import { statusOf, dayKey } from '../lib/progress.mjs'
import { askedQuestions, questionAction } from '../lib/footprint.mjs'
import { startsPart } from '../lib/export.mjs'
import Clamp from './Clamp.jsx'
import { isLocked, LockedNotice, PrivateTag } from './Private.jsx'
import { IconArrow } from './icons.jsx'
import content from 'virtual:lod-content'

// 原问题 → 问题页：节末的提问记录中，有综合解答的提问给出入口
const QPAGE = new Map((content.questions || []).map((q) => [q.q, q]))

function TocRow({ to, num, text, right, muted, strong, done }) {
  return (
    <a className={`lod-toc-row${muted ? ' is-stub' : ''}${strong ? ' is-chapter' : ''}${done ? ' is-done' : ''}`} href={to}>
      <span className="lod-toc-num">{num}</span>
      <span className="lod-toc-text">
        {text}
        {/* 零宽锚点跟在末行最后一个字之后，点线从这里画到标题区域右端 */}
        <span className="lod-toc-end" aria-hidden="true"><span className="lod-toc-leader" /></span>
      </span>
      <span className="lod-toc-right">{right}</span>
    </a>
  )
}

/** 更新日期；没有记录时为空 */
const dateOf = (course) => {
  const day = course.lastUpdated || course.created
  return day ? ui.ymd(day) : ''
}

/** 目录中的一节：未编写的节标注「未编写」，已编写的节显示已学会的知识点数 */
function SectionRow({ route, section }) {
  const learned = useSectionLearned(route, section)
  const known = statusOf(useProgress(), section.key) === 'known'
  const n = section.points.length
  const done = known || (n > 0 && learned === n)
  const right = ui.level[known ? 'known' : section.status === 'stub' ? 'none' : done ? 'learned' : 'written']
  return (
    <TocRow
      to={href(route)}
      num={section.number}
      text={section.title}
      right={right}
      muted={section.status === 'stub'}
      done={done}
    />
  )
}

function LearnedRow({ course }) {
  return (
    <div>
      <dt>{ui.course.progress}</dt>
      <dd>
        <LevelText course={course} />
      </dd>
    </div>
  )
}

const writtenIn = (ch) => ch.sections.filter((s) => s.status === 'written').length

export function Gallery({ courses }) {
  const written = courses.reduce((n, c) => n + c.stats.written, 0)
  return (
    <div className="lod-page lod-index lod-gallery">
      <header className="lod-page-head">
        <h1>{ui.nav.courses}</h1>
        <p className="lod-page-sub">
          {ui.tagline}
          {ui.period}
          {courses.length > 0 && ui.gallery.summary(courses.length, written)}
        </p>
      </header>
      <ContinueCard />
      {courses.length > 0 && (
        <p className="lod-gallery-legend">
          <LevelLegend />
        </p>
      )}
      {courses.length === 0 && isLocked ? (
        <div className="lod-surface">
          <LockedNotice text={ui.lock.galleryEmpty} />
        </div>
      ) : courses.length === 0 ? (
        <p className="lod-empty lod-surface">
          <Mark size="toast" />
          {ui.gallery.empty}
        </p>
      ) : (
        <ul className="lod-cards">
          {courses.map((c) => (
            <li key={c.slug}>
              <a className="lod-card" href={href(c.slug)} style={{ '--course': c.color }}>
                <CourseCover course={c} title className="lod-card-cover" />
                <span className="lod-card-body">
                  {c.description && <Clamp className="lod-card-desc" text={c.description} lines={3} toggle={false} />}
                  <span className="lod-card-meta">
                    <span>
                      <LevelText course={c} />
                    </span>
                    {dateOf(c) && <span>{ui.gallery.updated(dateOf(c))}</span>}
                    {c.private && <PrivateTag />}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {courses.length > 0 && <LockedNotice text={ui.lock.gallery} />}
    </div>
  )
}

/** 课程正文的 lang 属性：界面语言可与课程语言不同，所以总要写明。 */
const langOf = (course) => htmlLang(course.lang)

export function CourseHome({ course }) {
  return (
    <article className="lod-page lod-course">
      <header className="lod-maketitle">
        <CourseCover course={course} mark className="lod-mt-cover" />
        <div className="lod-mt-text">
          <h1 lang={langOf(course)}>{course.title}</h1>
          {course.basis && <p className="lod-mt-line">{ui.course.basis(course.basis)}</p>}
          <p className="lod-mt-line">{dateOf(course) && ui.gallery.updated(dateOf(course))}</p>
          {course.private && <PrivateTag />}
        </div>
      </header>
      {course.description && (
        <section className="lod-abstract" aria-label={ui.course.abstract}>
          <p className="lod-abstract-title">{ui.course.abstract}</p>
          <p lang={langOf(course)}>{course.description}</p>
        </section>
      )}
      <dl className="lod-meta">
        {course.otherSources.length > 0 && (
          <div>
            <dt>{ui.course.otherSources}</dt>
            {course.otherSources.map((s) => (
              <dd key={s}>{s}</dd>
            ))}
          </div>
        )}
        <LearnedRow course={course} />
      </dl>
      <h2 className="lod-toc-title">{ui.course.contents}</h2>
      <div className="lod-toc">
        {course.chapters.map((ch, i) => [
          // 部名（章的 part）显示在这一部的第一章之前，像 LaTeX 目录中的 \part；章号跨部连续
          startsPart(course.chapters, i) && (
            <h3 key={`part-${ch.slug}`} className="lod-toc-part" lang={langOf(course)}>
              {ch.part}
            </h3>
          ),
          <div key={ch.slug} className="lod-toc-group">
            <TocRow
              to={href(`${course.slug}/${ch.slug}`)}
              num={ch.number}
              text={ch.title}
              right={ui.course.written(writtenIn(ch), ch.sections.length)}
              strong
            />
            {ch.sections.map((s) => (
              <SectionRow key={s.slug} route={`${course.slug}/${ch.slug}/${s.slug}`} section={s} />
            ))}
          </div>,
        ])}
      </div>
    </article>
  )
}

export function ChapterHome({ course, chapter }) {
  return (
    <article className="lod-page lod-chapter">
      <header className="lod-chapter-head">
        <p className="lod-chapter-label">{ui.chapter(chapter.number)}</p>
        <h1 lang={langOf(course)}>{chapter.title}</h1>
      </header>
      <div className="lod-toc">
        {chapter.sections.map((s) => (
          <SectionRow key={s.slug} route={`${course.slug}/${chapter.slug}/${s.slug}`} section={s} />
        ))}
      </div>
    </article>
  )
}

function neighbours(course, section) {
  const all = course.chapters.flatMap((ch) => ch.sections.map((s) => ({ ...s, route: `${course.slug}/${ch.slug}/${s.slug}` })))
  const i = all.findIndex((s) => s.number === section.number)
  return [all[i - 1] || null, all[i + 1] || null]
}

/** 本课程的内容尚在加载或加载失败时的节页面：标题照常显示，正文处给出状态 */
export function SectionLoading({ course, chapter, section, failed, retry }) {
  return (
    <article className="lod-page lod-section" aria-busy={!failed}>
      <p className="lod-crumb">
        <a href={href(`${course.slug}/${chapter.slug}`)}>
          {ui.chapterTitle(chapter.number, chapter.title)}
        </a>
      </p>
      <h1 className="lod-sec-title" lang={langOf(course)}>
        <span className="lod-hnum">{section.number}</span>
        {section.title}
      </h1>
      {failed ? (
        <div className="lod-load-failed" role="alert">
          <p>{ui.section.failed}</p>
          <button type="button" className="lod-btn" onClick={retry}>
            {ui.retry}
          </button>
        </div>
      ) : (
        <p className="lod-loading" role="status">
          {ui.section.loading}
        </p>
      )}
    </article>
  )
}

export function SectionPage({ course, chapter, section, html: raw }) {
  const html = useMemo(() => localizeDoc(raw), [raw, locale]) // eslint-disable-line react-hooks/exhaustive-deps
  const [prev, next] = neighbours(course, section)
  const asked = askedQuestions(section.questions)
  const docRef = useRef(null)
  const route = `${course.slug}/${chapter.slug}/${section.slug}`
  return (
    <article className="lod-page lod-section">
      <p className="lod-crumb">
        <a href={href(`${course.slug}/${chapter.slug}`)}>
          {ui.chapterTitle(chapter.number, chapter.title)}
        </a>
      </p>
      <h1 className="lod-sec-title" lang={langOf(course)}>
        <span className="lod-hnum">{section.number}</span>
        {section.title}
      </h1>
      <RevisionNotice route={route} />
      {section.status === 'stub' && <StubNote section={section} />}
      <div className="lod-doc" lang={langOf(course)} ref={docRef} dangerouslySetInnerHTML={{ __html: html }} />
      <KnowledgePoints route={route} section={section} docRef={docRef} html={html} />
      <RevisionMarks route={route} docRef={docRef} html={html} />

      {(section.refs.length > 0 || asked.length > 0) && (
        <footer className="lod-sec-foot">
          {section.refs.length > 0 && (
            <section aria-labelledby="lod-refs">
              <h2 id="lod-refs">{ui.section.refs}</h2>
              <ol className="lod-refs">
                {section.refs.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ol>
            </section>
          )}
          {asked.length > 0 && (
            <section aria-labelledby="lod-qs">
              <h2 id="lod-qs">{ui.section.asked}</h2>
              <ol className="lod-qlist">
                {asked.map((q) => (
                  <li key={q.q}>
                    <span className="lod-qmeta">{q.times.map((x) => ui.ymd(x.date) + (x.action ? ui.gap + (ui.section.actions[questionAction(x.action)] || x.action) : '')).join(ui.semicolon)}</span>
                    <span className="lod-qtitle">{q.title || q.q}</span>
                    {q.title && <span className="lod-qtext">{q.q}</span>}
                    {QPAGE.has(q.q) && (
                      <a className="lod-qpage-link" href={href(QPAGE.get(q.q).route)}>
                        {ui.question.summary}
                        <IconArrow size="note" />
                      </a>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </footer>
      )}

      <nav className="lod-pager" aria-label={ui.section.pager}>
        {prev ? (
          <a className="lod-pager-prev" href={href(prev.route)}>
            <span className="lod-pager-label">{ui.section.prev}</span>
            <span className="lod-pager-title">
              {prev.number + ui.gap + prev.title}
            </span>
          </a>
        ) : (
          <span />
        )}
        {next && (
          <a className="lod-pager-next" href={href(next.route)}>
            <span className="lod-pager-label">{ui.section.next}</span>
            <span className="lod-pager-title">
              {next.number + ui.gap + next.title}
            </span>
          </a>
        )}
      </nav>
    </article>
  )
}

/**
 * 未编写的节：说明如何编写；读者已经掌握本节时可标为「已掌握」，不必为此编写（节省读者的 AI 用量），
 * 学习足迹中单独记为「已掌握」，不计入当天学会的知识点。
 */
function StubNote({ section }) {
  const p = useProgress()
  const known = statusOf(p, section.key) === 'known'
  const since = known ? p.points[section.key].t : null
  return (
    <div className={`lod-stub-note${known ? ' is-known' : ''}`} role="note">
      {known ? (
        <>
          <p>{ui.section.knownSince(ui.ymd(dayKey(since)))}</p>
          <p>{ui.section.knownHint}</p>
        </>
      ) : (
        <>
          <p>{ui.section.stub}</p>
          <p>{ui.section.stubHint}</p>
        </>
      )}
      <button type="button" role="checkbox" className="lod-known-btn" aria-checked={known} onClick={() => setPointStatus(section.key, known ? null : 'known')}>
        <span className="lod-known-mark" aria-hidden="true" />
        {ui.level.known}
      </button>
    </div>
  )
}

export function Missing({ course }) {
  return (
    <div className="lod-page lod-missing">
      <h1>{ui.nav.missing}</h1>
      <p>{ui.missing.text}</p>
      {!course && <LockedNotice text={ui.lock.missing} />}
      <p>
        {course ? <a href={href(course.slug)}>{ui.missing.toCourse(course.title)}</a> : <a href="#/">{ui.missing.toAll}</a>}
      </p>
    </div>
  )
}

/** 课程页顶部的课程横条：课程名与编写进度 */
export function CourseBand({ course }) {
  return (
    <div className="lod-band">
      <a className="lod-band-title" href={href(course.slug)}>
        {course.title}
      </a>
      <span className="lod-band-progress">
        <LevelBar course={course} />
        <span className="lod-band-text">
          <LevelText course={course} />
        </span>
      </span>
    </div>
  )
}

