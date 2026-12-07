// 学习记录的存储：目前保存在浏览器的 localStorage 中。
// 日后加入多设备同步时只需替换本文件中的 read / write，界面与统计逻辑（lib/progress.mjs）不变。
import { useSyncExternalStore } from 'react'
import content from 'virtual:lod-content'
import { emptyProgress, setStatus as apply, parseProgress, mergeProgress, migrateKeys, allPoints } from '../lib/progress.mjs'

const KEY = 'lod-progress'
const listeners = new Set()
let current = read()

function read() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return emptyProgress()
    const p = parseProgress(raw)
    // 旧版本按标题锚点记录，读取时换成固定 ID 并写回
    const migrated = migrateKeys(p, allPoints(content.courses))
    if (migrated) localStorage.setItem(KEY, JSON.stringify(migrated))
    return migrated || p
  } catch {
    return emptyProgress()
  }
}
function write(p) {
  current = p
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    // 存储空间不足或被禁用时，本次会话内仍然有效
  }
  listeners.forEach((f) => f())
}

// 其他标签页修改记录时同步
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      current = read()
      listeners.forEach((f) => f())
    }
  })

const subscribe = (f) => (listeners.add(f), () => listeners.delete(f))
export const useProgress = () => useSyncExternalStore(subscribe, () => current)

export function setPointStatus(key, status) {
  write(apply(current, key, status))
}

export function exportProgress() {
  const blob = new Blob([JSON.stringify(current, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  const d = new Date()
  a.download = `学习记录-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** 导入备份并与现有记录合并；返回合并后的记录，格式错误时抛出带中文说明的错误 */
export async function importProgress(file) {
  const imported = parseProgress(await file.text())
  const merged = mergeProgress(current, migrateKeys(imported, allPoints(content.courses)) || imported)
  write(merged)
  return merged
}
