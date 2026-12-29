// 界面与书中固定文字的多语言：两份文案逐项对应，界面代码中没有写死的文字，导出与渲染随课程语言
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import zh from '../app/locales/zh.js'
import en from '../app/locales/en.js'
import { BRAND } from '../app/brand.js'
import { bookText, htmlLang, isLangTag } from '../lib/lang.mjs'
import { renderSection } from '../lib/render.mjs'
import { sectionMarkdown } from '../lib/export.mjs'

const HAN = /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/
const app = path.resolve(import.meta.dirname, '..', 'app')

/** 展开为「路径 → 值」 */
function flat(o, at = '', out = {}) {
  for (const [k, v] of Object.entries(o)) {
    const p = at ? `${at}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, p, out)
    else out[p] = v
  }
  return out
}

test('界面文案：中英文逐项对应，类型与参数个数相同，没有空缺', () => {
  const a = flat(zh)
  const b = flat(en)
  assert.deepEqual(Object.keys(b).sort(), Object.keys(a).sort())
  for (const k of Object.keys(a)) {
    assert.equal(typeof b[k], typeof a[k], k)
    if (typeof a[k] === 'function') assert.equal(b[k].length, a[k].length, `${k} 的参数个数`)
    else for (const v of [a[k], b[k]]) assert.ok(v !== '' && v != null, `${k} 为空`)
  }
  assert.deepEqual(Object.keys(BRAND).sort(), ['en', 'zh'])
})

test('英文文案：没有中文与全角标点；不用弯引号与省略号字符（思源黑体中为全角宽度）', () => {
  const src = fs.readFileSync(path.join(app, 'locales', 'en.js'), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$|\s\/\/ .*$/gm, '')
  src.split('\n').forEach((l, i) => {
    assert.doesNotMatch(l, HAN, `en.js:${i + 1}`)
    assert.doesNotMatch(l, /[‘’“”…]/, `en.js:${i + 1}`)
  })
})

test('界面代码：文字一律取自 app/locales，不写死在组件中', () => {
  for (const f of fs.readdirSync(app).filter((f) => /\.jsx?$/.test(f) && f !== 'brand.js')) {
    const src = fs.readFileSync(path.join(app, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|\s)\/\/ .*$/gm, '')
    src.split('\n').forEach((l, i) => assert.doesNotMatch(l, HAN, `${f}:${i + 1}`))
  }
})

test('书中固定文字：随课程语言，没有译文的语言用英文；操作按钮的名称留给网页按界面语言填写', () => {
  const src = '::: tip\n正文\n:::\n\n<Demo src="/demos/x.html" />\n'
  const html = (lang) => renderSection(src, { route: 'a/b/c', number: '1.1', lang }).html
  assert.match(html('zh'), /提示/)
  assert.match(html('en'), /Tip/)
  assert.match(html('ja'), /Tip/)
  for (const l of ['zh', 'en']) assert.match(html(l), /aria-label="lod-ui:openTab"/)
  const md = (lang) => sectionMarkdown('正文\n', { route: 'a/b/c', number: '1.1', title: 'T', courseTitle: 'C', chapterNumber: 1, chapterTitle: 'H', refs: ['R'], lang })
  assert.match(md('zh'), /《C》第 1 章　H。在线阅读：/)
  assert.match(md('en'), /C, Chapter 1: H\. Read online: /)
  assert.match(md('en'), /## References/)
  assert.equal(bookText('fr'), bookText('en'))
})

test('语言标签', () => {
  for (const ok of ['zh', 'en', 'ja', 'pt-BR', 'zh-Hant']) assert.ok(isLangTag(ok), ok)
  for (const bad of ['english', '中文', '', null, 'EN_us']) assert.ok(!isLangTag(bad), String(bad))
  assert.equal(htmlLang('zh'), 'zh-CN')
  assert.equal(htmlLang('en'), 'en')
})

test('英文示例数据目录：检查全部通过，构建出的课程、引用与提问为英文', async () => {
  const { makeFixtureEn } = await import('./make-fixture-en.mjs')
  const { checkCourses } = await import('../lib/check.mjs')
  const { loadCourses } = await import('../lib/courses.mjs')
  const dir = makeFixtureEn(path.resolve('.cache', 'test-tmp', `en-${process.pid}`))
  const courses = path.join(dir, 'courses')
  const { problems } = checkCourses(courses)
  assert.deepEqual(problems, [])
  assert.doesNotMatch(JSON.stringify(loadCourses(courses)), HAN)
  fs.rmSync(dir, { recursive: true, force: true })
})
