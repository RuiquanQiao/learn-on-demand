// 界面尺度集中管理：字号、颜色、圆角、图标尺寸只在一处定义；以及几类反复出现过的版面错误，用读源码的方式拦住。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const app = path.resolve(import.meta.dirname, '..', 'app')
const css = fs.readFileSync(path.join(app, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
const lines = css.split('\n')
/** 定义变量的 :root 块所在的行 */
const inTokens = (() => {
  const set = new Set()
  let on = false
  lines.forEach((l, i) => {
    if (/^\s*:root[^{]*\{/.test(l) && !/ \./.test(l.split('{')[0])) on = true
    if (on) set.add(i)
    if (/\}/.test(l)) on = false
  })
  return set
})()
const outside = (re) => lines.map((l, i) => [i + 1, l]).filter(([n, l]) => !inTokens.has(n - 1) && re.test(l.replace(/url\([^)]*\)/g, ''))).map(([n, l]) => `${n}: ${l.trim().slice(0, 120)}`)
const jsx = fs.readdirSync(app).filter((f) => f.endsWith('.jsx')).map((f) => [f, fs.readFileSync(path.join(app, f), 'utf8')])

test('样式：字号、颜色、圆角只在 :root 中定义，其余规则引用变量', () => {
  assert.deepEqual(outside(/font-size:\s*[\d.]+px/), [], '写死的字号')
  assert.deepEqual(outside(/#[0-9a-f]{3,8}\b(?=[^{]*[;)])|\brgba?\(/i), [], '写死的颜色')
  assert.deepEqual(outside(/border-radius:\s*[\d.]+px;/), [], '写死的圆角')
})

test('样式：引用的变量都有定义', () => {
  const defined = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]))
  for (const [, s] of jsx) for (const m of s.matchAll(/'(--[\w-]+)'/g)) defined.add(m[1])
  const missing = [...new Set([...css.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]))].filter((v) => !defined.has(v))
  assert.deepEqual(missing, [])
})

test('样式：不用省略号截断文字（原文可能含省略号，放不下时换行或渐隐），正文不用两端对齐（公式前的几个词会被拉开）', () => {
  assert.deepEqual(outside(/text-overflow:\s*ellipsis|line-clamp/), [])
  assert.deepEqual(outside(/text-align:\s*justify/), [])
})

test('组件：图标尺寸只在 icons.jsx 中定义；展开、收起、关闭、明细等用图标按钮，不用文字按钮', () => {
  for (const [f, s] of jsx) {
    if (f !== 'icons.jsx') assert.doesNotMatch(s, /<svg[^>]*\s(width|height)="\d+"/, `${f}: 写死的图标尺寸`)
    const texts = [...s.matchAll(/<button\b(?:[^>]|=>)*>([\s\S]*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim())
    for (const t of texts) assert.doesNotMatch(t, /展开|收起|关闭|明细|暂停/, `${f}: 文字按钮「${t}」`)
  }
})

test('标志：界面、网页标签图标与 docs/brand 中的源文件图形相同', () => {
  const read = (f) => fs.readFileSync(f, 'utf8')
  const paths = (s) => [...s.matchAll(/\bd=['"]([^'"]+)['"]/g)].map((m) => m[1])
  const jsx = read('app/Brand.jsx')
  for (const f of ['symbol', 'symbol-on-dark', 'symbol-one-colour']) for (const d of paths(read(`docs/brand/${f}.svg`))) assert.ok(jsx.includes(`'${d}'`), f)
  const icon = decodeURIComponent(/rel="icon" href="([^"]+)"/.exec(read('app/index.html'))[1])
  assert.deepEqual(paths(icon), paths(read('docs/brand/icon.svg')))
})
