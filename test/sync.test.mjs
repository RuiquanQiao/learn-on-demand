// 本地网页自动更新：agent 在 git 工作树中写作并推送后，读者双击打开的主目录网页随之更新
import './zh.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'

const LOD = path.resolve('bin/lod.mjs')

function tmpDir() {
  const base = path.resolve('.cache', 'test-tmp')
  fs.mkdirSync(base, { recursive: true })
  return fs.mkdtempSync(path.join(base, 's-'))
}

const git = (cwd, ...args) =>
  execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...gitEnv, ...process.env } }).trim()

const gitEnv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }

// 构建的替身：把 courses 下的文件名写进 local-site/index.html，代替耗时的真实构建
function stubBuild(dir) {
  const stub = path.join(dir, '..', 'stub-build.mjs')
  fs.writeFileSync(
    stub,
    `import fs from 'node:fs'; import path from 'node:path'
const d = process.argv[2]
fs.mkdirSync(path.join(d, 'local-site'), { recursive: true })
fs.writeFileSync(path.join(d, 'local-site', 'index.html'), fs.readdirSync(path.join(d, 'courses')).sort().join(','))
`,
  )
  return stub
}

/** 远端仓库 + 读者的主目录 + 一个 agent 工作树 */
function setup() {
  const base = tmpDir()
  const origin = path.join(base, 'origin.git')
  const main = path.join(base, 'learning')
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin])
  execFileSync('git', ['clone', '-q', origin, main], { stdio: 'ignore' })
  fs.mkdirSync(path.join(main, 'courses'))
  fs.writeFileSync(path.join(main, 'courses', 'a.md'), 'a')
  fs.writeFileSync(path.join(main, 'lod.config.json'), '{}')
  fs.writeFileSync(path.join(main, '.gitignore'), 'local-site/\n')
  git(main, 'add', '.')
  git(main, 'commit', '-qm', 'init')
  git(main, 'push', '-q', '-u', 'origin', 'main')
  const wt = path.join(main, '.claude', 'worktrees', 'course-b')
  git(main, 'worktree', 'add', '-q', '-b', 'claude/course-b', wt)
  return { base, origin, main, wt, stub: stubBuild(main) }
}

function writeAndPush(wt, name) {
  fs.writeFileSync(path.join(wt, 'courses', name), name)
  git(wt, 'add', '.')
  git(wt, 'commit', '-qm', name)
  git(wt, 'push', '-q', 'origin', 'HEAD:main')
}

const localPage = (main) => fs.readFileSync(path.join(main, 'local-site', 'index.html'), 'utf8')

test('lod sync 在工作树中运行：主目录快进到最新提交，本地网页在主目录中重新生成', () => {
  const { main, wt, stub } = setup()
  writeAndPush(wt, 'b.md')
  const out = execFileSync(process.execPath, [LOD, 'sync', '--data', wt], { encoding: 'utf8', env: { ...gitEnv, LOD_SYNC_BUILD: stub } })
  assert.match(out, /本地网页已更新/)
  assert.equal(git(main, 'rev-parse', 'HEAD'), git(wt, 'rev-parse', 'HEAD'))
  assert.equal(localPage(main), 'a.md,b.md')
  assert.ok(!fs.existsSync(path.join(wt, 'local-site')), '不应只更新工作树里的副本')
})

test('lod sync：主目录有冲突的未提交改动时不覆盖，照常按主目录现有内容生成并说明原因', () => {
  const { main, wt, stub } = setup()
  writeAndPush(wt, 'b.md')
  fs.writeFileSync(path.join(main, 'courses', 'b.md'), '读者自己写的')
  const out = execFileSync(process.execPath, [LOD, 'sync', '--data', wt], { encoding: 'utf8', env: { ...gitEnv, LOD_SYNC_BUILD: stub } })
  assert.match(out, /主目录无法快进/)
  assert.equal(fs.readFileSync(path.join(main, 'courses', 'b.md'), 'utf8'), '读者自己写的')
  assert.equal(localPage(main), 'a.md,b.md')
})

test('lod where 在工作树中运行：本地网页给出主目录中的地址', () => {
  const { main, wt } = setup()
  const out = execFileSync(process.execPath, [LOD, 'where', '--data', wt], { encoding: 'utf8' })
  const url = out.match(/本地网页：(\S+)/)[1]
  assert.ok(decodeURIComponent(url).replace(/\\/g, '/').toLowerCase().includes(main.replace(/\\/g, '/').toLowerCase() + '/local-site/index.html'), url)
})

test('装好钩子后，从工作树推送即在后台自动更新主目录的本地网页，无需 agent 额外操作', async () => {
  const { main, wt, stub } = setup()
  execFileSync(process.execPath, [LOD, 'skill', '--data', main], { stdio: 'ignore' })
  const hook = path.join(main, '.git', 'hooks', 'reference-transaction')
  assert.ok(fs.existsSync(hook), '应安装 git 钩子')
  process.env.LOD_SYNC_BUILD = stub // 推送触发的钩子从本进程的环境继承替身构建
  try {
    writeAndPush(wt, 'b.md')
    writeAndPush(wt, 'c.md')
  } finally {
    delete process.env.LOD_SYNC_BUILD
  }
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    if (fs.existsSync(path.join(main, 'local-site', 'index.html')) && localPage(main) === 'a.md,b.md,c.md' && !fs.existsSync(path.join(main, '.git', 'lod-sync.lock'))) break
    await new Promise((r) => setTimeout(r, 300))
  }
  assert.equal(localPage(main), 'a.md,b.md,c.md')
  assert.equal(git(main, 'rev-parse', 'HEAD'), git(wt, 'rev-parse', 'HEAD'))
})

test('lod check：数据仓库没有提交 package-lock.json 时提醒（本地与线上会用不同版本的构建工具）；提交后提醒消失', () => {
  const { main } = setup()
  const check = () => execFileSync(process.execPath, [LOD, 'check', '--data', main], { encoding: 'utf8' })
  fs.writeFileSync(path.join(main, 'package.json'), '{"name":"x"}')
  execFileSync(process.execPath, [LOD, 'skill', '--data', main], { stdio: 'ignore' })
  assert.match(check(), /没有 package-lock\.json/)
  fs.writeFileSync(path.join(main, 'package-lock.json'), '{}')
  fs.appendFileSync(path.join(main, '.gitignore'), 'package-lock.json\n')
  assert.match(check(), /package-lock\.json 被 \.gitignore 忽略/)
  fs.writeFileSync(path.join(main, '.gitignore'), 'local-site/\n')
  assert.match(check(), /package-lock\.json 尚未提交/)
  git(main, 'add', 'package-lock.json')
  git(main, 'commit', '-qm', 'lock')
  assert.doesNotMatch(check(), /package-lock/)
})

test('lod sync：推送的提交改了 package-lock.json 时，先按它重新安装主目录的依赖再构建；未改时不重装', () => {
  const { base, main, wt, stub } = setup()
  const npmStub = path.join(base, 'npm-stub.mjs')
  fs.writeFileSync(npmStub, `import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(path.join(base, 'npm-calls'))}, process.argv[2] + '\\n')`)
  const sync = () => execFileSync(process.execPath, [LOD, 'sync', '--data', wt], { encoding: 'utf8', env: { ...gitEnv, LOD_SYNC_BUILD: stub, LOD_SYNC_NPM: npmStub } })
  const calls = () => (fs.existsSync(path.join(base, 'npm-calls')) ? fs.readFileSync(path.join(base, 'npm-calls'), 'utf8').trim().split('\n') : [])
  fs.writeFileSync(path.join(wt, 'package.json'), '{"name":"x"}')
  fs.writeFileSync(path.join(wt, 'package-lock.json'), '{"v":1}')
  writeAndPush(wt, 'b.md')
  sync()
  assert.equal(calls().length, 1)
  assert.equal(path.resolve(calls()[0]).toLowerCase(), path.resolve(main).toLowerCase())
  writeAndPush(wt, 'c.md')
  sync()
  assert.equal(calls().length, 1, '锁定文件未变时不应重装')
  fs.writeFileSync(path.join(wt, 'package-lock.json'), '{"v":2}')
  writeAndPush(wt, 'd.md')
  sync()
  assert.equal(calls().length, 2)
})

test('lod init 生成的数据仓库提交 package-lock.json，发布工作流用 npm ci 按它安装', () => {
  const dir = path.join(tmpDir(), 'data')
  const home = tmpDir()
  execFileSync(process.execPath, [LOD, 'init', dir], { env: { ...process.env, LOD_GLOBAL_CONFIG: path.join(home, 'config.json') }, stdio: 'ignore' })
  assert.doesNotMatch(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'), /package-lock/)
  const wf = fs.readFileSync(path.join(dir, '.github/workflows/pages.yml'), 'utf8')
  assert.match(wf, /npm ci/)
  assert.doesNotMatch(wf, /npm install/)
})

/** 工作树中「合并最新后构建」的结果：dist 与构建记录 */
function fakeWorktreeBuild(wt, main, { tool = 'same' } = {}) {
  fs.mkdirSync(path.join(wt, 'dist'), { recursive: true })
  fs.writeFileSync(path.join(wt, 'dist', 'index.html'), 'WORKTREE BUILD')
  fs.mkdirSync(path.join(main, 'node_modules'), { recursive: true })
  fs.writeFileSync(path.join(main, 'node_modules', '.package-lock.json'), 'tools v1')
  const sha = crypto.createHash('sha256').update(tool === 'same' ? 'tools v1' : 'tools v0').digest('hex')
  fs.mkdirSync(path.join(wt, '.cache'), { recursive: true })
  fs.writeFileSync(path.join(wt, '.cache', 'lod-built.json'), JSON.stringify({ commit: git(wt, 'rev-parse', 'HEAD'), clean: true, tool: sha }))
}

test('lod sync 快速路径：工作树刚为推送的提交构建过、构建工具版本相同时，直接复制为主目录的本地网页，不重新构建', () => {
  const { main, wt, stub } = setup()
  writeAndPush(wt, 'b.md')
  fakeWorktreeBuild(wt, main)
  const t = Date.now()
  execFileSync(process.execPath, [LOD, 'sync', '--data', wt], { encoding: 'utf8', env: { ...gitEnv, LOD_SYNC_BUILD: stub } })
  assert.equal(localPage(main), 'WORKTREE BUILD')
  assert.equal(git(main, 'rev-parse', 'HEAD'), git(wt, 'rev-parse', 'HEAD'))
  assert.ok(Date.now() - t < 15000)
})

test('lod sync：有私密课程时 dist 是加密的线上版本，不当作本地网页；复制工作树中可直接阅读的 local-site，没有时重新构建', () => {
  for (const site of ['local-site', 'none']) {
    const { main, wt, stub } = setup()
    writeAndPush(wt, 'b.md')
    fakeWorktreeBuild(wt, main)
    const stamp = path.join(wt, '.cache', 'lod-built.json')
    fs.writeFileSync(stamp, JSON.stringify({ ...JSON.parse(fs.readFileSync(stamp, 'utf8')), site }))
    if (site === 'local-site') {
      fs.mkdirSync(path.join(wt, site), { recursive: true })
      fs.writeFileSync(path.join(wt, site, 'index.html'), 'READABLE BUILD')
    }
    execFileSync(process.execPath, [LOD, 'sync', '--data', wt], { encoding: 'utf8', env: { ...gitEnv, LOD_SYNC_BUILD: stub } })
    assert.notEqual(localPage(main), 'WORKTREE BUILD')
    if (site === 'local-site') assert.equal(localPage(main), 'READABLE BUILD')
  }
})

test('lod sync：构建工具版本不同或构建早于提交时，不复制工作树的构建，改为在主目录重新构建', () => {
  const { main, wt, stub } = setup()
  writeAndPush(wt, 'b.md')
  fakeWorktreeBuild(wt, main, { tool: 'other' })
  execFileSync(process.execPath, [LOD, 'sync', '--data', wt], { env: { ...gitEnv, LOD_SYNC_BUILD: stub } })
  assert.equal(localPage(main), 'a.md,b.md')

  writeAndPush(wt, 'c.md') // 构建记录仍指向上一个提交
  fakeWorktreeBuild(wt, main)
  const stampFile = path.join(wt, '.cache', 'lod-built.json')
  fs.writeFileSync(stampFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(stampFile, 'utf8')), commit: git(wt, 'rev-parse', 'HEAD~1') }))
  execFileSync(process.execPath, [LOD, 'sync', '--data', wt], { env: { ...gitEnv, LOD_SYNC_BUILD: stub } })
  assert.equal(localPage(main), 'a.md,b.md,c.md')
})

test('installLocalSite：较旧提交的构建不覆盖已安装的较新版本；同一提交或较新提交照常替换', async () => {
  const { installLocalSite } = await import('../lib/local-sync.mjs')
  const { main, wt } = setup()
  writeAndPush(wt, 'b.md')
  git(main, 'pull', '-q', '--ff-only')
  const [newer, older] = [git(main, 'rev-parse', 'HEAD'), git(main, 'rev-parse', 'HEAD~1')]
  const src = (text) => {
    const d = fs.mkdtempSync(path.join(path.dirname(main), 'src-'))
    fs.writeFileSync(path.join(d, 'index.html'), text)
    return d
  }
  assert.equal(installLocalSite(src('NEW'), main, newer), true)
  assert.equal(installLocalSite(src('OLD'), main, older), false)
  assert.equal(localPage(main), 'NEW')
  assert.equal(installLocalSite(src('NEW 2'), main, newer), true)
  assert.equal(localPage(main), 'NEW 2')
})

test('在工作树中提交后构建（尚未推送）：读者的本地网页立即更新为这份构建，不等推送与 CI', () => {
  const { main, wt } = setup()
  const course = path.join(wt, 'courses', 'net')
  fs.mkdirSync(path.join(course, 'intro'), { recursive: true })
  fs.writeFileSync(path.join(course, 'index.md'), '---\ntitle: 网络\n---\n')
  fs.writeFileSync(path.join(course, 'intro', 'index.md'), '---\ntitle: 概述\norder: 10\n---\n')
  fs.writeFileSync(path.join(course, 'intro', 'vpn.md'), '---\ntitle: 虚拟专用网\norder: 10\nstatus: written\n---\n\n## 要解决的问题 {#vpn-goals}\n\n独一无二的正文标记 ZQX-7731。\n')
  git(wt, 'add', '.')
  git(wt, 'commit', '-qm', 'learn')
  const out = execFileSync(process.execPath, [LOD, 'build', '--data', wt], { encoding: 'utf8', env: gitEnv })
  assert.match(out, /读者打开的本地网页/)
  // 正文在按需加载的 content/ 文件中（lib/split.mjs）
  const dir = path.join(main, 'local-site', 'content')
  assert.match(fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join(''), /ZQX-7731/)
  assert.notEqual(git(main, 'rev-parse', 'HEAD'), git(wt, 'rev-parse', 'HEAD'), '尚未推送，主目录的提交不变')
})

test('installLocalSite（onlyIfNewer）：只在这份构建包含已安装网页的全部内容时安装', async () => {
  const { installLocalSite } = await import('../lib/local-sync.mjs')
  const { main, wt } = setup()
  const src = (text) => {
    const d = fs.mkdtempSync(path.join(path.dirname(main), 'src-'))
    fs.writeFileSync(path.join(d, 'index.html'), text)
    return d
  }
  installLocalSite(src('BASE'), main, git(main, 'rev-parse', 'HEAD'))
  fs.writeFileSync(path.join(wt, 'courses', 'b.md'), 'b')
  git(wt, 'add', '.')
  git(wt, 'commit', '-qm', 'b')
  assert.equal(installLocalSite(src('WT'), main, git(wt, 'rev-parse', 'HEAD'), { onlyIfNewer: true }), true)
  // 另一个会话的提交与之分叉：不安装，以免已显示的内容消失
  git(main, 'checkout', '-q', '-b', 'other', 'HEAD')
  fs.writeFileSync(path.join(main, 'courses', 'c.md'), 'c')
  git(main, 'add', '.')
  git(main, 'commit', '-qm', 'c')
  assert.equal(installLocalSite(src('OTHER'), main, git(main, 'rev-parse', 'HEAD'), { onlyIfNewer: true }), false)
  assert.equal(localPage(main), 'WT')
})

test('钩子：不覆盖别人的同名钩子；数据目录不是仓库根目录时不安装', async () => {
  const { installHook } = await import('../lib/local-sync.mjs')
  const { main } = setup()
  const hook = path.join(main, '.git', 'hooks', 'reference-transaction')
  fs.writeFileSync(hook, '#!/bin/sh\necho mine\n')
  assert.equal(installHook(main), 'foreign')
  assert.equal(fs.readFileSync(hook, 'utf8'), '#!/bin/sh\necho mine\n')
  fs.mkdirSync(path.join(main, 'sub'))
  assert.equal(installHook(path.join(main, 'sub')), 'not-root')
})

test('buildBin：主目录装有本工具时用它构建（与 package-lock.json 一致），不用发起 lod sync 的那一份', async () => {
  const { buildBin } = await import('../lib/local-sync.mjs')
  const { main } = setup()
  assert.equal(buildBin(main), LOD, '主目录未安装时用当前运行的这一份')
  const own = path.join(main, 'node_modules', 'learn-on-demand', 'bin', 'lod.mjs')
  fs.mkdirSync(path.dirname(own), { recursive: true })
  fs.writeFileSync(own, '')
  assert.equal(buildBin(main), own)
})

test('withMainLock：在主目录中构建期间，别的会话推送触发的 lod sync 只排队，不重装依赖、不构建；构建结束后释放锁', async () => {
  const { withMainLock, syncLocal } = await import('../lib/local-sync.mjs')
  const { main, wt } = setup()
  const lock = path.join(main, '.git', 'lod-sync.lock')
  const pending = path.join(main, '.git', 'lod-sync.pending')
  process.env.LOD_SYNC_NO_SPAWN = '1'
  let built = 0
  try {
    await withMainLock(main, async () => {
      assert.ok(fs.existsSync(lock), '构建期间持有锁')
      writeAndPush(wt, 'b.md')
      const r = syncLocal(wt, { build: () => built++ })
      assert.equal(r.status, 'queued')
    })
  } finally {
    delete process.env.LOD_SYNC_NO_SPAWN
  }
  assert.equal(built, 0)
  assert.ok(!fs.existsSync(lock), '构建结束后释放锁')
  assert.ok(fs.existsSync(pending), '排队的更新留待补做')
  // 由 lod sync 发起的构建不再取锁（lod sync 已持有），否则会互相等待
  process.env.LOD_IN_SYNC = '1'
  try {
    fs.mkdirSync(lock)
    assert.equal(await withMainLock(main, () => 'ran', { wait: 0 }), 'ran')
    assert.ok(fs.existsSync(lock), '不应释放 lod sync 持有的锁')
  } finally {
    delete process.env.LOD_IN_SYNC
  }
})

test('在工作树中构建：工作树与主目录安装的本工具版本不同时，不装为读者的本地网页（留给推送后的 lod sync）', () => {
  const { main, wt } = setup()
  // 主目录装的是另一个版本：node_modules/.package-lock.json 与本仓库的不同
  fs.mkdirSync(path.join(main, 'node_modules'), { recursive: true })
  fs.writeFileSync(path.join(main, 'node_modules', '.package-lock.json'), '{"other":true}')
  const course = path.join(wt, 'courses', 'net')
  fs.mkdirSync(path.join(course, 'intro'), { recursive: true })
  fs.writeFileSync(path.join(course, 'index.md'), '---\ntitle: 网络\n---\n')
  fs.writeFileSync(path.join(course, 'intro', 'index.md'), '---\ntitle: 概述\norder: 10\n---\n')
  fs.writeFileSync(path.join(course, 'intro', 'vpn.md'), '---\ntitle: 虚拟专用网\norder: 10\nstatus: written\n---\n\n## 要解决的问题 {#vpn-goals}\n\n正文。\n')
  git(wt, 'add', '.')
  git(wt, 'commit', '-qm', 'learn')
  const out = execFileSync(process.execPath, [LOD, 'build', '--data', wt], { encoding: 'utf8', env: gitEnv })
  assert.match(out, /版本不同/)
  assert.ok(!fs.existsSync(path.join(main, 'local-site', 'index.html')), '不应装为读者的本地网页')
})

// 工作树中装的本工具：把本仓库的 bin/ 与 lib/ 复制进 node_modules/learn-on-demand，并写入两份锁定文件中记录的版本
function installTool(dir, { locked, installed }) {
  const pkg = path.join(dir, 'node_modules', 'learn-on-demand')
  for (const d of ['bin', 'lib']) fs.cpSync(path.resolve(d), path.join(pkg, d), { recursive: true })
  const lock = (resolved) => JSON.stringify({ lockfileVersion: 3, packages: { 'node_modules/learn-on-demand': { resolved } } })
  fs.writeFileSync(path.join(dir, 'package-lock.json'), lock(locked))
  fs.writeFileSync(path.join(dir, 'node_modules', '.package-lock.json'), lock(installed))
  return path.join(pkg, 'bin', 'lod.mjs')
}

test('toolOutdated：工作树中运行的是自己装的本工具、且与 package-lock.json 记录的版本不同时为真', async () => {
  const { toolOutdated } = await import('../lib/local-sync.mjs')
  const { main, wt } = setup()
  const bin = installTool(wt, { locked: 'git+ssh://x#new', installed: 'git+ssh://x#old' })
  assert.equal(toolOutdated(wt, bin), true)
  assert.equal(toolOutdated(wt, LOD), false, '直接在本工具仓库中运行时不算')
  installTool(wt, { locked: 'git+ssh://x#new', installed: 'git+ssh://x#new' })
  assert.equal(toolOutdated(wt, bin), false)
  // 主目录的依赖由 lod sync 持锁更新，这里不动
  const mainBin = installTool(main, { locked: 'git+ssh://x#new', installed: 'git+ssh://x#old' })
  assert.equal(toolOutdated(main, mainBin), false)
})

test('工作树中的 lod 已过时：先按 package-lock.json 重新安装，再用新装的版本运行同一条命令', () => {
  const { wt } = setup()
  const bin = installTool(wt, { locked: 'git+ssh://x#new', installed: 'git+ssh://x#old' })
  // npm ci 的替身：把新版本装进 node_modules（新的 lod 只打印收到的参数），并更新已安装记录
  const npm = path.join(path.dirname(wt), 'fake-npm.mjs')
  fs.writeFileSync(
    npm,
    `import fs from 'node:fs'; import path from 'node:path'
const d = process.argv[2]
fs.writeFileSync(path.join(d, 'node_modules', 'learn-on-demand', 'bin', 'lod.mjs'), "console.log('NEW-TOOL ' + process.argv.slice(2).join(' '))")
fs.copyFileSync(path.join(d, 'package-lock.json'), path.join(d, 'node_modules', '.package-lock.json'))
`,
  )
  const out = execFileSync(process.execPath, [bin, 'skill', '--data', wt], { encoding: 'utf8', env: { ...gitEnv, LOD_SYNC_NPM: npm } })
  assert.match(out, /正在按记录重新安装/)
  assert.match(out, /NEW-TOOL skill --data/)
})
