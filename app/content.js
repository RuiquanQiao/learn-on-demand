// 按需加载的课程内容（见 lib/split.mjs）：网页内联的只有课程结构，
// 某门课程各节的正文、目录、导出用的 Markdown、修订记录在第一次进入这门课程时加载，搜索索引在第一次打开搜索时加载。
// 文件是普通脚本（双击打开的本地网页同样能加载），加载后调用 window.__lodData(键, 数据)。
import { useEffect, useSyncExternalStore } from 'react'
import content from 'virtual:lod-content'

export default content

const data = new Map() // 键 → 数据
const failed = new Set()
const loading = new Map() // 键 → script 元素
const listeners = new Set()
const emit = () => listeners.forEach((f) => f())
const subscribe = (f) => (listeners.add(f), () => listeners.delete(f))

window.__lodData = (key, value) => {
  data.set(key, value)
  loading.delete(key)
  emit()
}

const fileOf = (key) => (key === 'search' ? content.files?.search : content.files?.courses[key.slice('course:'.length)])

/** 开始加载（已加载或正在加载时不重复）；加载失败后再次调用会重试 */
export function request(key) {
  if (data.has(key) || loading.has(key)) return
  const file = fileOf(key)
  failed.delete(key)
  if (!file) {
    failed.add(key)
    emit()
    return
  }
  const s = document.createElement('script')
  s.src = file
  s.async = true
  s.onerror = () => {
    loading.delete(key)
    s.remove()
    failed.add(key)
    emit()
  }
  loading.set(key, s)
  document.head.appendChild(s)
  emit()
}

const stateOf = (key) => (data.has(key) ? 'ready' : failed.has(key) ? 'failed' : 'loading')

/**
 * 取得按需加载的数据，没有时开始加载。
 * @param {string|null} key course:<slug> 或 search；为 null 时不加载
 * @returns {{ state: 'ready'|'loading'|'failed'|'none', data: any, retry: () => void }}
 */
export function useLazy(key) {
  const state = useSyncExternalStore(subscribe, () => (key ? stateOf(key) : 'none'))
  useEffect(() => {
    if (key) request(key)
  }, [key])
  return { state, data: key ? data.get(key) : undefined, retry: () => key && request(key) }
}

/** 某节的数据（html、outline、md、rev）；所在课程尚未加载时为 undefined */
export function pageOf(route) {
  if (!route) return undefined
  return data.get(`course:${route.split('/')[0]}`)?.[route]
}

/** 某门课程的全部节数据；尚未加载时为 undefined */
export const coursePages = (slug) => data.get(`course:${slug}`)

/** 订阅加载进度（供 useSyncExternalStore 使用） */
export { subscribe }
