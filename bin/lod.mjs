#!/usr/bin/env node
// learn-on-demand 命令行。各命令作用于学习数据目录（查找顺序见 lib/data-dir.mjs），用法见下面的 usage()。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { locateDataDir, readDataConfig, dataPaths, globalConfigPath, CONFIG_FILE } from '../lib/data-dir.mjs'
import { syncSkill, skillCopyPath } from '../lib/skill.mjs'
import { spawnSync } from 'node:child_process'
import { installHook, readerDataDir, syncLocal, syncInBackground, toolOutdated, npmCi } from '../lib/local-sync.mjs'
import { msg, setCliLang, cliLang, isLangTag } from '../lib/lang.mjs'

// 安装推送后自动更新本地网页的 git 钩子；失败不影响命令本身
function ensureHook(dir) {
  try {
    installHook(dir)
  } catch {}
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPTS = { outline: 'outline.mjs', scaffold: 'scaffold.mjs', links: 'links.mjs', find: 'find.mjs', check: 'check.mjs', build: 'build.mjs' }

function takeOption(args, name) {
  const i = args.indexOf(name)
  if (i < 0) return undefined
  const v = args[i + 1]
  if (!v || v.startsWith('--')) {
    console.error(msg(`${name} 后需要一个值。`, `${name} needs a value.`))
    process.exit(2)
  }
  args.splice(i, 2)
  return v
}

const args = process.argv.slice(2)
const flag = takeOption(args, '--data')
const cmd = args.shift()
if (cmd !== 'init') {
  const here = locateDataDir({ flag })
  if (here) setCliLang(readDataConfig(here.dir).lang)
}

// 工作树中装的本工具版本与 package-lock.json 记录的不同时（别的会话更新了本工具），先按记录重装，再用新装的版本运行同一条命令
if (cmd && !['help', '--help', '-h', 'init'].includes(cmd) && !process.env.LOD_TOOL_UPDATED) {
  const found = locateDataDir({ flag })
  if (found && toolOutdated(found.dir)) {
    console.log(msg('本工作树安装的 learn-on-demand 与 package-lock.json 记录的版本不同，正在按记录重新安装（npm ci）……', 'The learn-on-demand installed in this worktree differs from package-lock.json. Reinstalling the recorded version (npm ci)…'))
    try {
      npmCi(found.dir)
    } catch (e) {
      console.error(msg(`重新安装失败，请在 ${found.dir} 中运行 npm ci：${String(e.stderr || e.message).split('\n')[0]}`, `Reinstalling failed. Run npm ci in ${found.dir}: ${String(e.stderr || e.message).split('\n')[0]}`))
      process.exit(1)
    }
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, LOD_TOOL_UPDATED: '1' } })
    process.exit(r.status ?? 1)
  }
}

const usage = () =>
  msg(
    `用法：lod <命令> [--data <学习数据目录>]
  lod init [目录] [--site <线上网址>] [--lang <语言>]
                                        新建或登记学习数据目录，并设为默认；语言如 zh、en，默认为系统语言
  lod where                             显示当前使用的数据目录、线上网址与本地网页
  lod outline [课程]                    列出课程，或打印某门课程的完整目录
  lod scaffold <大纲.yaml>              按大纲生成课程骨架，已存在的文件不覆盖
  lod find <名称> [<别名> ...]          在全书中查找一个概念讲在哪里，写新知识点之前查看
  lod links <课程/章/节>[#ID]           列出链接到这一节（或其中某个小标题）的各处，修订前查看
  lod check                             检查课程文件是否符合约定
  lod build                             构建网页（数据目录下的 dist/ 与 local-site/）
  lod dev                               启动开发服务器（仅供 agent 检查界面）
  lod image <照片> <目标>               整理照片放进 courses/public/<目标>（摆正、缩小、去掉元数据）
  lod skill                             把本工具的 skill 复制到数据目录的 .claude/skills（云端会话使用）
  lod sync                              把主目录更新到最新提交并重新构建本地网页（推送后由 git 钩子自动运行）`,
    `Usage: lod <command> [--data <learning data directory>]
  lod init [dir] [--site <url>] [--lang <language>]
                                        create or register a learning data directory and make it the default;
                                        language is a tag such as en or zh, the system language by default
  lod where                             show the data directory, the online address and the local page
  lod outline [course]                  list the courses, or print the full outline of one course
  lod scaffold <outline.yaml>           create a course skeleton from an outline; existing files are kept
  lod find <name> [<alias> ...]         find where a concept is explained; use it before writing a new one
  lod links <course/chapter/section>[#ID]
                                        list what links to a section or heading; use it before a revision
  lod check                             check the course files against the conventions
  lod build                             build the site (dist/ and local-site/ in the data directory)
  lod dev                               start a development server (for agents checking the interface)
  lod image <photo> <target>            straighten and shrink a photo, remove its metadata, save it under courses/public/
  lod skill                             copy the skill into .claude/skills of the data directory (for cloud sessions)
  lod sync                              bring the main directory to the latest commit and rebuild the local page (run by a git hook after a push)`,
  )

const writeJson = (file, obj) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', 'utf8')
}

function init() {
  const site = takeOption(args, '--site')
  const lang = takeOption(args, '--lang')
  if (lang && !isLangTag(lang)) {
    console.error(msg(`--lang 应为语言标签，例如 zh、en、ja：${lang}`, `--lang must be a language tag such as en, zh or ja: ${lang}`))
    process.exit(2)
  }
  const dir = path.resolve(args[0] || flag || '.')
  const cfgFile = path.join(dir, CONFIG_FILE)
  const fresh = !fs.existsSync(cfgFile)
  fs.mkdirSync(path.join(dir, 'courses'), { recursive: true })
  // 已有的配置只改这次给出的项；lang 为读者的语言，决定网页界面、提问标题与新课程的默认语言
  const old = fresh ? { lang: lang || cliLang() } : readDataConfig(dir)
  setCliLang(lang || old.lang)
  if (fresh || site || lang) writeJson(cfgFile, { ...old, site: site || old.site || '', ...(lang ? { lang } : {}) })
  const profile = path.join(dir, 'profile.md')
  if (!fs.existsSync(profile)) {
    fs.writeFileSync(
      profile,
      msg('# 读者画像\n\n' +
        '写作深浅以此为准。agent 编写教科书前先读本文件；读者说明了新的背景或偏好时，agent 在此补充。\n\n' +
        '- 学习阶段与基础：（例如：计算机硕士在读，基础课学过但不扎实）\n' +
        '- 学习目的：（例如：为求职补课，目标岗位）\n' +
        '- 偏好：（例如：喜欢类比、图与交互演示；不想在已经会的内容上花时间）\n', '# Reader profile\n\n' +
          'This decides how deep the textbook goes. The agent reads it before writing, and adds to it when the reader mentions new background or preferences.\n\n' +
          '- Background: (for example: a computing master\'s student who has taken the basic courses but is not yet confident in them)\n' +
          '- Goals: (for example: preparing for interviews, target role)\n' +
          '- Preferences: (for example: likes analogies, diagrams and interactive demos; does not want to spend time on what is already known)\n'),
      'utf8',
    )
  }
  const ignore = path.join(dir, '.gitignore')
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, 'node_modules/\n.cache/\ndist/\nlocal-site/\n', 'utf8')
  // 依赖本工具的 package.json：npm install 后即可运行 npx lod，并把 skill 复制进数据目录
  const pkg = path.join(dir, 'package.json')
  if (!fs.existsSync(pkg))
    writeJson(pkg, {
      name: path.basename(dir).toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'learning',
      private: true,
      description: msg('个人教科书（学习数据），由 learn-on-demand 构建为网页。', 'A personal textbook (learning data), built into a website by learn-on-demand.'),
      scripts: { build: 'lod build', check: 'lod check', outline: 'lod outline', postinstall: 'lod skill' },
      dependencies: { 'learn-on-demand': 'github:RuiquanQiao/learn-on-demand' },
    })
  // 推送到 GitHub 后自动构建并发布网页（GitHub Pages）
  const workflow = path.join(dir, '.github', 'workflows', 'pages.yml')
  if (!fs.existsSync(workflow)) {
    fs.mkdirSync(path.dirname(workflow), { recursive: true })
    fs.copyFileSync(path.join(root, 'templates', 'data', '.github', 'workflows', 'pages.yml'), workflow)
  }
  const g = globalConfigPath()
  let gc = {}
  try {
    gc = JSON.parse(fs.readFileSync(g, 'utf8'))
  } catch {}
  writeJson(g, { ...gc, data: dir.replace(/\\/g, '/') })
  syncSkill(dir)
  ensureHook(dir)
  console.log(msg(`${fresh ? '已新建' : '已登记'}学习数据目录：${dir}`, `Learning data directory ${fresh ? 'created' : 'registered'}: ${dir}`))
  console.log(msg(`已设为默认数据目录（${g}）。在任何文件夹中提问，知识都会归档到这里。`, `It is now the default (${g}). Questions asked in any folder are filed here.`))
  if (fresh) {
    console.log(msg('\n接下来：', '\nNext:'))
    console.log(msg(`  1. cd "${dir}" && npm install（生成的 package-lock.json 要一并提交：线上网页按它安装同一版本的构建工具，与本地网页完全一致）`, `  1. cd "${dir}" && npm install (commit the package-lock.json it creates: the online page is then built by the same tool version as the local page)`))
    console.log(msg('  2. 补充 profile.md（读者画像），agent 按它决定写作深浅', '  2. Fill in profile.md (the reader profile), which decides how deep the agent writes'))
    console.log(msg('  3. 建为 Git 仓库并推送到 GitHub，在仓库的 Settings → Pages 中把 Source 设为 GitHub Actions，即可获得线上网址', '  3. Make it a Git repository and push it to GitHub, then set Source to GitHub Actions in Settings → Pages to get an online address'))
  }
}

function dataDirOrExit() {
  const found = locateDataDir({ flag })
  if (!found) {
    console.error(msg('未找到学习数据目录。运行 lod init <目录> 新建或登记。', 'No learning data directory found. Run lod init <dir> to create or register one.'))
    process.exit(1)
  }
  return found.dir
}

async function image() {
  const max = Number(takeOption(args, '--max')) || undefined
  const [src, target] = args
  if (!src || !target) {
    console.error(msg('用法：lod image <照片> <目标>，目标为 courses/public 下的路径，例如 scans/linear-algebra-eigen-1.jpg', 'Usage: lod image <photo> <target>, where target is a path under courses/public, for example scans/linear-algebra-eigen-1.jpg'))
    process.exit(2)
  }
  const rel = target.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^courses\/public\//, '').replace(/\.[a-z0-9]+$/i, '') + '.jpg'
  const dest = path.join(dataPaths(dataDirOrExit()).courses, 'public', rel)
  const { prepareImage } = await import('../lib/image.mjs')
  const r = await prepareImage(path.resolve(src), dest, { max })
  console.log(msg(`已保存：${dest}（${r.width}×${r.height}，${Math.round(r.bytes / 1024)} KB）`, `Saved: ${dest} (${r.width}×${r.height}, ${Math.round(r.bytes / 1024)} KB)`))
  console.log(msg(`正文中引用：/${rel}`, `Reference in the text: /${rel}`))
}

function where() {
  const found = locateDataDir({ flag })
  if (!found) {
    console.log(msg('未找到学习数据目录。运行 lod init <目录> 新建或登记。', 'No learning data directory found. Run lod init <dir> to create or register one.'))
    process.exit(1)
  }
  const how = msg({ flag: '--data 参数', env: '环境变量 LOD_DATA', cwd: '当前文件夹', global: `全局配置 ${globalConfigPath()}` }, { flag: 'the --data option', env: 'the LOD_DATA environment variable', cwd: 'the current folder', global: `the global configuration ${globalConfigPath()}` })[found.from]
  const { site } = readDataConfig(found.dir)
  console.log(msg(`数据目录：${found.dir}（来自${how}）`, `Data directory: ${found.dir} (from ${how})`))
  // 在 git 工作树中时，给出读者实际打开的主目录中的本地网页
  console.log(msg(`本地网页：${pathToFileURL(path.join(dataPaths(readerDataDir(found.dir)).local, 'index.html')).href}`, `Local page: ${pathToFileURL(path.join(dataPaths(readerDataDir(found.dir)).local, 'index.html')).href}`))
  console.log(msg(`线上网页：${site || '未配置（lod.config.json 的 site）'}`, `Online page: ${site || 'not configured (site in lod.config.json)'}`))
}

if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
  console.log(usage())
} else if (cmd === 'init') {
  init()
} else if (cmd === 'where') {
  where()
} else if (cmd === 'image') {
  await image()
} else if (cmd === 'skill') {
  const dir = dataDirOrExit()
  ensureHook(dir)
  console.log(syncSkill(dir) ? msg(`已更新 ${skillCopyPath(dir)}`, `Updated ${skillCopyPath(dir)}`) : msg('skill 已是最新版本。', 'The skill is up to date.'))
} else if (cmd === 'sync') {
  const dir = dataDirOrExit()
  if (args.includes('--background')) {
    syncInBackground(dir)
  } else {
    const r = syncLocal(dir, { log: (s) => console.log(`[${new Date().toISOString()}] ${s}`) })
    for (const n of r.notes) console.log(n)
    if (r.status === 'updated') console.log(msg(`本地网页已更新：${path.join(dataPaths(r.dir).local, 'index.html')}`, `Local page updated: ${path.join(dataPaths(r.dir).local, 'index.html')}`))
  }
} else if (SCRIPTS[cmd] || cmd === 'dev') {
  const found = locateDataDir({ flag })
  if (found) process.env.LOD_DATA = found.dir
  if (found && cmd === 'build') ensureHook(found.dir)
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
  console.error(msg(`未知命令：${cmd}\n\n${usage()}`, `Unknown command: ${cmd}\n\n${usage()}`))
  process.exit(2)
}
