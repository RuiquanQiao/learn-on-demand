// 纯函数，Node 与浏览器两端共用。

/** 把 { source, loc } 格式化为一行引用。source 未定义时原样显示，便于发现问题。 */
export function formatRef(course, ref) {
  const src = course.sources?.[ref.source]
  if (!src) return `${ref.source}${ref.loc ? '，' + ref.loc : ''}`
  // 英文课程用英文标点：书名加直引号（中文字体中的弯引号是全角宽度），逗号分隔
  const en = course.lang === 'en'
  const parts = []
  if (src.authors) parts.push(src.authors)
  parts.push(en ? `"${src.title}"` : `《${src.title}》`)
  if (src.edition) parts.push(src.edition)
  if (ref.loc) parts.push(ref.loc)
  let s = parts.join(en ? ', ' : '，')
  if (ref.note) s += en ? ` (${ref.note})` : `（${ref.note}）`
  return s
}

/** 2026-12-06 → 2026 年 12 月 6 日 */
export function formatDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '')
  if (!m) return iso || ''
  return `${m[1]} 年 ${Number(m[2])} 月 ${Number(m[3])} 日`
}

/** 课程可用的正文字体 */
/** 课程正文的语言：只决定 AI 用什么语言编写正文，界面始终为中文。 */
export const COURSE_LANGS = { zh: '中文', en: 'English' }
export const COURSE_FONTS = { song: '思源宋体', kai: '霞鹜文楷', hei: '思源黑体', cmu: 'Computer Modern' }

/** WCAG 对比度。color 为 #rrggbb */
export function contrast(a, b = '#ffffff') {
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    const f = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

export const PALETTE = ['#2f6b55', '#2f4a8a', '#6a3d6e', '#9a4b2f', '#2a6a73', '#7a5e1c']

/** 课程未指定配色时，按 slug 固定取一个颜色 */
export function fallbackColor(slug) {
  let h = 0
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}
