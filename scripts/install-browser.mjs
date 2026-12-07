// 安装网页测试所用的 chrome-headless-shell（纯无头版，不创建窗口）到 puppeteer 的全局缓存，
// 本机所有项目共用。已安装同一版本时直接跳过。
import os from 'node:os'
import path from 'node:path'
import { install, resolveBuildId, detectBrowserPlatform, Browser } from '@puppeteer/browsers'

const cacheDir = process.env.PUPPETEER_CACHE_DIR || path.join(os.homedir(), '.cache', 'puppeteer')
const platform = detectBrowserPlatform()
const buildId = await resolveBuildId(Browser.CHROMEHEADLESSSHELL, platform, 'stable')
const result = await install({ browser: Browser.CHROMEHEADLESSSHELL, buildId, cacheDir })
console.log(`chrome-headless-shell ${buildId}：${result.executablePath}`)
