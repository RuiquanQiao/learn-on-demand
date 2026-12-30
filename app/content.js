// 按需加载的课程内容（见 lib/split.mjs）：网页内联的只有课程结构，
// 某门课程各节的正文、目录、导出用的 Markdown、修订记录在第一次进入这门课程时加载；
// 搜索的标题索引与各课程的正文在第一次打开搜索时同时开始加载（见 lib/split.mjs）。
// 文件是普通脚本（双击打开的本地网页同样能加载），加载后调用 window.__lodData(键, 数据)。
import { useEffect, useSyncExternalStore } from 'react'
import content from 'virtual:lod-content'
import { isSealed, loadSealed } from './private.js'

export default content

const data = new Map() // 键 → 数据
const failed = new Set()
const loading = new Map() // 正在加载的键
const listeners = new Set()
const emit = () => listeners.forEach((f) => f())
const subscribe = (f) => (listeners.add(f), () => listeners.delete(f))

window.__lodData = (key, value) => {
  data.set(key, value)
  loading.delete(key)
  emit()
}

const fileOf = (key) => {
  const files = content.files
  if (key === 'search') return files?.search
  if (key.startsWith('search:')) return files?.searchText?.[key.slice('search:'.length)]
  return files?.courses[key.slice('course:'.length)]
}

/** 搜索要用到的全部文件的键：标题索引在前，其后为各课程的正文 */
export const searchKeys = () => ['search', ...Object.keys(content.files?.searchText || {}).map((c) => 'search:' + c)]

/** 开始加载搜索要用到的全部文件（已加载的不重复，加载失败的重试） */
export const requestSearch = () => searchKeys().forEach(request)

/**
 * 搜索各文件的加载状态。
 * @returns {{ titles: 'ready'|'loading'|'failed', text: Record<string, any>, loaded: number, failed: number, total: number }}
 *   text 为已加载课程的正文；loaded、failed、total 为课程正文文件的计数
 */
export function useSearchData() {
  const keys = searchKeys()
  // 以各文件状态拼成的字符串作快照，状态不变时不重新渲染
  const snap = useSyncExternalStore(subscribe, () => keys.map(stateOf).join(','))
  useEffect(requestSearch, [])
  const states = snap.split(',')
  const text = {}
  let loaded = 0
  const failedOf = [] // 正文无法加载的课程（问题页为 questions）
  keys.forEach((k, i) => {
    if (i === 0) return
    if (states[i] === 'ready') {
      loaded++
      text[k.slice('search:'.length)] = data.get(k)
    } else if (states[i] === 'failed') failedOf.push(k.slice('search:'.length))
  })
  return { titles: states[0], titleData: data.get('search'), text, loaded, failed: failedOf.length, failedOf, total: keys.length - 1, version: snap }
}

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
  // 私密课程的内容：解锁后才有对应的文件名，加载后在浏览器中解密
  if (isSealed(file)) {
    loading.set(key, true)
    loadSealed(file, key).then(
      (value) => window.__lodData(key, value),
      () => {
        loading.delete(key)
        failed.add(key)
        emit()
      },
    )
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
