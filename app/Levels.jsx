// 三级亮度的进度显示：已学会最亮，已编写（已开辟）未学会次之，未编写最暗。
import { useProgress } from './progress-store.js'
import { levelTotals, sectionLevel, levelText } from '../lib/progress.mjs'

const pct = (n, d) => (d ? (n / d) * 100 : 0)

/** 一门课程按节计算的进度 */
export function useCourseLevels(course) {
  const progress = useProgress()
  return levelTotals(course.slug, course.chapters.flatMap((ch) => ch.sections), progress)
}

/** 进度的文字说明 */
export function LevelText({ course }) {
  // 两部分各自不折行，放不下时在逗号之后换行
  const parts = levelText(useCourseLevels(course)).split('，')
  return parts.map((p, i) => (
    <span key={i} className="lod-level-part">
      {p}
      {i < parts.length - 1 && '，'}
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
      aria-label={label ? levelText(t) : undefined}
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
              data-tip={`第 ${ch.number} 章　${ch.title}：已编写 ${t.written} / ${t.total} 节`}
            />
            {ch.sections.map((s) => {
              const l = sectionLevel(course.slug, s, progress)
              const level = l.known || (l.written && l.learned >= 1) ? 'learned' : l.written ? 'written' : 'none'
              return (
                <span
                  key={s.slug}
                  className={`lod-grid-cell is-${level}`}
                  style={l.written ? { '--f': l.learned } : undefined}
                  data-tip={`${s.number}　${s.title}：${l.known ? '已掌握' : level === 'learned' ? '已学会' : level === 'written' ? '已编写' : '未编写'}`}
                />
              )
            })}
          </span>
        )
      })}
    </span>
  )
}

/** 三级亮度的图例 */
export function LevelLegend() {
  return (
    <span className="lod-legend">
      <span>
        <i />
        已学会或已掌握
      </span>
      <span>
        <i className="is-written" />
        已编写，尚未学会
      </span>
      <span>
        <i className="is-none" />
        未编写
      </span>
    </span>
  )
}
