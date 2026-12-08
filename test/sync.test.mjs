// 本地网页自动更新：agent 在 git 工作树中写作并推送后，读者双击打开的主目录网页随之更新
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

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
