import { useEffect, useRef, useState } from 'react'
import { href } from './route.js'
import { IconChevron } from './icons.jsx'
import { startsPart } from '../lib/export.mjs'
import { htmlLang } from '../lib/lang.mjs'
import { ui } from './i18n.js'

/** 课程目录。当前节所在的章和含已编写节的章默认展开，其余折叠；每章均可手动展开或折叠。 */
export default function Sidebar({ course, activePath, open }) {
  const activeChapter = activePath.split('/')[1]
  const [expanded, setExpanded] = useState(() => initial(course, activeChapter))
  const ref = useRef(null)

  useEffect(() => setExpanded(initial(course, activeChapter)), [course.slug])
  useEffect(() => {
    if (activeChapter) setExpanded((e) => ({ ...e, [activeChapter]: true }))
  }, [activeChapter])
  useEffect(() => {
    const el = ref.current?.querySelector('.is-active')
    if (el) el.scrollIntoView({ block: 'nearest' })
  }, [activePath, open])

  return (
    <aside className={`lod-sidebar${open ? ' is-open' : ''}`} ref={ref} aria-label={ui.course.sidebar}>
      <a className={`lod-sb-course${activePath === course.slug ? ' is-active' : ''}`} href={href(course.slug)}>
        {course.title}
      </a>
      <ol className="lod-sb-chapters">
        {course.chapters.map((ch, i) => {
          const isOpen = !!expanded[ch.slug]
          const chRoute = `${course.slug}/${ch.slug}`
          return [
            // 部名（章的 part）：这一部的第一章之前
            startsPart(course.chapters, i) && (
              <li key={`part-${ch.slug}`} className="lod-sb-part" lang={htmlLang(course.lang)}>
                {ch.part}
              </li>
            ),
            <li key={ch.slug} className={`lod-sb-chapter${isOpen ? ' is-expanded' : ''}`}>
              <div className="lod-sb-chrow">
                <a className={`lod-sb-chlink${activePath === chRoute ? ' is-active' : ''}`} href={href(chRoute)}>
                  <span className="lod-sb-num">{ch.number}</span>
                  {ch.title}
                </a>
                <button
                  type="button"
                  className="lod-sb-toggle"
                  aria-expanded={isOpen}
                  aria-label={isOpen ? ui.course.fold(ch.number) : ui.course.unfold(ch.number)}
                  onClick={() => setExpanded((e) => ({ ...e, [ch.slug]: !isOpen }))}
                >
                  <IconChevron open={isOpen} />
                </button>
              </div>
              {isOpen && (
                <ol className="lod-sb-sections">
                  {ch.sections.map((s) => {
                    const r = `${chRoute}/${s.slug}`
                    return (
                      <li key={s.slug}>
                        <a
                          className={`lod-sb-link${s.status === 'stub' ? ' is-stub' : ''}${activePath === r ? ' is-active' : ''}`}
                          href={href(r)}
                          aria-current={activePath === r ? 'page' : undefined}
                        >
                          <span className="lod-sb-num">{s.number}</span>
                          {s.title}
                        </a>
                      </li>
                    )
                  })}
                </ol>
              )}
            </li>,
          ]
        })}
      </ol>
    </aside>
  )
}

function initial(course, activeChapter) {
  const e = {}
  for (const ch of course.chapters) e[ch.slug] = ch.slug === activeChapter || ch.sections.some((s) => s.status === 'written')
  return e
}
