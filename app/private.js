// 私密内容的解锁（线上版本）。index.html 只含公开部分与解密所需的公开参数（content.sealed：盐、迭代次数、
// 校验用的密文、完整内容的文件名）；密文在 private/ 下，格式见 lib/seal.mjs，由 lib/private.mjs 生成。
//
// 网页启动时，内容模块（virtual:lod-content）先等 openSealed：本标签页已解锁，或此设备记住了解锁状态时，
// 解密完整内容并以它启动，此后目录、搜索、修订记录与普通课程完全相同；否则以公开部分启动。
// 解锁与重新锁定都重新载入网页，因此锁定后内存中不留任何私密内容。
//   本标签页：解出的密钥存在 sessionStorage，关闭标签页即失效；
//   记住此设备：IndexedDB 中存不可导出的密钥对象（读不回密码）。每次发布换新的盐，凭它可重新解出密钥，不必再次输入密码。
import { canDecrypt, normalizePassword, passwordKey, deriveBits, aesKey, openJson, openBytes, toBase64, fromBase64 } from '../lib/seal.mjs'
import { LOCALES, pickLocale } from './locale-pick.js'

let info = null
let assets = {}
let fonts = {}
let key = null
let remembered = false

// 同一域名下可能有几个这样的网站（如 GitHub Pages 的不同仓库），按所在目录分开
const SITE = location.pathname.replace(/[^/]*$/, '')
const SESSION = `lod-private:${SITE}`

/* ---------- 密文文件：普通脚本，执行后调用 window.__lodSealed(文件名, 密文) ---------- */
const waiting = new Map()
window.__lodSealed = (name, text) => waiting.get(name)?.(text)
const fetchSealed = (name) =>
  new Promise((resolve, reject) => {
    const s = document.createElement('script')
    const end = () => {
      waiting.delete(name)
      s.remove()
    }
    waiting.set(name, (text) => (end(), resolve(text)))
    s.src = name
    s.async = true
    s.onerror = () => (end(), reject(new Error(`cannot load ${name}`)))
    document.head.appendChild(s)
  })

export const isSealed = (file) => file.startsWith('private/')
/** 加载并解密一份数据；role 为它的用途，与加密时相同 */
export const loadSealed = async (file, role) => openJson(key, role, await fetchSealed(file))

/* ---------- 此设备上保存的解锁状态 ---------- */
const db = (mode, fn) =>
  new Promise((resolve, reject) => {
    const r = indexedDB.open('lod-private', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('keys')
    r.onerror = () => reject(r.error)
    r.onsuccess = () => {
      const t = r.result.transaction('keys', mode)
      const q = fn(t.objectStore('keys'))
      t.oncomplete = () => (r.result.close(), resolve(q.result))
      t.onerror = t.onabort = () => (r.result.close(), reject(t.error))
    }
  })
const attempt = async (fn) => {
  try {
    return await fn()
  } catch {
    return undefined // 存储被禁用或不可用时，按没有保存处理
  }
}
const forget = () => attempt(() => db('readwrite', (s) => s.delete(SITE)))

const verify = async (k) => {
  try {
    return (await openJson(k, 'check', info.check)) === 1
  } catch {
    return false
  }
}

async function savedKey() {
  const s = await attempt(() => JSON.parse(sessionStorage.getItem(SESSION) || 'null'))
  const r = await attempt(() => db('readonly', (o) => o.get(SITE)))
  remembered = !!r
  if (s?.salt === info.salt) {
    const k = await aesKey(fromBase64(s.key))
    if (await verify(k)) return k
  }
  if (!r) return null
  if (r.salt === info.salt && (await verify(r.key))) return r.key
  const k = await aesKey(await deriveBits(r.material, info.salt, info.iterations))
  if (await verify(k)) {
    await attempt(() => db('readwrite', (o) => o.put({ ...r, salt: info.salt, key: k }, SITE)))
    return k
  }
  // 密码已更换：保存的状态不再有效
  remembered = false
  await forget()
  return null
}

/** 解密期间的提示；很快完成时不显示 */
function boot(main) {
  const timer = setTimeout(() => {
    let lang
    try {
      lang = JSON.parse(localStorage.getItem('lod-settings') || '{}').lang
    } catch {
      // 存储被禁用
    }
    const p = document.createElement('p')
    p.className = 'lod-boot lod-loading'
    p.setAttribute('role', 'status')
    p.textContent = LOCALES[pickLocale(lang, main.lang)].lock.opening
    document.getElementById('app').replaceChildren(p)
  }, 300)
  return () => {
    clearTimeout(timer)
    document.getElementById('app').replaceChildren()
  }
}

/** 网页启动时调用：已解锁时返回完整内容，否则返回公开部分。sealed.open 为已解锁；sealed.failed 为已有密钥但无法加载 */
export async function openSealed(main) {
  info = main.sealed
  if (!canDecrypt()) return main
  const done = boot(main)
  try {
    key = await savedKey()
    if (!key) return main
    const full = await loadSealed(info.main, 'main')
    assets = full.assets
    fonts = full.fonts
    return { ...full, sealed: { ...info, open: true, remembered } }
  } catch {
    key = null
    return { ...main, sealed: { ...info, failed: true } }
  } finally {
    done()
  }
}

/**
 * 用密码解锁；成功后重新载入网页，停留在原来的页面。
 * @returns {Promise<'empty'|'unsupported'|'wrong'|'ok'>}
 */
export async function unlock(password, remember) {
  if (!canDecrypt()) return 'unsupported'
  if (!normalizePassword(password)) return 'empty'
  const material = await passwordKey(password)
  const bits = await deriveBits(material, info.salt, info.iterations)
  const k = await aesKey(bits)
  if (!(await verify(k))) return 'wrong'
  await attempt(() => sessionStorage.setItem(SESSION, JSON.stringify({ salt: info.salt, key: toBase64(bits) })))
  if (remember) await attempt(() => db('readwrite', (s) => s.put({ material, salt: info.salt, key: k }, SITE)))
  else await forget()
  location.reload()
  return 'ok'
}

const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(SESSION) : null
const reloadLocked = () => {
  attempt(() => sessionStorage.removeItem(SESSION))
  // 回到首页：当前页面可能是私密内容，它的地址不留在地址栏中
  history.replaceState(null, '', '#/')
  location.reload()
}
// 在一个标签页中重新锁定时，其他标签页一并锁定
if (channel) channel.onmessage = () => key && reloadLocked()

/** 重新锁定：删去此设备上保存的解锁状态，并清空内存 */
export async function lock() {
  await forget()
  channel?.postMessage('lock')
  reloadLocked()
}

/* ---------- 私密附件与字体 ---------- */
const urls = new Map() // 附件路径 → blob 地址
const assetUrl = (path) => {
  if (!urls.has(path)) {
    const { file, type } = assets[path]
    const p = fetchSealed(file)
      .then((text) => openBytes(key, `asset:${path}`, text))
      .then((bytes) => URL.createObjectURL(new Blob([bytes], { type })))
    p.catch(() => urls.delete(path)) // 加载失败的，下次出现时重试
    urls.set(path, p)
  }
  return urls.get(path)
}

const ATTRS = { 'data-lod-src': 'src', 'data-lod-href': 'href', 'data-lod-view': 'data-view' }
/** 正文中的私密附件：构建时地址写在 data-lod-* 中（浏览器不会去请求不存在的文件），解密后填入真正的属性 */
function fill() {
  for (const [from, to] of Object.entries(ATTRS))
    for (const el of document.querySelectorAll(`[${from}]`)) {
      const raw = el.getAttribute(from)
      el.removeAttribute(from)
      const path = [raw, attemptDecode(raw)].find((p) => assets[p])
      if (path) assetUrl(path).then((url) => el.setAttribute(to, url), () => {})
    }
}
const attemptDecode = (s) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
/** 解锁后开始处理页面中的私密附件；没有私密附件时不做任何事 */
export function watchAssets() {
  if (!Object.keys(assets).length) return
  fill()
  new MutationObserver(fill).observe(document.body, { childList: true, subtree: true })
}

/** 某套字体中只有私密内容用到的字 */
export async function loadPrivateFont(name) {
  if (!key || !fonts[name]) return
  const css = await attempt(() => loadSealed(fonts[name], `font:${name}`))
  if (!css) return
  const s = document.createElement('style')
  s.dataset.lodFont = `${name}-private`
  s.textContent = css
  document.head.appendChild(s)
}
