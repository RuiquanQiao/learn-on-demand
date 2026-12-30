// 本地网页自动更新：读者双击打开的是主目录（数据仓库的主工作树）里的 local-site/index.html。
// agent 在 git 工作树中写作并推送时，主目录不会随之变化，所以在数据仓库中安装一个 git 钩子
// （reference-transaction）：任何工作树推送或拉取使远端分支更新后，在后台运行 lod sync，
// 把主目录快进到最新提交并重新构建本地网页。线上网页由 CI 用同一份构建程序生成。
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { msg } from './lang.mjs'

const LOD_BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'lod.mjs')
const HOOK_MARK = '# learn-on-demand: 推送后自动更新本地网页'
const LOCK_STALE_MS = 30 * 60 * 1000

// git 运行钩子时会设置 GIT_DIR 等变量，指向触发钩子的工作树；不去掉的话，
// 对主目录运行的 git 命令实际作用于那个工作树
const GIT_LOCATION_VARS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_QUARANTINE_PATH']

function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra }
  for (const k of GIT_LOCATION_VARS) delete env[k]
  return env
}

function git(cwd, args, env) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: cleanEnv(env),
  }).trim()
}

function tryGit(cwd, args, env) {
  try {
    return { ok: true, out: git(cwd, args, env) }
  } catch (e) {
    return { ok: false, out: String(e.stderr || e.message).trim() }
  }
}

/**
 * 数据目录所在的 Git 仓库信息。不在 Git 仓库中时返回 null。
 * main：主工作树中对应的数据目录（读者打开的那一份）；inWorktree：dir 是否位于另一个工作树中。
 */
export function repoInfo(dir) {
  const top = tryGit(dir, ['rev-parse', '--show-toplevel'])
  if (!top.ok) return null
  const prefix = git(dir, ['rev-parse', '--show-prefix'])
  const common = path.resolve(dir, git(dir, ['rev-parse', '--git-common-dir']))
  const first = git(dir, ['worktree', 'list', '--porcelain'])
    .split('\n')
    .find((l) => l.startsWith('worktree '))
  const mainTop = path.resolve(first.slice('worktree '.length))
  const main = path.join(mainTop, prefix)
  const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase()
  return { top: path.resolve(top.out), common, mainTop, main: path.resolve(main), inWorktree: !same(top.out, mainTop) }
}

/** 读者打开的数据目录：在工作树中为主工作树里的对应目录，否则为 dir 本身 */
export function readerDataDir(dir) {
  return repoInfo(dir)?.main ?? path.resolve(dir)
}

function hookScript(fallbackBin) {
  const node = process.execPath.replace(/\\/g, '/')
  const bin = fallbackBin.replace(/\\/g, '/')
  return `#!/bin/sh
${HOOK_MARK}
# 由 lod build / lod skill 安装，可以删除；删除后本地网页不再在推送后自动更新。
[ "$1" = committed ] || exit 0
[ -n "$LOD_SYNCING" ] && exit 0
grep -q ' refs/remotes/' || exit 0
# 在主目录中推送时，agent 已在主目录构建过，不必再构建
[ "$(git rev-parse --absolute-git-dir)" = "$(git rev-parse --path-format=absolute --git-common-dir)" ] && exit 0
main=$(git worktree list --porcelain | sed -n '1s/^worktree //p')
bin="$main/node_modules/learn-on-demand/bin/lod.mjs"
[ -f "$bin" ] || bin="${bin}"
[ -f "$bin" ] || exit 0
node="${node}"
[ -x "$node" ] || node=node
# 传入推送所在的工作树：它刚为推送的提交构建过网页时，直接复制，不必重新构建
"$node" "$bin" sync --background --data "$(git rev-parse --show-toplevel)" >/dev/null 2>&1 </dev/null
exit 0
`
}

/** 在数据仓库中安装（或更新）钩子。不是 Git 仓库、或已有别人的同名钩子时不动，返回原因。 */
export function installHook(dir, fallbackBin = LOD_BIN) {
  const info = repoInfo(dir)
  if (!info) return 'not-git'
  // 只装在以数据目录为根的仓库中，不装进碰巧包含数据目录的其他仓库（如本工具自带的示例数据）
  if (path.resolve(info.top).toLowerCase() !== path.resolve(dir).toLowerCase()) return 'not-root'
  const hooks = path.resolve(dir, git(dir, ['rev-parse', '--git-path', 'hooks']))
  const file = path.join(hooks, 'reference-transaction')
  // 钩子里的后备路径优先指向主工作树中安装的本工具；工作树会被删除，不能写工作树里的路径
  const mainBin = path.join(info.mainTop, 'node_modules', 'learn-on-demand', 'bin', 'lod.mjs')
  const content = hookScript(fs.existsSync(mainBin) ? mainBin : fallbackBin)
  if (fs.existsSync(file)) {
    const old = fs.readFileSync(file, 'utf8')
    if (!old.includes(HOOK_MARK)) return 'foreign'
    if (old === content) return 'current'
  }
  fs.mkdirSync(hooks, { recursive: true })
  fs.writeFileSync(file, content, { encoding: 'utf8', mode: 0o755 })
  return 'installed'
}

function takeLock(file) {
  try {
    fs.mkdirSync(file)
    return true
  } catch {
    try {
      if (Date.now() - fs.statSync(file).mtimeMs > LOCK_STALE_MS) {
        fs.rmSync(file, { recursive: true, force: true })
        fs.mkdirSync(file)
        return true
      }
    } catch {}
    return false
  }
}

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')

/**
 * 本地网页与线上网页必须用同一版本的构建工具生成，所以数据仓库要提交 package-lock.json，
 * CI 用 npm ci 按它安装。锁定文件缺失、被忽略或未提交时返回提醒文字，否则返回 null。
 */
export function lockfileWarning(dir) {
  if (!fs.existsSync(path.join(dir, 'package.json'))) return null
  const fix = msg('请在数据目录运行 npm install，从 .gitignore 中删去 package-lock.json，并提交 package-lock.json；发布工作流中的 npm install 改为 npm ci。', 'Run npm install in the data directory, remove package-lock.json from .gitignore, commit package-lock.json, and use npm ci instead of npm install in the publishing workflow.')
  const lead = msg('提醒：本地网页与线上网页可能由不同版本的构建工具生成，两者不能保证完全一致：', 'Note: the local and online pages may be built by different tool versions and are not guaranteed to be identical: ')
  if (!fs.existsSync(path.join(dir, 'package-lock.json'))) return msg(`${lead}数据目录中没有 package-lock.json。${fix}`, `${lead}the data directory has no package-lock.json. ${fix}`)
  if (!repoInfo(dir)) return null
  if (tryGit(dir, ['check-ignore', '-q', 'package-lock.json']).ok) return msg(`${lead}package-lock.json 被 .gitignore 忽略。${fix}`, `${lead}package-lock.json is ignored by .gitignore. ${fix}`)
  if (!tryGit(dir, ['ls-files', '--error-unmatch', 'package-lock.json']).ok) return msg(`${lead}package-lock.json 尚未提交。${fix}`, `${lead}package-lock.json is not committed. ${fix}`)
  return null
}

/** 主目录的依赖与 package-lock.json 不一致时（例如别的会话更新了本工具）按锁定文件重新安装 */
function ensureDeps(dir, log) {
  const lock = path.join(dir, 'package-lock.json')
  if (!fs.existsSync(lock) || !fs.existsSync(path.join(dir, 'package.json'))) return
  const stamp = path.join(dir, 'node_modules', '.lod-lock-sha256')
  const want = sha256(lock)
  let have = ''
  try {
    have = fs.readFileSync(stamp, 'utf8').trim()
  } catch {}
  if (have === want) return
  log(msg(`按 package-lock.json 安装依赖：${dir}`, `Installing dependencies from package-lock.json: ${dir}`))
  npmCi(dir)
  fs.mkdirSync(path.dirname(stamp), { recursive: true })
  fs.writeFileSync(stamp, want)
}

/** 在 dir 中按 package-lock.json 安装依赖（npm ci）。环境变量 LOD_SYNC_NPM 可指定替身脚本，仅供测试 */
export function npmCi(dir) {
  const cmd = process.env.LOD_SYNC_NPM
  if (cmd) return execFileSync(process.execPath, [cmd, dir], { stdio: 'ignore', windowsHide: true, env: cleanEnv() })
  execFileSync('npm', ['ci', '--no-audit', '--no-fund', '--ignore-scripts'], {
    cwd: dir,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    shell: process.platform === 'win32',
    env: cleanEnv(),
  })
}

/** 锁定文件中记录的本工具版本（packages["node_modules/learn-on-demand"].resolved） */
function lockedTool(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')).packages?.['node_modules/learn-on-demand']?.resolved || null
  } catch {
    return null
  }
}

const realpath = (p) => {
  try {
    return fs.realpathSync(p)
  } catch {
    return path.resolve(p)
  }
}

/**
 * 工作树中正在运行的 lod 已过时：它是 dir 自己 node_modules 中装的那一份，
 * 而 dir 的 package-lock.json 已记录了另一个版本（例如会话 rebase 后拿到了别的会话更新工具的提交）。
 * 这时应先 npm ci 再运行，否则旧版本会用旧方式构建、把旧网页装为读者的本地网页。
 * 主目录不在此列：主目录的依赖由 lod sync 在持锁时更新（ensureDeps）。
 */
export function toolOutdated(dir, bin = LOD_BIN) {
  if (!repoInfo(dir)?.inWorktree) return false
  const own = path.join(dir, 'node_modules', 'learn-on-demand', 'bin', 'lod.mjs')
  if (realpath(bin) !== realpath(own)) return false
  const want = lockedTool(path.join(dir, 'package-lock.json'))
  return !!want && want !== lockedTool(path.join(dir, 'node_modules', '.package-lock.json'))
}

/* ---------- 构建记录与本地网页的安装 ----------
 * 每次构建在数据目录的 .cache/lod-built.json 中记下：基于哪个提交、构建时课程有无未提交的改动、
 * 构建工具的版本（node_modules/.package-lock.json 的摘要）。会话在工作树中合并最新提交后构建、再推送，
 * 推送的提交与这次构建一致时，直接把这份网页复制为读者的本地网页，不必在主目录重新构建。
 */
const TOOL_LOCK = path.resolve(path.dirname(LOD_BIN), '..', '..', '.package-lock.json')

/** 已安装的构建工具的摘要；不是通过 npm 安装的（例如直接在本工具仓库中运行）时为 null */
export function toolHash(lockFile = TOOL_LOCK) {
  try {
    return sha256(lockFile)
  } catch {
    return null
  }
}

export const buildStampPath = (dir) => path.join(dir, '.cache', 'lod-built.json')
const localStampPath = (dir) => path.join(dir, '.cache', 'lod-local.json')

const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'))
  } catch {
    return null
  }
}

/** 构建完成后记下构建依据；site：可直接阅读的网页所在的文件夹，不写时为 dist */
export function writeBuildStamp(dir, { site } = {}) {
  const head = repoInfo(dir) ? tryGit(dir, ['rev-parse', 'HEAD']) : { ok: false }
  const dirty = tryGit(dir, ['status', '--porcelain', '--', 'courses', 'package-lock.json'])
  const stamp = { commit: head.ok ? head.out : null, clean: dirty.ok && dirty.out === '', tool: toolHash(), ...(site ? { site } : {}) }
  fs.mkdirSync(path.dirname(buildStampPath(dir)), { recursive: true })
  fs.writeFileSync(buildStampPath(dir), JSON.stringify(stamp))
  return stamp
}

function shortLock(file, ms = 60000) {
  const end = Date.now() + ms
  for (;;) {
    if (takeLock(file)) return true
    if (Date.now() > end) return false
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200)
  }
}

/**
 * 把构建好的网页（src）安装为 dir 的本地网页 local-site/。安装是整体替换，读者不会看到一半新一半旧的网页。
 * 已安装的网页基于更新的提交时（例如另一个会话刚复制过来更新的版本）不覆盖，返回 false。
 */
export function installLocalSite(src, dir, commit, { onlyIfNewer = false } = {}) {
  const local = path.join(dir, 'local-site')
  const info = repoInfo(dir)
  const lock = path.join(info ? info.common : path.join(dir, '.cache'), 'lod-local.lock')
  fs.mkdirSync(path.dirname(lock), { recursive: true })
  const locked = shortLock(lock)
  try {
    const cur = readJson(localStampPath(dir))
    if (commit && cur?.commit && cur.commit !== commit && info && tryGit(dir, ['merge-base', '--is-ancestor', commit, cur.commit]).ok) return false
    // onlyIfNewer：已安装的版本必须是这份构建的祖先（这份构建包含它的全部内容）
    if (onlyIfNewer && cur?.commit && cur.commit !== commit && !(info && tryGit(dir, ['merge-base', '--is-ancestor', cur.commit, commit]).ok)) return false
    if (onlyIfNewer && !cur?.commit && fs.existsSync(local)) {
      // 已安装的网页没有记录提交（旧版本工具生成）：以主目录当前提交为准
      const head = info && tryGit(dir, ['rev-parse', 'HEAD'])
      if (!head?.ok || !tryGit(dir, ['merge-base', '--is-ancestor', head.out, commit]).ok) return false
    }
    const tmp = `${local}.new-${process.pid}`
    const old = `${local}.old-${process.pid}`
    fs.rmSync(tmp, { recursive: true, force: true })
    fs.cpSync(src, tmp, { recursive: true })
    if (fs.existsSync(local)) fs.renameSync(local, old)
    fs.renameSync(tmp, local)
    fs.rmSync(old, { recursive: true, force: true })
    fs.mkdirSync(path.dirname(localStampPath(dir)), { recursive: true })
    fs.writeFileSync(localStampPath(dir), JSON.stringify({ commit: commit || null }))
    return true
  } finally {
    if (locked) fs.rmSync(lock, { recursive: true, force: true })
  }
}

/**
 * 工作树中的构建正好对应主目录当前的提交、构建工具版本也相同时，把它复制为主目录的本地网页。
 * @returns {boolean} 是否已复制
 */
function copyFromWorktree(info, wtDir, log) {
  const stamp = readJson(buildStampPath(wtDir))
  const head = tryGit(info.mainTop, ['rev-parse', 'HEAD'])
  // 有私密课程时 dist/ 是加密的线上版本（或没有生成），可直接阅读的是工作树自己的 local-site/（stamp.site）
  const dist = path.join(wtDir, stamp?.site || 'dist')
  if (!stamp?.clean || !stamp.tool || !head.ok || stamp.commit !== head.out || !fs.existsSync(path.join(dist, 'index.html'))) return false
  if (stamp.tool !== toolHash(path.join(info.mainTop, 'node_modules', '.package-lock.json'))) return false
  log(msg(`复制 ${wtDir} 的构建到 ${info.main}`, `Copying the build of ${wtDir} to ${info.main}`))
  installLocalSite(dist, info.main, stamp.commit)
  return true
}

/**
 * 构建 dir 所用的 lod：dir 自己安装的版本（按它的 package-lock.json），没有时才用当前运行的这一份。
 * lod sync 常由工作树中的会话启动，那里装的可能是旧版本；读者的本地网页必须由数据仓库锁定的版本构建，与线上一致。
 */
export function buildBin(dir) {
  const own = path.join(dir, 'node_modules', 'learn-on-demand', 'bin', 'lod.mjs')
  return fs.existsSync(own) ? own : LOD_BIN
}

/** 默认的构建：在 dir 上运行 lod build（可用环境变量 LOD_SYNC_BUILD 指定其他脚本，仅供测试） */
function defaultBuild(dir) {
  const script = process.env.LOD_SYNC_BUILD
  const args = script ? [script, dir] : [buildBin(dir), 'build', '--data', dir]
  // LOD_IN_SYNC：这次构建由 lod sync 发起，lod sync 已持有主目录的锁（见 withMainLock）
  execFileSync(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: cleanEnv({ LOD_DATA: dir, LOD_IN_SYNC: '1' }) })
}

/**
 * 在主目录中直接运行 lod build 时，构建期间持有与 lod sync 相同的锁：
 * 否则别的会话推送后触发的 lod sync 可能在构建途中按 package-lock.json 重装主目录的依赖，使构建中断。
 * 等待期间（另一个进程正在更新本地网页）最多等 30 分钟。构建期间有推送排队的，结束后在后台补做一次 lod sync。
 */
export async function withMainLock(dir, fn, { wait = LOCK_STALE_MS } = {}) {
  const info = repoInfo(dir)
  if (!info || info.inWorktree || process.env.LOD_IN_SYNC) return fn()
  const lock = path.join(info.common, 'lod-sync.lock')
  const pending = path.join(info.common, 'lod-sync.pending')
  const locked = shortLock(lock, wait)
  try {
    return await fn()
  } finally {
    if (locked) fs.rmSync(lock, { recursive: true, force: true })
    if (locked && fs.existsSync(pending) && !process.env.LOD_SYNC_NO_SPAWN) syncInBackground(dir)
  }
}

/**
 * 把主工作树快进到上游的最新提交，再构建读者打开的本地网页。
 * 多个会话同时推送时只有一个进程在构建；构建期间又有推送的，构建完再构建一次。
 * @returns {{ status: 'updated'|'queued'|'not-git', dir?: string, notes: string[] }}
 */
export function syncLocal(dir, { build = defaultBuild, log = () => {} } = {}) {
  const info = repoInfo(dir)
  if (!info) {
    build(path.resolve(dir))
    return { status: 'updated', dir: path.resolve(dir), notes: [] }
  }
  // 在主目录中运行、且主目录刚为当前提交构建并安装过本地网页时，无需再做
  if (!info.inWorktree) {
    const stamp = readJson(buildStampPath(info.main))
    const head = tryGit(info.mainTop, ['rev-parse', 'HEAD'])
    const up = tryGit(info.mainTop, ['rev-parse', '@{u}'])
    const local = readJson(localStampPath(info.main))
    if (stamp?.clean && head.ok && stamp.commit === head.out && local?.commit === head.out && (!up.ok || up.out === head.out))
      return { status: 'updated', dir: info.main, notes: [] }
  }
  // 快速路径：在工作树中运行、且工作树刚为推送的提交构建过网页时，快进主目录后直接复制，几秒完成
  if (info.inWorktree) {
    const ff = tryGit(info.mainTop, ['merge', '--ff-only', '-q', '@{u}'], { LOD_SYNCING: '1' })
    if (ff.ok && copyFromWorktree(info, path.resolve(dir), log)) return { status: 'updated', dir: info.main, notes: [], copied: true }
  }
  const lock = path.join(info.common, 'lod-sync.lock')
  const pending = path.join(info.common, 'lod-sync.pending')
  if (!takeLock(lock)) {
    fs.writeFileSync(pending, String(Date.now()))
    return { status: 'queued', dir: info.main, notes: [msg('另一个进程正在更新本地网页，完成后会再更新一次。', 'Another process is updating the local page and will update it once more when it finishes.')] }
  }
  const notes = []
  try {
    for (let round = 0; round < 20; round++) {
      fs.rmSync(pending, { force: true })
      notes.length = 0
      const env = { LOD_SYNCING: '1' }
      tryGit(info.mainTop, ['fetch', '-q'], env) // 离线时失败无妨：工作树推送已更新本地的远端分支
      const up = tryGit(info.mainTop, ['rev-parse', '--abbrev-ref', '@{u}'])
      if (!up.ok) notes.push(msg('主目录的当前分支没有上游分支，未拉取最新提交。', 'The current branch of the main directory has no upstream branch, so the latest commits were not pulled.'))
      else {
        const m = tryGit(info.mainTop, ['merge', '--ff-only', '-q', '@{u}'], env)
        if (!m.ok) notes.push(msg(`主目录无法快进到 ${up.out}（主目录有未提交或未推送的改动），本地网页按主目录现有内容生成：${m.out.split('\n')[0]}`, `The main directory cannot fast-forward to ${up.out} (it has uncommitted or unpushed changes). The local page is built from its present content: ${m.out.split('\n')[0]}`))
      }
      try {
        ensureDeps(info.main, log)
      } catch (e) {
        notes.push(msg(`按 package-lock.json 安装依赖失败，本地网页可能与线上网页不一致：${String(e.stderr || e.message).split('\n')[0]}`, `Installing dependencies from package-lock.json failed. The local page may differ from the online page: ${String(e.stderr || e.message).split('\n')[0]}`))
      }
      log(msg(`构建 ${info.main}`, `Building ${info.main}`))
      build(info.main)
      if (!fs.existsSync(pending)) break
    }
  } finally {
    fs.rmSync(lock, { recursive: true, force: true })
  }
  return { status: 'updated', dir: info.main, notes }
}

/** 在后台运行 lod sync（不占用推送命令，不弹出窗口），输出写入仓库的 lod-sync.log */
export function syncInBackground(dir) {
  const info = repoInfo(dir)
  const logFile = info ? path.join(info.common, 'lod-sync.log') : null
  const out = logFile ? fs.openSync(logFile, 'a') : 'ignore'
  const child = spawn(process.execPath, [LOD_BIN, 'sync', '--data', dir], {
    detached: true,
    stdio: ['ignore', out, out],
    windowsHide: true,
    env: cleanEnv(),
  })
  child.unref()
}
