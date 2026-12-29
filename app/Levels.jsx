// 三级亮度的进度显示：已学会最亮，已编写（已开辟）未学会次之，未编写最暗。
import { useProgress } from './progress-store.js'
import { levelTotals, sectionLevel } from '../lib/progress.mjs'
import { ui } from './i18n.js'
import { Mark } from './Brand.jsx'

const pct = (n, d) => (d ? (n / d) * 100 : 0)

/** 一门课程按节计算的进度 */
export function useCourseLevels(course) {
  const progress = useProgress()
  return levelTotals(course.slug, course.chapters.flatMap((ch) => ch.sections), progress)
}

/** 进度的文字说明 */
export function LevelText({ course }) {
  // 两部分各自不折行，放不下时在逗号之后换行
  const parts = ui.level.parts(useCourseLevels(course))
  return parts.map((p, i) => (
    <span key={i} className="lod-level-part">
      {p}
      {i < parts.length - 1 && ui.comma}
    </span>
  ))
}

/** 三段进度条：按节计算，一节中学会的知识点比例折算为点亮的部分 */
export function LevelBar({ course, sections, label = true }) {
  const progress = useProgress()
  const all = sections || course.chapters.flatMap((ch) => ch.sections)
  const t = levelTotals(course.slug, all, progress)
  const learned = pct(t.learned, t.total)
  const written = pct(t.written, t.total)
  return (
    <span
      className="lod-lbar"
      role="img"
      aria-label={label ? ui.level.parts(t).join(ui.comma) : undefined}
      aria-hidden={label ? undefined : true}
    >
      <span className="lod-lbar-written" style={{ width: `${written}%` }} />
      <span className="lod-lbar-learned" style={{ width: `${learned}%` }} />
    </span>
  )
}

/** 课程卡片封面上的大纲缩略图：每章一列，列顶为章，下面每节一格 */
export function CourseGrid({ course }) {
  const progress = useProgress()
  return (
    <span className="lod-grid" style={{ '--cols': course.chapters.length }} aria-hidden="true">
      {course.chapters.map((ch) => {
        const t = levelTotals(course.slug, ch.sections, progress)
        return (
          <span key={ch.slug} className="lod-grid-col">
            <span
              className="lod-grid-ch"
              style={{ '--learned': `${pct(t.learned, t.total)}%`, '--written': `${pct(t.written, t.total)}%` }}
              data-tip={ui.level.chapterTip(ch.number, ch.title, t)}
            />
            {ch.sections.map((s) => {
              const l = sectionLevel(course.slug, s, progress)
              const level = l.known || (l.written && l.learned >= 1) ? 'learned' : l.written ? 'written' : 'none'
              return (
                <span
                  key={s.slug}
                  className={`lod-grid-cell is-${level}`}
                  style={l.written ? { '--f': l.learned } : undefined}
                  data-tip={ui.level.sectionTip(s.number, s.title, ui.level[l.known ? 'known' : level])}
                />
              )
            })}
          </span>
        )
      })}
    </span>
  )
}

/** 一册书的封面：书脊、书名（可省）与大纲缩略图，用于课程墙、课程首页与「继续学习」；mark 为真时印上标志 */
export function CourseCover({ course, title = false, grid = true, mark = false, className = '' }) {
  return (
    <span className={`lod-cover${className ? ' ' + className : ''}`} style={{ '--course': course.color }}>
      {mark && <Mark size="button" />}
      {title && <span className="lod-card-title">{course.title}</span>}
      {grid && <CourseGrid course={course} />}
    </span>
  )
}

/** 三级亮度的图例 */
export function LevelLegend() {
  return (
    <span className="lod-legend">
      <span>
        <i />
        {ui.level.legendLearned}
      </span>
      <span>
        <i className="is-written" />
        {ui.level.legendWritten}
      </span>
      <span>
        <i className="is-none" />
        {ui.level.legendNone}
      </span>
    </span>
  )
}
