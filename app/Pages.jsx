import { href } from './route.js'
import { useRef } from 'react'
import { formatDate } from '../lib/format.mjs'
import { LevelBar, CourseGrid, LevelLegend, LevelText } from './Levels.jsx'
import { ContinueCard, KnowledgePoints, useSectionLearned } from './Progress.jsx'
import { RevisionNotice, RevisionMarks } from './Revisions.jsx'
import { useProgress, setPointStatus } from './progress-store.js'
import { statusOf, dayKey } from '../lib/progress.mjs'
import { askedQuestions } from '../lib/footprint.mjs'
import { startsPart } from '../lib/export.mjs'
import Clamp from './Clamp.jsx'
import { IconArrow } from './icons.jsx'
import { TAGLINE } from './brand.js'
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

/** 目录中的一节：未编写的节标注「未编写」，已编写的节显示已学会的知识点数 */
function SectionRow({ route, section }) {
  const learned = useSectionLearned(route, section)
  const known = statusOf(useProgress(), section.key) === 'known'
  const n = section.points.length
  const done = known || (n > 0 && learned === n)
  const right = known ? '已掌握' : section.status === 'stub' ? '未编写' : done ? '已学会' : '已编写'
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
      <dt>学习进度</dt>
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
        <h1>全部课程</h1>
        <p className="lod-page-sub">
          {TAGLINE}。{courses.length > 0 && `共 ${courses.length} 门课程，已编写 ${written} 节。`}
        </p>
        {courses.length > 0 && (
          <p className="lod-gallery-legend">
            <LevelLegend />
          </p>
        )}
      </header>
      <ContinueCard />
      {courses.length === 0 ? (
        <p className="lod-empty">暂无课程。在 Claude Code 中提出第一个问题后，相关课程将出现在此处。</p>
      ) : (
        <ul className="lod-cards">
          {courses.map((c) => (
            <li key={c.slug}>
              <a className="lod-card" href={href(c.slug)} style={{ '--course': c.color }}>
                <span className="lod-card-cover">
                  <CourseGrid course={c} />
                  <span className="lod-card-title">{c.title}</span>
                </span>
                <span className="lod-card-body">
                  {c.description && <Clamp className="lod-card-desc" text={c.description} lines={3} toggle={false} />}
                  <span className="lod-card-meta">
                    <span>
                      <LevelText course={c} />
                    </span>
                    <span>更新于 {formatDate(c.lastUpdated || c.created)}</span>
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 课程正文的 lang 属性：英文课程为 en，中文课程沿用页面的 zh-CN。 */
const langOf = (course) => (course.lang === 'en' ? 'en' : undefined)

export function CourseHome({ course }) {
  return (
    <article className="lod-page lod-course">
      <header className="lod-maketitle">
        <h1 lang={langOf(course)}>{course.title}</h1>
        {course.basis && <p className="lod-mt-line">大纲依据：{course.basis}</p>}
        <p className="lod-mt-line">{formatDate(course.lastUpdated || course.created)}</p>
      </header>
      {course.description && (
        <section className="lod-abstract" aria-label="简介">
          <p className="lod-abstract-title">简介</p>
          <p lang={langOf(course)}>{course.description}</p>
        </section>
      )}
      <dl className="lod-meta">
        {course.otherSources.length > 0 && (
          <div>
            <dt>其他参考</dt>
            {course.otherSources.map((s) => (
              <dd key={s}>{s}</dd>
            ))}
          </div>
        )}
        <LearnedRow course={course} />
      </dl>
      <h2 className="lod-toc-title">目录</h2>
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
              right={`已编写 ${writtenIn(ch)} / ${ch.sections.length}`}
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
        <p className="lod-chapter-label">第 {chapter.number} 章</p>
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
          第 {chapter.number} 章　{chapter.title}
        </a>
      </p>
      <h1 className="lod-sec-title" lang={langOf(course)}>
        <span className="lod-hnum">{section.number}</span>
        {section.title}
      </h1>
      {failed ? (
        <div className="lod-load-failed" role="alert">
          <p>无法加载本节内容。</p>
          <button type="button" className="lod-btn" onClick={retry}>
            重试
          </button>
        </div>
      ) : (
        <p className="lod-loading" role="status">
          正在加载本节内容……
        </p>
      )}
    </article>
  )
}

export function SectionPage({ course, chapter, section, html }) {
  const [prev, next] = neighbours(course, section)
  const asked = askedQuestions(section.questions)
  const docRef = useRef(null)
  const route = `${course.slug}/${chapter.slug}/${section.slug}`
  return (
    <article className="lod-page lod-section">
      <p className="lod-crumb">
        <a href={href(`${course.slug}/${chapter.slug}`)}>
          第 {chapter.number} 章　{chapter.title}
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
              <h2 id="lod-refs">参考教材</h2>
              <ol className="lod-refs">
                {section.refs.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ol>
            </section>
          )}
          {asked.length > 0 && (
            <section aria-labelledby="lod-qs">
              <h2 id="lod-qs">提问记录</h2>
              <ol className="lod-qlist">
                {asked.map((q) => (
                  <li key={q.q}>
                    <span className="lod-qmeta">{q.times.map((x) => x.date + (x.action ? `　${x.action}` : '')).join('；')}</span>
                    <span className="lod-qtitle">{q.title || q.q}</span>
                    {q.title && <span className="lod-qtext">{q.q}</span>}
                    {QPAGE.has(q.q) && (
                      <a className="lod-qpage-link" href={href(QPAGE.get(q.q).route)}>
                        综合解答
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

      <nav className="lod-pager" aria-label="上一节与下一节">
        {prev ? (
          <a className="lod-pager-prev" href={href(prev.route)}>
            <span className="lod-pager-label">上一节</span>
            <span className="lod-pager-title">
              {prev.number}　{prev.title}
            </span>
          </a>
        ) : (
          <span />
        )}
        {next && (
          <a className="lod-pager-next" href={href(next.route)}>
            <span className="lod-pager-label">下一节</span>
            <span className="lod-pager-title">
              {next.number}　{next.title}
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
          <p>已标为已掌握（{formatDate(dayKey(since))}），本节无需编写。</p>
          <p>如需温习，在 Claude Code 中请 AI 编写本节，编写后可逐个知识点标为已学会。</p>
        </>
      ) : (
        <>
          <p>本节尚未编写。</p>
          <p>在 Claude Code 中提出与本节相关的问题后，内容将编写在此处。如已掌握本节内容，请勾选「已掌握」，无需编写。</p>
        </>
      )}
      <button type="button" role="checkbox" className="lod-known-btn" aria-checked={known} onClick={() => setPointStatus(section.key, known ? null : 'known')}>
        <span className="lod-known-mark" aria-hidden="true" />
        已掌握
      </button>
    </div>
  )
}

export function Missing({ course }) {
  return (
    <div className="lod-page lod-missing">
      <h1>未找到此页面</h1>
      <p>此页面不存在，可能已被移动或删除。</p>
      <p>
        {course ? <a href={href(course.slug)}>返回《{course.title}》目录</a> : <a href="#/">返回全部课程</a>}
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

