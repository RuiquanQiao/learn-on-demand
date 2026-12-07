// 用法：npm run build（npm run build:local 与之相同）
// 构建一次，在学习数据目录中得到两份完全相同的网页：
//   dist/        推送后由数据仓库的 CI 发布到线上
//   local-site/  双击 local-site/index.html 即可打开
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { requireDataDir, dataPaths } from '../lib/data-dir.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const data = dataPaths(requireDataDir())
process.env.LOD_DATA = data.dir
const { dist, local } = data

process.env.LOD_QUIET = '1'
await build({ configFile: path.join(root, 'vite.config.mjs') })

// 旧网址（如 /learn-on-demand/computer-networks/security/ipsec-vpn）跳转到新网址的对应页面
fs.writeFileSync(
  path.join(dist, '404.html'),
  `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>正在跳转</title><script>
(function () {
  var p = location.pathname
  var base = /\\.github\\.io$/.test(location.hostname) ? '/' + p.split('/')[1] + '/' : '/'
  var rest = p.slice(base.length).replace(/\\.html$/, '').replace(/\\/(index)?$/, '')
  location.replace(base + (rest ? '#/' + rest : '') + location.hash)
})()
</script></head><body><p>正在跳转到新的页面地址……</p></body></html>
`,
  'utf8',
)

fs.rmSync(local, { recursive: true, force: true })
fs.cpSync(dist, local, { recursive: true })

const size = (fs.statSync(path.join(dist, 'index.html')).size / 1024 / 1024).toFixed(1)
console.log(`网页已更新：${path.join(local, 'index.html')}（线上版本为同一份文件，${size} MB）`)
