// 用法：npm run build（npm run build:local 与之相同）
// 在学习数据目录中得到两份网页：
//   dist/        推送后由数据仓库的 CI 发布到线上
//   local-site/  双击 local-site/index.html 即可打开
// 没有私密课程时只构建一次，两份完全相同。有私密课程时（lib/private.mjs）：
//   local-site/ 可直接阅读；dist/ 只在设置了密码（环境变量 LOD_PRIVATE_PASSWORD）时生成，其中私密内容均为密文。
//   在 CI 中只生成 dist/，没有可用的密码就报错中止；平时在本机没有密码时只更新 local-site/，并删去旧的 dist/。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { requireDataDir, dataPaths } from '../lib/data-dir.mjs'
import { writeBuildStamp, installLocalSite, repoInfo, withMainLock, toolHash } from '../lib/local-sync.mjs'
import { PASSWORD_ENV, isCI, passwordProblem, publicRepoProblem } from '../lib/private.mjs'
import { normalizePassword } from '../lib/seal.mjs'
import { msg } from '../lib/lang.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const data = dataPaths(requireDataDir())
process.env.LOD_DATA = data.dir
const { dist, local } = data
// 读出后即从环境变量中删去，构建中启动的其他程序不再得到密码
const password = process.env[PASSWORD_ENV] || ''
delete process.env[PASSWORD_ENV]

process.env.LOD_QUIET = '1'
// 在主目录中构建时持有与 lod sync 相同的锁，构建途中不会被重装依赖（见 withMainLock）
let page = dist // 可直接阅读的网页：没有私密课程时就是 dist/
let published = true
const fail = (problem) => {
  console.error(problem + msg('。', '.'))
  process.exit(1)
}
const stamp = await withMainLock(data.dir, async () => {
  const { siteConfig, hasPrivate, unusedAttachments } = await import('../vite.config.mjs')
  const make = (opts) => build({ configFile: false, ...siteConfig(opts) })
  const secret = hasPrivate()
  if (!secret) await make()
  else {
    // 先删去旧的线上版本：无论此后因何中止，都不会留下可能含明文的 dist/ 被发布
    fs.rmSync(dist, { recursive: true, force: true })
    published = isCI() || !!normalizePassword(password)
    if (published) {
      const problem = passwordProblem(password) || (isCI() && publicRepoProblem())
      if (problem) fail(problem)
      await make({ password })
      const omitted = unusedAttachments()
      if (omitted.length) console.log(msg(`有私密内容时，未被引用的附件不发布（${omitted.length} 个）${isCI() ? '' : '：' + omitted.join('、')}`, `With private content, attachments that nothing refers to are not published (${omitted.length})${isCI() ? '' : ': ' + omitted.join(', ')}`))
    }
    page = isCI() ? null : path.join(data.cache, 'local-build')
    if (page) await make({ outDir: page })
  }

  // 旧网址（如 /learn-on-demand/computer-networks/security/ipsec-vpn）跳转到新网址的对应页面
  for (const dir of new Set([published && dist, page].filter(Boolean))) fs.writeFileSync(
    path.join(dir, '404.html'),
    `<!doctype html><html lang="${msg('zh-CN', 'en')}"><head><meta charset="utf-8"><title>${msg('正在跳转', 'Redirecting')}</title><script>
(function () {
  var p = location.pathname
  var base = /\\.github\\.io$/.test(location.hostname) ? '/' + p.split('/')[1] + '/' : '/'
  var rest = p.slice(base.length).replace(/\\.html$/, '').replace(/\\/(index)?$/, '')
  location.replace(base + (rest ? '#/' + rest : '') + location.hash)
})()
</script></head><body><p>${msg('正在跳转到新的页面地址……', 'Redirecting to the new address of this page…')}</p></body></html>
`,
    'utf8',
  )

  // 记下构建依据；本地网页整体替换，且不会用较旧提交的构建覆盖已安装的较新版本
  const stamp = writeBuildStamp(data.dir)
  const installed = page && installLocalSite(page, data.dir, stamp.clean ? stamp.commit : null)
  // 有私密课程时 dist/ 不可用作本地网页；lod sync 改为复制 local-site/，没有装上时重新构建
  if (secret) writeBuildStamp(data.dir, { site: installed ? 'local-site' : 'none' })
  return stamp
})
if (!page) {
  console.log(msg(`线上版本已生成：${dist}（私密内容已加密）`, `Online version built: ${dist} (private content is encrypted)`))
  process.exit(0)
}
const mb = (n) => (n / 1024 / 1024).toFixed(1)
const contentDir = path.join(page, 'content')
const lazyBytes = fs.existsSync(contentDir) ? fs.readdirSync(contentDir).reduce((n, f) => n + fs.statSync(path.join(contentDir, f)).size, 0) : 0
// 首次打开只加载 index.html；各课程正文与搜索索引按需加载
const size = msg(`首次打开 ${mb(fs.statSync(path.join(page, 'index.html')).size)} MB，按需加载的课程内容共 ${mb(lazyBytes)} MB`, `${mb(fs.statSync(path.join(page, 'index.html')).size)} MB on first load, ${mb(lazyBytes)} MB of course content loaded on demand`)

const online =
  page === dist
    ? msg('线上版本为同一份构建', 'the online version is the same build')
    : published
      ? msg('线上版本已另行生成在 dist/ 中，私密内容已加密', 'the online version is in dist/, with private content encrypted')
      : msg('有私密内容，本机未设置密码，未生成 dist/；线上版本由 CI 加密后生成', 'there is private content and no password here, so dist/ was not built; CI builds the encrypted online version')

// 在 git 工作树中构建时，读者打开的是主目录的本地网页：构建完立即装过去，不等推送与 CI。
// 只在这份构建包含主目录现有网页的全部内容时安装（会话先 pull --rebase 再构建即满足），不会让别的会话已推送的内容消失。
// 读者的本地网页只装由主目录所装的本工具版本构建的网页：工作树中装的可能是别的版本（例如尚未随 package-lock.json 更新），
// 装过去会让本地网页与线上不一致；这时留给推送后的 lod sync 用主目录的版本构建。
const info = repoInfo(data.dir)
const reader = info?.inWorktree ? info.main : data.dir
const mainTool = info?.inWorktree ? toolHash(path.join(info.mainTop, 'node_modules', '.package-lock.json')) : null
const sameTool = !mainTool || stamp.tool === mainTool
if (info?.inWorktree && stamp.clean && sameTool && installLocalSite(page, info.main, stamp.commit, { onlyIfNewer: true }))
  console.log(msg(`网页已更新：${path.join(info.main, 'local-site', 'index.html')}（读者打开的本地网页；${online}，推送后发布；${size}）`, `Site updated: ${path.join(info.main, 'local-site', 'index.html')} (the reader's local page; ${online}, published after a push; ${size})`))
else if (info?.inWorktree)
  console.log(msg(`工作树中的网页已更新，读者的本地网页（${path.join(reader, 'local-site', 'index.html')}）将在推送后由 lod sync 更新：${!stamp.clean ? '课程有未提交的改动，请先提交' : !sameTool ? '本工作树与主目录安装的 learn-on-demand 版本不同（以 package-lock.json 为准，可运行 npm ci）' : '这份构建不包含其他会话刚推送的内容，请先 git pull --rebase origin main 再构建'}。`, `The page in this worktree is updated. The reader's local page (${path.join(reader, 'local-site', 'index.html')}) will be updated by lod sync after a push: ${!stamp.clean ? 'there are uncommitted changes; commit them first' : !sameTool ? 'this worktree and the main directory have different learn-on-demand versions (package-lock.json decides; run npm ci)' : 'this build lacks content just pushed by other sessions; run git pull --rebase origin main and build again'}.`))
else console.log(msg(`网页已更新：${path.join(local, 'index.html')}（${online}；${size}）`, `Site updated: ${path.join(local, 'index.html')} (${online}; ${size})`))

if (page !== dist) fs.rmSync(page, { recursive: true, force: true })
