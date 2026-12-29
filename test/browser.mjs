// 网页测试共用：查找可用的浏览器。
// 优先使用 chrome-headless-shell（纯无头版，不创建任何窗口）。本机安装的 Edge / Chrome 在无头模式下
// 仍会创建隐藏的顶层窗口，测试期间出现在 Alt+Tab 中却无法打开（"幽灵窗口"）。
// chrome-headless-shell 安装在 puppeteer 的全局缓存中，供本机所有项目共用：npm run browser:install
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

function findHeadlessShell() {
  const cache = process.env.PUPPETEER_CACHE_DIR || path.join(os.homedir(), '.cache', 'puppeteer')
  const dir = path.join(cache, 'chrome-headless-shell')
  if (!fs.existsSync(dir)) return null
  const exe = process.platform === 'win32' ? 'chrome-headless-shell.exe' : 'chrome-headless-shell'
  const versions = fs
    .readdirSync(dir)
    .map((name) => ({ name, version: name.split('-').pop().split('.').map(Number) }))
    .filter((v) => v.version.length === 4 && v.version.every(Number.isFinite))
    .sort((a, b) => {
      for (let i = 0; i < 4; i++) if (a.version[i] !== b.version[i]) return b.version[i] - a.version[i]
      return 0
    })
  for (const v of versions) {
    const root = path.join(dir, v.name)
    const sub = fs.readdirSync(root).find((s) => fs.existsSync(path.join(root, s, exe)))
    if (sub) return path.join(root, sub, exe)
  }
  return null
}

function findSystemBrowser() {
  const candidates = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
  ]
  return candidates.find((p) => fs.existsSync(p)) || null
}

export function findBrowser() {
  const found = process.env.CHROME_PATH || findHeadlessShell() || findSystemBrowser()
  if (!found) throw new Error('未找到可用的浏览器：请运行 npm run browser:install，或通过环境变量 CHROME_PATH 指定')
  return found
}

// puppeteer.launch 的共用选项
// lang：浏览器的首选语言，决定网页界面的默认语言（示例数据目录未登记语言）；测试默认为中文
export function launchOptions({ lang = 'zh-CN' } = {}) {
  const executablePath = findBrowser()
  const shell = path.basename(executablePath).startsWith('chrome-headless-shell')
  if (!shell && process.platform === 'win32' && !process.env.CHROME_PATH) {
    console.warn('未找到 chrome-headless-shell，改用系统浏览器；测试期间 Alt+Tab 中会出现无法打开的窗口。请运行 npm run browser:install')
  }
  return {
    executablePath,
    headless: shell ? 'shell' : true,
    // CI 容器中 Chrome 的沙箱不可用
    args: [`--accept-lang=${lang}`, ...(process.env.CI ? ['--no-sandbox'] : [])],
  }
}
