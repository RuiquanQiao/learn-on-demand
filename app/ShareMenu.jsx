// 分享与导出：复制线上链接、下载 Markdown 文件、打印或另存为 PDF（浏览器打印对话框中选择「另存为 PDF」）。
// 链接一律给线上网址：即使在本地双击打开的网页中复制，发给别人也能直接打开。
import { useCallback, useEffect, useRef, useState } from 'react'
import { Menu, useDismiss } from './Popover.jsx'
import content, { pageOf, coursePages } from './content.js'
import { onlineUrl, courseMarkdown, safeFileName, setSite, SITE_URL } from '../lib/export.mjs'
import { showToast } from './Progress.jsx'
import { IconButton, IconShare } from './icons.jsx'
import { ui } from './i18n.js'

setSite(content.site)

function download(name, text) {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = safeFileName(name) + '.md'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // 剪贴板接口不可用时（部分浏览器的本地文件页面）改用选中复制
    const t = document.createElement('textarea')
    t.value = text
    t.setAttribute('readonly', '')
    t.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.append(t)
    t.select()
    const ok = document.execCommand('copy')
    t.remove()
    return ok
  }
}

/** 打印本节；打印期间把网页标题换成「节号 标题」，另存为 PDF 时作为默认文件名 */
function printPage(title) {
  const old = document.title
  document.title = safeFileName(title)
  const restore = () => {
    document.title = old
    window.removeEventListener('afterprint', restore)
  }
  window.addEventListener('afterprint', restore)
  window.print()
}

/**
 * 顶栏的「分享」按钮与菜单。
 * @param {{ course: object, route: string, title: string, section?: boolean }} props
 *   section 为真时针对本节；否则针对整门课程（复制链接与导出 Markdown）
 */
export function ShareButton({ course, route, title, section = true }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(open, close, ref)
  useEffect(() => setOpen(false), [route])

  // 本课程的内容加载完成之前没有可导出的 Markdown，菜单中暂不显示该项
  const md = section ? pageOf(route)?.md : coursePages(course.slug) ? courseMarkdown(course, (r) => pageOf(r)?.md) : null
  const act = (fn) => () => {
    setOpen(false)
    fn()
  }
  const copy = async () => {
    // 学习数据目录未配置线上网址时，复制当前网页的地址
    const url = SITE_URL ? onlineUrl(route) : location.href.split('#')[0] + '#/' + route
    const ok = await copyText(url)
    showToast(ok ? { title: ui.share.copied, detail: url } : { title: ui.share.copyFailed, detail: url })
  }
  const items = [
    { key: 'copy', label: ui.share.copy, note: SITE_URL ? (course.private ? ui.share.copyPrivate : ui.share.copyOnline) : ui.share.copyLocal, onSelect: act(copy) },
    md && { key: 'md', label: ui.share.markdown, note: section ? ui.share.markdownSection : ui.share.markdownCourse, onSelect: act(() => download(title, md)) },
    section && md && { key: 'pdf', label: ui.share.print, note: ui.share.printNote, onSelect: act(() => printPage(title)) },
  ].filter(Boolean)

  return (
    <div className="lod-top-pop" ref={ref}>
      <IconButton icon={IconShare} label={ui.share.button} className="lod-share-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} />
      {open && <Menu label={section ? ui.share.section : ui.share.course} items={items} align="right" className="lod-share-menu" />}
    </div>
  )
}
