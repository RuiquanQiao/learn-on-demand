// 阅读设置：配色、正文字体、字号、外观。保存在浏览器本地（localStorage）。
// 「跟随课程」表示使用 AI 新建课程时为该课程选定的配色与字体。
import { useEffect, useState } from 'react'

import { LOCALES } from './i18n.js'
import { loadPrivateFont } from './private.js'

const KEY = 'lod-settings'

// 各项的名称与说明在 app/locales/ 的 settings 中，按 value 对应
export const SCHEMES = [
  { value: 'course' },
  { value: 'green', swatch: ['#1f6b52', '#e9f3ee'] },
  { value: 'indigo', swatch: ['#3346b8', '#d48806'] },
  { value: 'mono', swatch: ['#000000', '#ffffff'] },
]
export const FONTS = ['course', 'hei', 'song', 'kai', 'cmu'].map((value) => ({ value }))
export const SIZES = [16, 17, 18, 20].map((value) => ({ value }))
export const THEMES = ['auto', 'light', 'dark'].map((value) => ({ value }))
// 界面语言：auto 按学习数据目录的 lang 或浏览器的语言决定（见 app/i18n.js）
export const LANGS = ['auto', ...Object.keys(LOCALES)].map((value) => ({ value }))
export const DEFAULTS = { scheme: 'course', font: 'course', size: 17, theme: 'auto', lang: 'auto' }

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}')
    const pick = (list, v, d) => (list.some((o) => o.value === v) ? v : d)
    return {
      scheme: pick(SCHEMES, s.scheme, DEFAULTS.scheme),
      font: pick(FONTS, s.font, DEFAULTS.font),
      size: pick(SIZES, s.size, DEFAULTS.size),
      theme: pick(THEMES, s.theme, DEFAULTS.theme),
      lang: pick(LANGS, s.lang, DEFAULTS.lang),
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
  loadPrivateFont(key)
}
