// 网页构建配置。
// 产物是 dist/ 下的 index.html（脚本、样式、课程结构内联）、content/*.js（各课程正文与搜索索引，按需加载）、
// fonts/<字体>.js（按需加载的字体子集）以及 courses/public 中的演示文件。content 与 fonts 都用普通 script 标签加载，双击打开时同样可用。
// 本地双击打开的版本与线上版本是同一份产物，见 scripts/build.mjs。
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import fs from 'node:fs'
import { buildContent } from './lib/content.mjs'
import { FONT_SETS, buildFontScript } from './lib/fonts.mjs'
import { requireDataDir, readDataConfig, dataPaths } from './lib/data-dir.mjs'
import { setSite } from './lib/export.mjs'
import { inlineJson, splitContent } from './lib/split.mjs'
import { openCache, cacheRoot } from './lib/cache.mjs'
import { htmlLang, isZh, msg } from './lib/lang.mjs'
import { BRAND } from './app/brand.js'

const root = path.dirname(fileURLToPath(import.meta.url))
// 课程等学习数据在独立的数据目录中（见 lib/data-dir.mjs），产物也写回数据目录
const data = dataPaths(requireDataDir())
const { site, lang } = readDataConfig(data.dir)
// 网页的初始标题与语言（脚本运行前显示，也用于链接预览）：按读者的语言，未配置时为英文；打开后随界面语言更新
const first = isZh(lang) ? 'zh' : 'en'
setSite(site)
const coursesDir = data.courses
const VIRTUAL = 'virtual:lod-content'
const RESOLVED = '\0' + VIRTUAL

// 构建缓存（lib/cache.mjs）：没改的节不再渲染、不再比较修订，字体用到的字没变就不再裁剪。LOD_NO_CACHE=1 时不用缓存。
const cache = process.env.LOD_NO_CACHE ? null : openCache(cacheRoot(data.dir))
// 课程内容每次构建只读一遍；开发时课程文件变化后清空重读
let built = null
const content = () => (built ||= buildContent(coursesDir, { cache, lang: lang || undefined }))
const split = () => (content().split ||= splitContent({ ...content(), site, lang }))

/**
 * 课程结构作为虚拟模块内联进网页；各课程的正文与搜索索引写成 content/ 下按需加载的脚本（见 lib/split.mjs）。
 * 开发时课程文件变化后自动刷新。
 */
function lodContent() {
  return {
    name: 'lod-content',
    transformIndexHtml: { order: 'pre', handler: (html) => html.replace('%LOD_LANG%', htmlLang(first)).replace('%LOD_NAME%', BRAND[first].name) },
    resolveId(id) {
      if (id === VIRTUAL) return RESOLVED
    },
    load(id) {
      if (id !== RESOLVED) return
      const { broken, invalid } = content()
      if (invalid.length) this.error(msg('课程设置有误：\n', 'Invalid course settings:\n') + invalid.join('\n'))
      if (broken.length) this.error(msg('教科书中有失效的站内链接：\n', 'Broken internal links in the textbook:\n') + broken.join('\n'))
      return `export default ${inlineJson(split().main)}`
    },
    generateBundle() {
      for (const { name, source } of split().files) this.emitFile({ type: 'asset', fileName: name, source })
    },
    closeBundle() {
      // 删去被改写的节留下的旧缓存
      cache?.prune()
    },
    configureServer(server) {
      const questionsDir = path.join(data.dir, 'questions')
      server.watcher.add([coursesDir, questionsDir])
      const reload = (file) => {
        const f = path.resolve(file)
        if (!(f.startsWith(coursesDir) || f.startsWith(questionsDir)) || !file.endsWith('.md')) return
        built = null
        const mod = server.moduleGraph.getModuleById(RESOLVED)
        if (mod) server.moduleGraph.invalidateModule(mod)
        server.ws.send({ type: 'full-reload' })
      }
      server.watcher.on('change', reload).on('add', reload).on('unlink', reload)
      server.middlewares.use((req, res, next) => {
        const url = (req.url || '').split('?')[0].replace(/^\//, '')
        const file = url.startsWith('content/') && split().files.find((f) => f.name === url)
        if (!file) return next()
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
        res.end(file.source)
      })
    },
  }
}

/** 网页上可能出现的全部文字：课程内容、界面文字、ASCII 可见字符 */
function allText() {
  const { courses, pages } = content()
  const appDir = path.join(root, 'app')
  const ui = fs
    .readdirSync(appDir, { recursive: true })
    .filter((f) => /\.(jsx?|html)$/.test(f))
    .map((f) => fs.readFileSync(path.join(appDir, f), 'utf8'))
    .join('')
  let ascii = ''
  for (let c = 0x20; c < 0x7f; c++) ascii += String.fromCharCode(c)
  // 修订记录中旧版本的文字（修改前的原文、已删除的内容）也会显示，一并计入
  const old = (p) => (p.rev ? p.rev.versions.flatMap((v) => [...v.modified.map((x) => x.old), ...v.deleted.flatMap((x) => x.old)]) : [])
  const text = (h) => h.replace(/<[^>]+>/g, '')
  return JSON.stringify(courses) + JSON.stringify(content().questions) + Object.values(pages).map((p) => text(p.html) + old(p).map(text).join('')).join('') + ui + ascii + '“”‘’—…·'
}

/** 每套字体生成 fonts/<key>.js，只含网页用到的字；网页选用某套字体时才加载对应文件。 */
function lodFonts() {
  const fontJs = new Map()
  return {
    name: 'lod-fonts',
    async generateBundle() {
      const text = allText()
      for (const key of Object.keys(FONT_SETS)) {
        const { js } = await buildFontScript(key, text, cache)
        this.emitFile({ type: 'asset', fileName: `fonts/${key}.js`, source: js })
      }
    },
    configureServer(server) {
      server.watcher.on('change', () => fontJs.clear())
      server.middlewares.use(async (req, res, next) => {
        const m = /^\/fonts\/(\w+)\.js$/.exec(req.url || '')
        if (!m || !FONT_SETS[m[1]]) return next()
        if (!fontJs.has(m[1])) fontJs.set(m[1], (await buildFontScript(m[1], allText(), cache)).js)
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
        res.end(fontJs.get(m[1]))
      })
    },
  }
}

export default defineConfig({
  root: path.join(root, 'app'),
  base: './',
  publicDir: path.join(coursesDir, 'public'),
  server: { port: 5173, fs: { allow: [root, data.dir] } },
  plugins: [react(), lodContent(), lodFonts(), viteSingleFile()],
  cacheDir: path.join(data.cache, 'vite'),
  build: { outDir: data.dist, emptyOutDir: true, reportCompressedSize: false },
  logLevel: process.env.LOD_QUIET ? 'warn' : 'info',
})
