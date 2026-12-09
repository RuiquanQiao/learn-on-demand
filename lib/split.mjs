// 网页内容按需加载：index.html 只内联课程结构（目录、学习记录与学习足迹所需），
// 每门课程各节的正文、本节目录、导出用的 Markdown、修订记录写成 content/course-<课程>-<摘要>.js（键为 course:<课程>），搜索索引写成 content/search-<摘要>.js（键为 search）。
// 这些文件是普通脚本（调用 window.__lodData），双击打开的本地网页同样能加载；文件名含内容摘要，线上网页更新后浏览器不会用到缓存的旧文件。
import { createHash } from 'node:crypto'

const digest = (s) => createHash('sha1').update(s).digest('hex').slice(0, 10)

/** 按需加载文件的内容：调用 window.__lodData(键, 数据) */
const script = (key, data) => `window.__lodData(${JSON.stringify(key)},${JSON.stringify(data)});\n`

/**
 * @param {{ courses: object[], pages: Record<string, object>, search: object[], glyphs: object, site?: string }} content buildContent 的结果
 * @returns {{ main: object, files: { name: string, source: string }[] }}
 *   main 内联进 index.html；main.files 为 { courses: { slug: 路径 }, search: 路径 }；files 为要写出的文件
 */
export function splitContent({ courses, pages, search, glyphs, site }) {
  const files = []
  const add = (key, base, data) => {
    const source = script(key, data)
    const name = `content/${base}-${digest(source)}.js`
    files.push({ name, source })
    return name
  }
  const names = { courses: {}, search: null }
  for (const c of courses) {
    const own = {}
    for (const r of Object.keys(pages)) if (r.startsWith(c.slug + '/')) own[r] = pages[r]
    names.courses[c.slug] = add(`course:${c.slug}`, `course-${c.slug}`, own)
  }
  names.search = add('search', 'search', search)
  return { main: { courses, glyphs, site, files: names }, files }
}
