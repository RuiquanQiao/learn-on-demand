// 学习记录的存储：目前保存在浏览器的 localStorage 中。
// 日后加入多设备同步时只需替换本文件中的 read / write，界面与统计逻辑（lib/progress.mjs）不变。
import { useSyncExternalStore } from 'react'
import content from 'virtual:lod-content'
import { emptyProgress, setStatus as apply, parseProgress, mergeProgress, migrateKeys, renameCourseKeys, allPoints } from '../lib/progress.mjs'
import { formerMap } from '../lib/formerly.mjs'
import { ui } from './i18n.js'

const KEY = 'lod-progress'
const listeners = new Set()
let current = read()

/**
 * 读取或导入时改写旧的记录键；无需改动时返回 null。
 * 先把改名或合并前的旧课程名换成新课程名（课程 index.md 的 formerly），再把旧版按标题锚点记录的键换成固定 ID。
 */
function migrate(p) {
  const renamed = renameCourseKeys(p, formerMap(content.courses))
  const migrated = migrateKeys(renamed || p, allPoints(content.courses))
  return migrated || renamed
}

function read() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return emptyProgress()
    const p = parseProgress(raw)
    const migrated = migrate(p)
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
  a.download = `${ui.progress.file}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** 导入备份并与现有记录合并；返回合并后的记录，格式错误时抛出带 code 的错误（见 parseProgress） */
export async function importProgress(file) {
  const imported = parseProgress(await file.text())
  const merged = mergeProgress(current, migrate(imported) || imported)
  write(merged)
  return merged
}
