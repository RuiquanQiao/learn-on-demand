// 路由放在网址的 # 之后（例如 #/computer-networks/security/ipsec-vpn#小标题），
// 因此同一个 index.html 双击打开和放在线上都能用，不需要服务器配合。
import { useEffect, useState } from 'react'

function safeDecode(s) {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

export function parseHash(hash) {
  const raw = String(hash || '').replace(/^#/, '')
  const i = raw.indexOf('#')
  const pathPart = i >= 0 ? raw.slice(0, i) : raw
  const anchor = i >= 0 ? safeDecode(raw.slice(i + 1)) : ''
  const parts = safeDecode(pathPart).split('/').filter(Boolean)
  return { path: parts.join('/'), parts, anchor }
}

export const href = (route, anchor) => `#/${route}${anchor ? '#' + anchor : ''}`

export function useRoute() {
  const [route, setRoute] = useState(() => parseHash(location.hash))
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

/** 把路由解析为页面：课程墙、课程、章、节、问题页（questions/<ID>），或未找到。 */
export function resolve(courses, parts, questions = []) {
  if (parts.length === 0) return { kind: 'gallery' }
  if (parts.length === 1 && parts[0] === 'progress') return { kind: 'progress' }
  if (parts.length === 1 && parts[0] === 'footprint') return { kind: 'footprint' }
  if (parts[0] === 'questions') {
    const question = parts.length === 2 && questions.find((q) => q.id === parts[1])
    return question ? { kind: 'question', question } : { kind: 'missing' }
  }
  const course = courses.find((c) => c.slug === parts[0])
  if (!course || parts.length > 3) return { kind: 'missing' }
  if (parts.length === 1) return { kind: 'course', course }
  const chapter = course.chapters.find((c) => c.slug === parts[1])
  if (!chapter) return { kind: 'missing', course }
  if (parts.length === 2) return { kind: 'chapter', course, chapter }
  const section = chapter.sections.find((s) => s.slug === parts[2])
  if (!section) return { kind: 'missing', course }
  return { kind: 'section', course, chapter, section }
}
