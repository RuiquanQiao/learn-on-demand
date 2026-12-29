// 按大纲生成课程骨架：课程首页、每章 index.md、每节的占位文件。
// 已存在的文件一律不覆盖，因此对已有课程重复运行只会补上缺的节。
import fs from 'node:fs'
import path from 'node:path'
import * as yaml from 'js-yaml'
import { msg } from './lang.mjs'

const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/

function front(obj) {
  return `---\n${yaml.dump(obj, { lineWidth: -1 }).trimEnd()}\n---\n`
}

export function validateOutline(o) {
  const errors = []
  if (!o || typeof o !== 'object') return [msg('大纲不是对象', 'The outline is not an object')]
  if (!SLUG_RE.test(o.slug || '')) errors.push(msg(`课程 slug 无效：${o.slug}`, `Invalid course slug: ${o.slug}`))
  if (!o.title) errors.push(msg('缺少课程 title', 'The course title is missing'))
  if (o.basis && !(o.sources && o.sources[o.basis])) errors.push(msg(`basis「${o.basis}」未在 sources 中定义`, `basis "${o.basis}" is not defined in sources`))
  if (!Array.isArray(o.chapters) || o.chapters.length === 0) errors.push(msg('缺少 chapters', 'chapters is missing'))
  const chSeen = new Set()
  for (const ch of o.chapters || []) {
    if (!SLUG_RE.test(ch.slug || '')) errors.push(msg(`章 slug 无效：${ch.slug}`, `Invalid chapter slug: ${ch.slug}`))
    if (chSeen.has(ch.slug)) errors.push(msg(`章 slug 重复：${ch.slug}`, `Duplicate chapter slug: ${ch.slug}`))
    chSeen.add(ch.slug)
    if (!ch.title) errors.push(msg(`章 ${ch.slug} 缺少 title`, `Chapter ${ch.slug} has no title`))
    const secSeen = new Set()
    for (const s of ch.sections || []) {
      if (!SLUG_RE.test(s.slug || '') || s.slug === 'index') errors.push(msg(`节 slug 无效：${ch.slug}/${s.slug}`, `Invalid section slug: ${ch.slug}/${s.slug}`))
      if (secSeen.has(s.slug)) errors.push(msg(`节 slug 重复：${ch.slug}/${s.slug}`, `Duplicate section slug: ${ch.slug}/${s.slug}`))
      secSeen.add(s.slug)
      if (!s.title) errors.push(msg(`节 ${ch.slug}/${s.slug} 缺少 title`, `Section ${ch.slug}/${s.slug} has no title`))
    }
  }
  return errors
}

/**
 * @returns {{created: string[], skipped: string[]}} 相对 coursesDir 的路径
 */
export function scaffold(outline, coursesDir, today = new Date().toISOString().slice(0, 10)) {
  const errors = validateOutline(outline)
  if (errors.length) throw new Error(msg('大纲有误：\n', 'Invalid outline:\n') + errors.join('\n'))

  const created = []
  const skipped = []
  const write = (rel, text) => {
    const abs = path.join(coursesDir, rel)
    if (fs.existsSync(abs)) {
      skipped.push(rel)
      return
    }
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, text, 'utf8')
    created.push(rel)
  }

  const c = outline
  const courseFront = { title: c.title, description: c.description || '', created: today }
  if (c.color) courseFront.color = c.color
  if (c.font) courseFront.font = c.font
  if (c.lang) courseFront.lang = c.lang
  if (c.basis) courseFront.basis = c.basis
  if (c.sources) courseFront.sources = c.sources
  write(path.join(c.slug, 'index.md'), front(courseFront))

  c.chapters.forEach((ch, i) => {
    const chFront = { title: ch.title, order: (i + 1) * 10 }
    write(path.join(c.slug, ch.slug, 'index.md'), front(chFront))
    ;(ch.sections || []).forEach((s, j) => {
      const secFront = { title: s.title, order: (j + 1) * 10, status: 'stub' }
      if (s.ref && c.basis) secFront.refs = [{ source: c.basis, loc: s.ref }]
      write(path.join(c.slug, ch.slug, `${s.slug}.md`), front(secFront))
    })
  })

  return { created, skipped }
}
