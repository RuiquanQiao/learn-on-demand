// 阅读设置：配色、正文字体、字号、外观。保存在浏览器本地（localStorage）。
// 「跟随课程」表示使用 AI 新建课程时为该课程选定的配色与字体。
import { useEffect, useState } from 'react'

const KEY = 'lod-settings'

export const SCHEMES = [
  { value: 'course', label: '跟随课程' },
  { value: 'green', label: '墨绿', swatch: ['#1f6b52', '#e9f3ee'] },
  { value: 'indigo', label: '靛蓝与琥珀', swatch: ['#3346b8', '#d48806'] },
  { value: 'mono', label: '黑白', swatch: ['#000000', '#ffffff'] },
]
export const FONTS = [
  { value: 'course', label: '跟随课程', note: '各课程自有的字体' },
  { value: 'hei', label: '思源黑体', note: '无衬线，屏幕显示最清晰' },
  { value: 'song', label: '思源宋体', note: '衬线，近似印刷书籍' },
  { value: 'kai', label: '霞鹜文楷', note: '手写风格' },
  { value: 'cmu', label: 'Computer Modern', note: 'LaTeX 默认字体' },
]
export const SIZES = [
  { value: 16, label: '小' },
  { value: 17, label: '中' },
  { value: 18, label: '大' },
  { value: 20, label: '特大' },
]
export const THEMES = [
  { value: 'auto', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]
export const DEFAULTS = { scheme: 'course', font: 'course', size: 17, theme: 'auto' }

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}')
    const pick = (list, v, d) => (list.some((o) => o.value === v) ? v : d)
    return {
      scheme: pick(SCHEMES, s.scheme, DEFAULTS.scheme),
      font: pick(FONTS, s.font, DEFAULTS.font),
      size: pick(SIZES, s.size, DEFAULTS.size),
      theme: pick(THEMES, s.theme, DEFAULTS.theme),
    }
  } catch {
    return { ...DEFAULTS }
  }
}

export function useSettings() {
  const [settings, setSettings] = useState(loadSettings)
  const update = (patch) =>
    setSettings((s) => {
      const next = { ...s, ...patch }
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {}
      return next
    })
  return [settings, update]
}

/** 跟随系统时，监听系统深浅色变化 */
export function useDark(theme) {
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
  const [systemDark, setSystemDark] = useState(() => !!mq?.matches)
  useEffect(() => {
    if (!mq) return
    const on = (e) => setSystemDark(e.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return theme === 'dark' || (theme === 'auto' && systemDark)
}

/** 按需加载字体文件 fonts/<key>.js（普通脚本，双击打开时也能加载） */
const loaded = new Set()
export function loadFont(key) {
  if (loaded.has(key)) return
  loaded.add(key)
  const s = document.createElement('script')
  s.src = `fonts/${key}.js`
  s.dataset.lodFont = key
  document.head.appendChild(s)
}
