import { useEffect, useState } from 'react'
import content, { useLazy, requestSearch } from './content.js'
import { useRoute, resolve, href } from './route.js'
import { Gallery, CourseHome, ChapterHome, SectionPage, SectionLoading, Missing, CourseBand } from './Pages.jsx'
import Sidebar from './Sidebar.jsx'
import { AsideOutline, OutlineDropdown } from './Outline.jsx'
import Search from './Search.jsx'
import SettingsPanel from './SettingsPanel.jsx'
import { useSettings, useDark, loadFont } from './settings.js'
import { ProgressPage, Toaster } from './Progress.jsx'
import { FootprintPage } from './Footprint.jsx'
import { RevisionButton, RevisionPanel } from './Revisions.jsx'
import { QuestionPage, QuestionLoading } from './QuestionPage.jsx'
import { ShareButton } from './ShareMenu.jsx'
import { TipLayer } from './Popover.jsx'
import ImageViewer from './ImageViewer.jsx'
import { sealed, LockButton, LockDialog } from './Private.jsx'
import { watchAssets } from './private.js'
import { formerMap } from '../lib/formerly.mjs'
import { IconButton, IconSearch, IconSun, IconMoon, IconMenu, IconType } from './icons.jsx'
import { ui, locale, applyLang } from './i18n.js'
import { BrandLink, Colophon } from './Brand.jsx'

// 公式共用的字形轮廓，全站只定义一次；正文公式中用 <use href="#mjg-…"> 引用（见 lib/math.mjs）
const GLYPH_DEFS = Object.entries(content.glyphs || {})
  .map(([id, d]) => `<path id="${id}" d="${d}" style="stroke-width: 3;"/>`)
  .join('')

// 课程改名或合并前的旧课程名 → 现在的课程名（课程 index.md 的 formerly）
const FORMER = formerMap(content.courses)

function scrollToAnchor(anchor) {
  const el = anchor && document.getElementById(anchor)
  if (el) el.scrollIntoView()
  else window.scrollTo(0, 0)
}

export default function App() {
  const route = useRoute(FORMER)
  const page = resolve(content.courses, route.parts, content.questions)
  const [settings, update] = useSettings()
  // 在渲染任何文字之前确定界面语言；本组件重新渲染时整个界面随之更新
  applyLang(settings.lang)
  const dark = useDark(settings.theme)
  const toggleDark = () => update({ theme: dark ? 'light' : 'dark' })
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  // 本课程各节的正文等在第一次进入这门课程时加载（见 app/content.js）
  // 问题页的正文同样按需加载（键为 course:questions）
  const lazy = useLazy(page.kind === 'question' ? 'course:questions' : page.course && page.kind !== 'missing' ? `course:${page.course.slug}` : null)
  const hasDoc = page.kind === 'section' || page.kind === 'question'
  const pageData = hasDoc && lazy.state === 'ready' ? lazy.data[route.path] : null
  const ready = !hasDoc || !!pageData

  // 应用阅读设置：课程主题（跟随课程时）或用户选定的配色与字体
  const course = page.course && page.kind !== 'missing' ? page.course : null
  const font = settings.font === 'course' ? course?.font || 'hei' : settings.font
  useEffect(() => {
    const el = document.documentElement
    el.classList.toggle('dark', dark)
    el.dataset.scheme = settings.scheme
    el.dataset.font = font
    el.style.setProperty('--fs', settings.size + 'px')
    el.style.setProperty('--course', course?.color || '#2f6b55')
    // 界面始终使用思源黑体，与正文选用的字体无关
    loadFont('hei')
    loadFont(font)
    // 宋体方案的标题使用黑体粗体，已包含在宋体字体文件中
  }, [dark, settings.scheme, settings.size, font, course?.color])

  // 换页时回到顶部或跳到指定小标题；关闭抽屉
  useEffect(() => {
    setDrawerOpen(false)
  }, [route.path, route.anchor])
  // 节的正文加载完成后才能跳到小标题
  useEffect(() => {
    if (ready) requestAnimationFrame(() => scrollToAnchor(route.anchor))
  }, [route.path, route.anchor, ready])

  useEffect(() => {
    const titles = {
      gallery: ui.nav.courses,
      progress: ui.nav.progress,
      footprint: ui.nav.footprint,
      course: page.course?.title,
      chapter: page.chapter && `${ui.chapter(page.chapter.number)} ${page.chapter.title}`,
      section: page.section && `${page.section.number} ${page.section.title}`,
      question: page.question?.title,
      missing: ui.nav.missing,
    }
    document.title = `${titles[page.kind]} | ${ui.name}`
    document.documentElement.lang = ui.htmlLang
  }, [route.path, locale])

  useEffect(() => {
    const onKey = (e) => {
      const k = e.key.toLowerCase()
      const typing = /^(input|textarea|select)$/i.test(document.activeElement?.tagName || '')
      if ((e.ctrlKey || e.metaKey) && k === 'k') {
        e.preventDefault()
        setSearchOpen(true)
      } else if (k === '/' && !typing && !searchOpen) {
        e.preventDefault()
        setSearchOpen(true)
      } else if (k === 'escape') setDrawerOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [searchOpen])

  // 私密课程的图片与演示：解锁后才有地址，随页面内容填入
  useEffect(watchAssets, [])

  const inCourse = page.course && page.kind !== 'missing'
  const sectionRoute = page.kind === 'section' && pageData?.rev ? route.path : null

  // 本页操作（修订记录、分享与导出）放在顶栏，与站点导航分开
  let pageTools = null
  if (page.kind === 'section')
    pageTools = (
      <>
        {sectionRoute && <RevisionButton route={sectionRoute} />}
        <ShareButton course={page.course} route={route.path} title={`${page.section.number} ${page.section.title}`} />
      </>
    )
  else if (page.kind === 'course')
    pageTools = <ShareButton course={page.course} route={page.course.slug} title={page.course.title} section={false} />

  return (
    <div className={`lod-app${inCourse ? ' has-sidebar' : ''}${page.kind === 'question' ? ' is-qpage' : ''}${pageData?.outline.length ? ' has-outline' : ''}`}>
      <header className={`lod-top${sealed ? ' has-lock' : ''}`}>
        <BrandLink />
        {pageTools && <div className="lod-top-tools">{pageTools}</div>}
        <nav className="lod-top-nav" aria-label={ui.nav.label}>
          <button type="button" className="lod-search-btn" onClick={() => setSearchOpen(true)} onPointerEnter={requestSearch} onFocus={requestSearch} aria-label={ui.nav.search}>
            <IconSearch size="text" />
            <span className="lod-search-btn-text">{ui.nav.search}</span>
            <kbd>Ctrl K</kbd>
          </button>
          <a className={`lod-top-link lod-top-home${page.kind === 'gallery' ? ' is-current' : ''}`} href="#/">
            {ui.nav.courses}
          </a>
          <a className={`lod-top-link${page.kind === 'progress' ? ' is-current' : ''}`} href="#/progress">
            {ui.nav.progress}
          </a>
          <a className={`lod-top-link lod-top-fp${page.kind === 'footprint' ? ' is-current' : ''}`} href="#/footprint">
            {ui.nav.footprint}
          </a>
          <LockButton />
          <IconButton icon={IconType} label={ui.nav.settings} className="lod-set-btn" onClick={() => setSettingsOpen(!settingsOpen)} aria-expanded={settingsOpen} />
          <IconButton icon={dark ? IconSun : IconMoon} label={dark ? ui.nav.toLight : ui.nav.toDark} className="lod-theme-btn" onClick={toggleDark} />
        </nav>
      </header>

      {inCourse && <CourseBand course={page.course} />}

      {(inCourse || page.kind === 'question') && (
        <div className="lod-subbar">
          {inCourse && (
            <button type="button" className="lod-drawer-btn" onClick={() => setDrawerOpen(true)} aria-expanded={drawerOpen}>
              <IconMenu size="text" />
              {ui.toc}
            </button>
          )}
          {/* 正文左侧放不下状态按钮时，当前知识点的状态按钮放在这里 */}
          <div className="lod-subbar-kp" id="lod-subbar-kp" />
          {pageData?.outline.length > 0 && <OutlineDropdown route={route} outline={pageData.outline} />}
        </div>
      )}

      <div className="lod-body">
        {inCourse && (
          <>
            <Sidebar course={page.course} activePath={route.path} open={drawerOpen} />
            {drawerOpen && <div className="lod-backdrop" onClick={() => setDrawerOpen(false)} />}
          </>
        )}
        <main className="lod-main" id="main">
          {page.kind === 'gallery' && <Gallery courses={content.courses} />}
          {page.kind === 'course' && <CourseHome course={page.course} />}
          {page.kind === 'chapter' && <ChapterHome course={page.course} chapter={page.chapter} />}
          {page.kind === 'section' && (pageData ? <SectionPage {...page} html={pageData.html} /> : <SectionLoading {...page} failed={lazy.state === 'failed'} retry={lazy.retry} />)}
          {page.kind === 'question' &&
            (pageData ? <QuestionPage question={page.question} html={pageData.html} /> : <QuestionLoading question={page.question} failed={lazy.state === 'failed'} retry={lazy.retry} />)}
          {page.kind === 'progress' && <ProgressPage />}
          {page.kind === 'footprint' && <FootprintPage />}
          {page.kind === 'missing' && <Missing course={page.course} />}
          {['gallery', 'progress', 'footprint'].includes(page.kind) && <Colophon />}
        </main>
        {pageData?.outline.length > 0 && <AsideOutline route={route} outline={pageData.outline} />}
      </div>

      {settingsOpen && <SettingsPanel settings={settings} update={update} course={course} onClose={() => setSettingsOpen(false)} />}
      {sectionRoute && <RevisionPanel key={sectionRoute} route={sectionRoute} />}
      <LockDialog />
      <Toaster />
      <ImageViewer />
      <TipLayer />
      {GLYPH_DEFS && <svg className="lod-glyphs" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: `<defs>${GLYPH_DEFS}</defs>` }} />}
      {searchOpen && <Search onClose={() => setSearchOpen(false)} />}
    </div>
  )
}

