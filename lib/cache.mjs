// 构建缓存：一节的渲染结果、修订比较结果按内容存下，下次构建时没改的节直接取用。
// 键由内容算出（正文、路由、编号、各旧版本的 Git 对象），本工具的渲染代码或依赖版本一变，整个缓存目录随之更换，
// 因此取自缓存的结果与重新计算的结果逐字节相同，本地网页与线上网页仍然一致。
// 缓存放在数据仓库的 .git/lod-cache 下：同一仓库的所有工作树共用（新开的会话也不必从头渲染），不会被提交。
// 每条记录一个文件，先写临时文件再改名，多个会话同时构建也不会读到写了一半的记录。
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const LIB = path.dirname(fileURLToPath(import.meta.url))
const sha = (s) => createHash('sha256').update(s).digest('hex')

// 影响渲染结果的依赖（版本号计入缓存版本）
const DEPS = [
  'markdown-it',
  'markdown-it-anchor',
  'markdown-it-container',
  'markdown-it-cjk-friendly',
  'markdown-it-mathjax3',
  'gray-matter',
  'mathjax-full',
  'juice',
  'subset-font',
  '@fontsource/noto-serif-sc',
  '@fontsource/noto-sans-sc',
  '@fontsource/source-serif-4',
  'lxgw-wenkai-webfont',
  'computer-modern',
]

/** 依赖的版本号：从本工具所在位置逐级向上找 node_modules（作为依赖安装时可能被提升），也找 markdown-it-mathjax3 自带的依赖 */
function depVersion(name) {
  for (let dir = LIB; ; dir = path.dirname(dir)) {
    for (const p of [path.join(dir, 'node_modules', name), path.join(dir, 'node_modules', 'markdown-it-mathjax3', 'node_modules', name)]) {
      try {
        return JSON.parse(fs.readFileSync(path.join(p, 'package.json'), 'utf8')).version
      } catch {
        // 不在这一层
      }
    }
    if (path.dirname(dir) === dir) return 'none'
  }
}

// 缓存的结果（渲染、修订比较、字体裁剪）由这几个文件及其引用的本工具文件算出；本工具其他文件（学习足迹、同步等）改动时缓存照常使用
const ROOTS = ['render.mjs', 'history.mjs', 'fonts.mjs', 'cache.mjs']

/** 从 ROOTS 出发，沿 import './x.mjs' 找出缓存结果依赖的全部本工具源文件 */
export function cacheSources() {
  const seen = new Set()
  const visit = (f) => {
    if (seen.has(f)) return
    seen.add(f)
    for (const m of fs.readFileSync(path.join(LIB, f), 'utf8').matchAll(/from '\.\/([\w-]+\.mjs)'/g)) visit(m[1])
  }
  ROOTS.forEach(visit)
  return [...seen].sort()
}

/** 缓存版本：cacheSources 列出的源文件与渲染相关依赖的版本。任何一项变了，旧缓存都不再使用 */
export function cacheVersion() {
  const h = createHash('sha256')
  for (const f of cacheSources()) h.update(f).update(fs.readFileSync(path.join(LIB, f)))
  for (const d of DEPS) h.update(`${d}@${depVersion(d)}`)
  return h.digest('hex').slice(0, 16)
}

/** 数据目录的缓存位置：在 Git 仓库中为 .git/lod-cache（各工作树共用），否则为数据目录的 .cache/lod-cache */
export function cacheRoot(dataDir) {
  try {
    const common = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd: dataDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    }).trim()
    return path.join(path.resolve(dataDir, common), 'lod-cache')
  } catch {
    return path.join(dataDir, '.cache', 'lod-cache')
  }
}

const OLD_DAYS = 14

/**
 * @param {string} root cacheRoot 的结果
 * @returns {{ key: (parts: unknown[]) => string, get: (key: string) => any, set: (key: string, value: any) => void, prune: () => number, stats: { hit: number, miss: number } }}
 */
export function openCache(root, version = cacheVersion()) {
  const dir = path.join(root, version)
  fs.mkdirSync(dir, { recursive: true })
  // 旧版本工具留下的缓存：两周未再使用的整个删除
  for (const d of fs.readdirSync(root)) {
    if (d === version) continue
    try {
      if (Date.now() - fs.statSync(path.join(root, d)).mtimeMs > OLD_DAYS * 864e5) fs.rmSync(path.join(root, d), { recursive: true, force: true })
    } catch {
      // 另一个会话正在删除，忽略
    }
  }
  try {
    fs.utimesSync(dir, new Date(), new Date())
  } catch {
    // 只影响清理旧缓存的时机
  }
  const file = (k) => path.join(dir, k.slice(0, 2), `${k}.json`)
  const used = new Set()
  const stats = { hit: 0, miss: 0 }
  return {
    stats,
    key: (parts) => sha(JSON.stringify(parts)),
    get(k) {
      used.add(k)
      try {
        const v = JSON.parse(fs.readFileSync(file(k), 'utf8'))
        stats.hit++
        return v
      } catch {
        stats.miss++
        return undefined
      }
    },
    set(k, value) {
      used.add(k)
      const f = file(k)
      const tmp = `${f}.${process.pid}.tmp`
      try {
        fs.mkdirSync(path.dirname(f), { recursive: true })
        fs.writeFileSync(tmp, JSON.stringify(value))
        fs.renameSync(tmp, f)
      } catch {
        // 写不进缓存只影响下次构建的速度
        fs.rmSync(tmp, { force: true })
      }
    },
    /**
     * 删去本次构建没有用到的记录（被改写的节留下的旧结果）。只在没用到的记录明显多于用到的时才清理，
     * 其他工作树正在使用的少量记录即使被删，也只是让那边下次多渲染几节。
     * strict：删去全部没用到的记录与其他版本的缓存。CI 中有私密课程时使用：课程改为私密之前存下的渲染结果是明文，不能随缓存继续保存。
     * @returns {number} 删去的记录数
     */
    prune({ strict = false } = {}) {
      if (strict) for (const d of fs.readdirSync(root)) if (d !== version) fs.rmSync(path.join(root, d), { recursive: true, force: true })
      if (!used.size) return 0
      const all = []
      for (const sub of fs.readdirSync(dir)) {
        const p = path.join(dir, sub)
        try {
          for (const f of fs.readdirSync(p)) all.push([f.replace(/\.json$/, ''), path.join(p, f)])
        } catch {
          // 不是目录
        }
      }
      const stale = all.filter(([k]) => !used.has(k))
      if (!strict && stale.length < used.size) return 0
      for (const [, f] of stale) fs.rmSync(f, { force: true })
      return stale.length
    },
  }
}
