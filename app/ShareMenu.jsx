// 分享与导出：复制线上链接、下载 Markdown 文件、打印或另存为 PDF（浏览器打印对话框中选择「另存为 PDF」）。
// 链接一律给线上网址：即使在本地双击打开的网页中复制，发给别人也能直接打开。
import { useCallback, useEffect, useRef, useState } from 'react'
import { Menu, useDismiss } from './Popover.jsx'
import content, { pageOf, coursePages } from './content.js'
import { onlineUrl, courseMarkdown, safeFileName, setSite, SITE_URL } from '../lib/export.mjs'
import { showToast } from './Progress.jsx'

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
    showToast(ok ? { title: '已复制链接', detail: url } : { title: '无法复制链接', detail: url })
  }
  const items = [
    { key: 'copy', label: '复制链接', note: SITE_URL ? '线上网址，他人可直接打开' : '本网页的地址', onSelect: act(copy) },
    md && { key: 'md', label: '导出为 Markdown', note: section ? '本节正文与参考教材' : '已编写的各节，按目录顺序合并', onSelect: act(() => download(title, md)) },
    section && md && { key: 'pdf', label: '打印或导出为 PDF', note: '在打印对话框中选择「另存为 PDF」', onSelect: act(() => printPage(title)) },
  ].filter(Boolean)

  return (
    <div className="lod-top-pop" ref={ref}>
      <button
        type="button"
        className="lod-top-btn lod-share-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        data-tip-narrow="分享"
        onClick={() => setOpen((o) => !o)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 15V3.5M8 7.2l4-3.9 4 3.9M5 12.5V20h14v-7.5" />
        </svg>
        <span className="lod-top-btn-text">分享</span>
      </button>
      {open && <Menu label={section ? '分享本节' : '分享课程'} items={items} align="right" className="lod-share-menu" />}
    </div>
  )
}
