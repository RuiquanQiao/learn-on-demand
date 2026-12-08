// 本地网页自动更新：读者双击打开的是主目录（数据仓库的主工作树）里的 local-site/index.html。
// agent 在 git 工作树中写作并推送时，主目录不会随之变化，所以在数据仓库中安装一个 git 钩子
// （reference-transaction）：任何工作树推送或拉取使远端分支更新后，在后台运行 lod sync，
// 把主目录快进到最新提交并重新构建本地网页。线上网页由 CI 用同一份构建程序生成。
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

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
"$node" "$bin" sync --background --data "$main" >/dev/null 2>&1 </dev/null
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

/** 默认的构建：在 dir 上运行 lod build（可用环境变量 LOD_SYNC_BUILD 指定其他脚本，仅供测试） */
function defaultBuild(dir) {
  const script = process.env.LOD_SYNC_BUILD
  const args = script ? [script, dir] : [LOD_BIN, 'build', '--data', dir]
  execFileSync(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: cleanEnv({ LOD_DATA: dir }) })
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
  const lock = path.join(info.common, 'lod-sync.lock')
  const pending = path.join(info.common, 'lod-sync.pending')
  if (!takeLock(lock)) {
    fs.writeFileSync(pending, String(Date.now()))
    return { status: 'queued', dir: info.main, notes: ['另一个进程正在更新本地网页，完成后会再更新一次。'] }
  }
  const notes = []
  try {
    for (let round = 0; round < 20; round++) {
      fs.rmSync(pending, { force: true })
      notes.length = 0
      const env = { LOD_SYNCING: '1' }
      tryGit(info.mainTop, ['fetch', '-q'], env) // 离线时失败无妨：工作树推送已更新本地的远端分支
      const up = tryGit(info.mainTop, ['rev-parse', '--abbrev-ref', '@{u}'])
      if (!up.ok) notes.push('主目录的当前分支没有上游分支，未拉取最新提交。')
      else {
        const m = tryGit(info.mainTop, ['merge', '--ff-only', '-q', '@{u}'], env)
        if (!m.ok) notes.push(`主目录无法快进到 ${up.out}（主目录有未提交或未推送的改动），本地网页按主目录现有内容生成：${m.out.split('\n')[0]}`)
      }
      log(`构建 ${info.main}`)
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
