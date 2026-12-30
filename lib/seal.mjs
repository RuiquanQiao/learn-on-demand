// 私密内容的加密格式。只用 Web Crypto，构建（Node）与网页（浏览器）共用同一份代码。
// 密钥：密码 → PBKDF2-SHA-256（随机盐，ITERATIONS 次）→ AES-256-GCM。
// 每份数据先 gzip 压缩再加密，每次使用新的随机 IV；附加认证数据为它的用途（如 main、course:<课程>），密文不能互相替换。
// 密文 = base64(IV 12 字节 + 密文与认证标签)。
const { subtle } = globalThis.crypto || {}

export const ITERATIONS = 1_000_000
const IV_BYTES = 12
const enc = new TextEncoder()

/** 当前环境能否解密：浏览器只在 https 或本地文件中提供 crypto.subtle */
export const canDecrypt = () => !!subtle && typeof DecompressionStream === 'function'

/** 密码的统一写法：去掉首尾空白（粘贴时容易带入换行），全角字符与兼容字符归一，两端输入方式不同时仍得到同一个密码 */
export const normalizePassword = (s) => String(s ?? '').normalize('NFKC').trim()

const toBase64 = (bytes) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
export { toBase64, fromBase64 }

const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())

/** 密码 → PBKDF2 的输入密钥，不可导出（网页可把它存进 IndexedDB，但读不回密码） */
export const passwordKey = (password) => subtle.importKey('raw', enc.encode(normalizePassword(password)), 'PBKDF2', false, ['deriveBits'])

/** 输入密钥与盐 → AES 密钥的 32 个字节 */
export const deriveBits = async (material, salt, iterations = ITERATIONS) =>
  new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations }, material, 256))

/** 32 个字节 → 不可导出的 AES 密钥 */
export const aesKey = (bits) => subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt'])

export async function sealBytes(key, role, bytes) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const zipped = await pipe(bytes, new CompressionStream('gzip'))
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(role) }, key, zipped))
  const out = new Uint8Array(IV_BYTES + ct.length)
  out.set(iv)
  out.set(ct, IV_BYTES)
  return toBase64(out)
}

/** 解密；密码不对、数据损坏或用途不符时抛出错误 */
export async function openBytes(key, role, text) {
  const all = fromBase64(text)
  const zipped = await subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, IV_BYTES), additionalData: enc.encode(role) }, key, all.subarray(IV_BYTES))
  return pipe(zipped, new DecompressionStream('gzip'))
}

export const sealJson = (key, role, data) => sealBytes(key, role, enc.encode(JSON.stringify(data)))
export const openJson = async (key, role, text) => JSON.parse(new TextDecoder().decode(await openBytes(key, role, text)))
