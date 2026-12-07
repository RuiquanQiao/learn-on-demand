#!/usr/bin/env node
// learn-on-demand 命令行。各命令作用于学习数据目录（查找顺序见 lib/data-dir.mjs）。
//   lod init [目录] [--site <线上网址>]   新建或登记学习数据目录，并设为默认
//   lod where                             显示当前使用的数据目录、线上网址与本地网页
//   lod outline [课程]                    列出课程，或打印某门课程的完整目录
//   lod scaffold <大纲.yaml>              按大纲生成课程骨架，已存在的文件不覆盖
//   lod check                             检查课程文件是否符合约定
//   lod build                             构建网页（数据目录下的 dist/ 与 local-site/）
//   lod dev                               启动开发服务器（仅供 agent 检查界面）
// 任何命令都可加 --data <目录> 指定数据目录。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { locateDataDir, readDataConfig, dataPaths, globalConfigPath, CONFIG_FILE } from '../lib/data-dir.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPTS = { outline: 'outline.mjs', scaffold: 'scaffold.mjs', check: 'check.mjs', build: 'build.mjs' }

function takeOption(args, name) {
  const i = args.indexOf(name)
  if (i < 0) return undefined
  const v = args[i + 1]
  if (!v || v.startsWith('--')) {
    console.error(`${name} 后需要一个值。`)
    process.exit(2)
  }
  args.splice(i, 2)
  return v
}

const args = process.argv.slice(2)
const flag = takeOption(args, '--data')
const cmd = args.shift()

const USAGE = fs
  .readFileSync(fileURLToPath(import.meta.url), 'utf8')
  .split('\n')
  .filter((l) => l.startsWith('//'))
  .slice(1)
  .map((l) => l.slice(3))
  .join('\n')

const writeJson = (file, obj) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', 'utf8')
}

function init() {
  const site = takeOption(args, '--site')
  const dir = path.resolve(args[0] || flag || '.')
  const cfgFile = path.join(dir, CONFIG_FILE)
  const fresh = !fs.existsSync(cfgFile)
  fs.mkdirSync(path.join(dir, 'courses'), { recursive: true })
  if (fresh || site) writeJson(cfgFile, { ...(fresh ? {} : readDataConfig(dir)), site: site || '' })
  const profile = path.join(dir, 'profile.md')
  if (!fs.existsSync(profile)) {
    fs.writeFileSync(
      profile,
      '# 读者画像\n\n' +
        '写作深浅以此为准。agent 编写教科书前先读本文件；读者说明了新的背景或偏好时，agent 在此补充。\n\n' +
        '- 学习阶段与基础：（例如：计算机硕士在读，基础课学过但不扎实）\n' +
        '- 学习目的：（例如：为求职补课，目标岗位）\n' +
        '- 偏好：（例如：喜欢类比、图与交互演示；不想在已经会的内容上花时间）\n',
      'utf8',
    )
  }
  const ignore = path.join(dir, '.gitignore')
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, 'node_modules/\n.cache/\ndist/\nlocal-site/\n', 'utf8')
  const g = globalConfigPath()
  let gc = {}
  try {
    gc = JSON.parse(fs.readFileSync(g, 'utf8'))
  } catch {}
  writeJson(g, { ...gc, data: dir.replace(/\\/g, '/') })
  console.log(`${fresh ? '已新建' : '已登记'}学习数据目录：${dir}`)
  console.log(`已设为默认数据目录（${g}）。在任何文件夹中提问，知识都会归档到这里。`)
}

function where() {
  const found = locateDataDir({ flag })
  if (!found) {
    console.log('未找到学习数据目录。运行 lod init <目录> 新建或登记。')
    process.exit(1)
  }
  const how = { flag: '--data 参数', env: '环境变量 LOD_DATA', cwd: '当前文件夹', global: `全局配置 ${globalConfigPath()}` }[found.from]
  const { site } = readDataConfig(found.dir)
  console.log(`数据目录：${found.dir}（来自${how}）`)
  console.log(`本地网页：${pathToFileURL(path.join(dataPaths(found.dir).local, 'index.html')).href}`)
  console.log(`线上网页：${site || '未配置（lod.config.json 的 site）'}`)
}

if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
  console.log(USAGE)
} else if (cmd === 'init') {
  init()
} else if (cmd === 'where') {
  where()
} else if (SCRIPTS[cmd] || cmd === 'dev') {
  const found = locateDataDir({ flag })
  if (found) process.env.LOD_DATA = found.dir
  if (cmd === 'dev') {
    const { createServer } = await import('vite')
    const server = await createServer({ configFile: path.join(root, 'vite.config.mjs') })
    await server.listen()
    server.printUrls()
  } else {
    const script = path.join(root, 'scripts', SCRIPTS[cmd])
    process.argv = [process.argv[0], script, ...args]
    await import(pathToFileURL(script).href)
  }
} else {
  console.error(`未知命令：${cmd}\n\n${USAGE}`)
  process.exit(2)
}
