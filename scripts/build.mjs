// 用法：npm run build（npm run build:local 与之相同）
// 构建一次，在学习数据目录中得到两份完全相同的网页：
//   dist/        推送后由数据仓库的 CI 发布到线上
//   local-site/  双击 local-site/index.html 即可打开
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { requireDataDir, dataPaths } from '../lib/data-dir.mjs'
import { writeBuildStamp, installLocalSite, repoInfo, withMainLock, toolHash } from '../lib/local-sync.mjs'
import { msg } from '../lib/lang.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const data = dataPaths(requireDataDir())
process.env.LOD_DATA = data.dir
const { dist, local } = data

process.env.LOD_QUIET = '1'
// 在主目录中构建时持有与 lod sync 相同的锁，构建途中不会被重装依赖（见 withMainLock）
const stamp = await withMainLock(data.dir, async () => {
  await build({ configFile: path.join(root, 'vite.config.mjs') })

  // 旧网址（如 /learn-on-demand/computer-networks/security/ipsec-vpn）跳转到新网址的对应页面
  fs.writeFileSync(
    path.join(dist, '404.html'),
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
  installLocalSite(dist, data.dir, stamp.clean ? stamp.commit : null)
  return stamp
})
const mb = (n) => (n / 1024 / 1024).toFixed(1)
const contentDir = path.join(dist, 'content')
const lazyBytes = fs.existsSync(contentDir) ? fs.readdirSync(contentDir).reduce((n, f) => n + fs.statSync(path.join(contentDir, f)).size, 0) : 0
// 首次打开只加载 index.html；各课程正文与搜索索引按需加载
const size = msg(`首次打开 ${mb(fs.statSync(path.join(dist, 'index.html')).size)} MB，按需加载的课程内容共 ${mb(lazyBytes)} MB`, `${mb(fs.statSync(path.join(dist, 'index.html')).size)} MB on first load, ${mb(lazyBytes)} MB of course content loaded on demand`)

// 在 git 工作树中构建时，读者打开的是主目录的本地网页：构建完立即装过去，不等推送与 CI。
// 只在这份构建包含主目录现有网页的全部内容时安装（会话先 pull --rebase 再构建即满足），不会让别的会话已推送的内容消失。
// 读者的本地网页只装由主目录所装的本工具版本构建的网页：工作树中装的可能是别的版本（例如尚未随 package-lock.json 更新），
// 装过去会让本地网页与线上不一致；这时留给推送后的 lod sync 用主目录的版本构建。
const info = repoInfo(data.dir)
const reader = info?.inWorktree ? info.main : data.dir
const mainTool = info?.inWorktree ? toolHash(path.join(info.mainTop, 'node_modules', '.package-lock.json')) : null
const sameTool = !mainTool || stamp.tool === mainTool
if (info?.inWorktree && stamp.clean && sameTool && installLocalSite(dist, info.main, stamp.commit, { onlyIfNewer: true }))
  console.log(msg(`网页已更新：${path.join(info.main, 'local-site', 'index.html')}（读者打开的本地网页；线上版本为同一份文件，推送后发布；${size}）`, `Site updated: ${path.join(info.main, 'local-site', 'index.html')} (the reader's local page; the same files are published online after a push; ${size})`))
else if (info?.inWorktree)
  console.log(msg(`工作树中的网页已更新，读者的本地网页（${path.join(reader, 'local-site', 'index.html')}）将在推送后由 lod sync 更新：${!stamp.clean ? '课程有未提交的改动，请先提交' : !sameTool ? '本工作树与主目录安装的 learn-on-demand 版本不同（以 package-lock.json 为准，可运行 npm ci）' : '这份构建不包含其他会话刚推送的内容，请先 git pull --rebase origin main 再构建'}。`, `The page in this worktree is updated. The reader's local page (${path.join(reader, 'local-site', 'index.html')}) will be updated by lod sync after a push: ${!stamp.clean ? 'there are uncommitted changes; commit them first' : !sameTool ? 'this worktree and the main directory have different learn-on-demand versions (package-lock.json decides; run npm ci)' : 'this build lacks content just pushed by other sessions; run git pull --rebase origin main and build again'}.`))
else console.log(msg(`网页已更新：${path.join(local, 'index.html')}（线上版本为同一份构建；${size}）`, `Site updated: ${path.join(local, 'index.html')} (the online version is the same build; ${size})`))
