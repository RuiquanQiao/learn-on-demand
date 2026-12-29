// lod find：在全书中查找一个概念讲在哪里（写新知识点之前查，避免跨课程重复讲解）
import './zh.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { findConcept, formatFind, termPattern } from '../lib/find.mjs'

function data() {
  const base = path.resolve('.cache', 'test-tmp')
  fs.mkdirSync(base, { recursive: true })
  const root = fs.mkdtempSync(path.join(base, 'find-'))
  const w = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  const sec = (title, body, status = 'written') => `---\ntitle: "${title}"\norder: 10\nstatus: ${status}\n---\n\n${body}`
  w('courses/pl/index.md', '---\ntitle: PL\n---\n')
  // 专门讲解：小标题含名称（知识点 ID 取自小标题）
  w('courses/pl/mem/gc.md', sec('Tracing collectors', '## What garbage collection does {#gc-basics}\n\nIt frees memory.\n\n### Generational GC\n\nMore.\n'))
  // 加粗定义（另一门课程，中文名）
  w('courses/os/index.md', '---\ntitle: OS\n---\n')
  w('courses/os/ssd/ftl.md', sec('Flash', '## FTL {#ftl}\n\n- **垃圾回收**：整理无效页。\n'))
  // 只是提到；代码块中的 GC 不算加粗；GCC 不算 GC
  w('courses/pl/mem/other.md', sec('Other', '## Notes {#notes}\n\nJava uses GCs here. Compile with GCC.\n\n```\n**GC** in code\n```\n'))
  w('courses/pl/mem/gcc.md', sec('Compilers', '## GCC flags {#gcc}\n\nUse GCC.\n'))
  // 未编写的节：节标题含名称
  w('courses/pl/mem/planned.md', sec('Garbage collection tuning', '', 'planned'))
  // 问题页也查
  w('questions/why-gc.md', '---\nq: "x"\ndate: 2026-12-16\ntitle: 页\n---\n\n## 结论 {#why-gc}\n\n讲到垃圾回收。\n')
  return path.join(root, 'courses')
}

test('termPattern：英文名称按整词、不分大小写，可带复数；中文按子串', () => {
  const p = termPattern('context window')
  assert.ok(p.test('The Context Window is small'))
  assert.ok(p.test('two context windows'))
  assert.ok(!p.test('contextwindow'))
  assert.ok(!termPattern('GC').test('GCC'))
  assert.ok(termPattern('GC').test('a GC pause'))
  assert.ok(termPattern('垃圾回收').test('分代垃圾回收器'))
})

test('findConcept：同一概念的几个名称合并查找，按专门讲解、加粗定义、只是提到排序，跨课程与问题页都查', () => {
  const r = findConcept(data(), ['GC', 'garbage collection', '垃圾回收'])
  const by = Object.fromEntries(r.map((x) => [x.route, x]))
  assert.deepEqual(Object.keys(by).sort(), ['os/ssd/ftl', 'pl/mem/gc', 'pl/mem/other', 'pl/mem/planned', 'questions/why-gc'])
  assert.equal(by['pl/mem/gc'].level, 'heading')
  assert.equal(by['pl/mem/gc'].hits[0].id, 'gc-basics')
  assert.equal(by['pl/mem/gc'].hits[1].id, 'gc-basics', '三级小标题归到所属的知识点')
  assert.equal(by['pl/mem/planned'].level, 'heading')
  assert.equal(by['pl/mem/planned'].status, 'planned')
  assert.equal(by['os/ssd/ftl'].level, 'defined')
  assert.equal(by['pl/mem/other'].level, 'mentioned', '代码块中的粗体不算定义')
  assert.equal(by['questions/why-gc'].level, 'mentioned')
  assert.deepEqual(
    r.map((x) => x.level),
    ['heading', 'heading', 'defined', 'mentioned', 'mentioned'],
  )
  const text = formatFind(r, ['GC', '垃圾回收'])
  assert.match(text, /出现在 5 节中/)
  assert.match(text, /\/pl\/mem\/gc#gc-basics/)
  assert.match(text, /\/pl\/mem\/planned（未编写）/)
})

test('findConcept：没有出现时给出明确结论；只是提到的节超过上限时折叠', () => {
  const dir = data()
  assert.deepEqual(findConcept(dir, ['quantum']), [])
  assert.match(formatFind([], ['quantum']), /全书中没有出现「quantum」/)
  const many = Array.from({ length: 25 }, (_, i) => ({ route: `c/x/s${i}`, title: '', status: 'written', level: 'mentioned', hits: [{ line: 5, text: 'GC', level: 'mentioned' }] }))
  const text = formatFind(many, ['GC'])
  assert.match(text, /另有 5 节只是提到，加 --all 全部列出/)
  assert.doesNotMatch(formatFind(many, ['GC'], { limit: Infinity }), /另有/)
})
