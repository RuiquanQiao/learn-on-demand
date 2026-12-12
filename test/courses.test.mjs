import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { scaffold, validateOutline } from '../lib/scaffold.mjs'
import { loadCourses, loadCourse, sectionStatus } from '../lib/courses.mjs'
import { checkCourses } from '../lib/check.mjs'
import { formatRef, formatDate, contrast, fallbackColor, PALETTE } from '../lib/format.mjs'
import { buildContent } from '../lib/content.mjs'

function tmpDir() {
  // 测试临时目录放在项目 .cache 内，不写系统盘根目录
  const base = path.resolve('.cache', 'test-tmp')
  fs.mkdirSync(base, { recursive: true })
  return fs.mkdtempSync(path.join(base, 'c-'))
}

const outline = {
  slug: 'networks',
  title: '计算机网络',
  description: '测试课程',
  basis: 'kr',
  sources: { kr: { title: 'Computer Networking', authors: 'Kurose, Ross', edition: '第 8 版' } },
  chapters: [
    {
      slug: 'intro',
      title: '概述',
      sections: [
        { slug: 'what', title: '什么是因特网', ref: '第 1.1 节' },
        { slug: 'edge', title: '网络边缘', ref: '第 1.2 节' },
      ],
    },
    { slug: 'security', title: '网络安全', sections: [{ slug: 'vpn', title: 'IPsec 与 VPN', ref: '第 8.7 节' }] },
  ],
}

test('scaffold 生成完整骨架，节默认未编写并带引用', () => {
  const dir = tmpDir()
  const { created } = scaffold(outline, dir, '2026-12-06')
  assert.equal(created.length, 1 + 2 + 3)
  const c = loadCourse(dir, 'networks')
  assert.equal(c.stats.total, 3)
  assert.equal(c.stats.written, 0)
  assert.deepEqual(c.chapters.map((ch) => ch.number), ['1', '2'])
  assert.equal(c.chapters[1].sections[0].number, '2.1')
  assert.deepEqual(c.chapters[0].sections[0].refs, [{ source: 'kr', loc: '第 1.1 节' }])
  assert.equal(checkCourses(dir).problems.length, 0)
})

test('scaffold 重复运行不覆盖已编写的内容，只补缺失的节', () => {
  const dir = tmpDir()
  scaffold(outline, dir)
  const f = path.join(dir, 'networks', 'security', 'vpn.md')
  fs.writeFileSync(f, '---\ntitle: IPsec 与 VPN\norder: 10\nstatus: written\n---\n\n正文\n')
  const bigger = structuredClone(outline)
  bigger.chapters[1].sections.push({ slug: 'firewall', title: '防火墙' })
  const { created, skipped } = scaffold(bigger, dir)
  assert.deepEqual(created, [path.join('networks', 'security', 'firewall.md')])
  assert.equal(skipped.length, 6)
  assert.match(fs.readFileSync(f, 'utf8'), /正文/)
})

test('validateOutline 拒绝无效 slug、重复 slug 和未定义的 basis', () => {
  assert.ok(validateOutline({ ...outline, slug: 'Bad Slug' }).length > 0)
  assert.ok(validateOutline({ ...outline, basis: 'nope' }).length > 0)
  const dup = structuredClone(outline)
  dup.chapters[0].sections.push({ slug: 'what', title: '重复' })
  assert.ok(validateOutline(dup).some((e) => e.includes('重复')))
  const idx = structuredClone(outline)
  idx.chapters[0].sections.push({ slug: 'index', title: '与章首页冲突' })
  assert.ok(validateOutline(idx).length > 0)
  assert.throws(() => scaffold({ ...outline, slug: '' }, tmpDir()))
})

test('新增节按 order 插入到相邻两节之间，编号随之顺延', () => {
  const dir = tmpDir()
  scaffold(outline, dir)
  fs.writeFileSync(
    path.join(dir, 'networks', 'intro', 'between.md'),
    '---\ntitle: 插入的一节\norder: 15\nstatus: stub\n---\n',
  )
  const secs = loadCourse(dir, 'networks').chapters[0].sections
  assert.deepEqual(secs.map((s) => s.slug), ['what', 'between', 'edge'])
  assert.deepEqual(secs.map((s) => s.number), ['1.1', '1.2', '1.3'])
})

test('sectionStatus：显式状态优先，否则按正文是否为空判断', () => {
  assert.equal(sectionStatus({ status: 'stub' }, ''), 'stub')
  assert.equal(sectionStatus({}, '  \n'), 'stub')
  assert.equal(sectionStatus({}, '内容'), 'written')
})

test('check 能发现状态与正文不符、未定义的引用来源和重复 order', () => {
  const dir = tmpDir()
  scaffold(outline, dir)
  fs.writeFileSync(
    path.join(dir, 'networks', 'intro', 'what.md'),
    '---\ntitle: 什么是因特网\norder: 10\nstatus: stub\nrefs:\n  - source: missing\n---\n\n已有正文\n',
  )
  fs.writeFileSync(path.join(dir, 'networks', 'intro', 'edge.md'), '---\ntitle: 网络边缘\norder: 10\nstatus: written\n---\n')
  const { problems } = checkCourses(dir)
  assert.ok(problems.some((p) => p.includes('应改为 written')))
  assert.ok(problems.some((p) => p.includes('missing')))
  assert.ok(problems.some((p) => p.includes('重复')))
  assert.ok(problems.some((p) => p.includes('没有正文')))
})

test('某节 frontmatter 写错时不影响其余课程读取，check 指出具体文件', () => {
  const dir = tmpDir()
  scaffold(outline, dir)
  // 值里含英文冒号加空格且未加引号：真实发生过的错误
  fs.writeFileSync(
    path.join(dir, 'networks', 'security', 'vpn.md'),
    '---\ntitle: VPN\norder: 10\nrefs:\n  - source: kr\n    loc: 第 8.7 节 Network-Layer Security: IPsec\n---\n\n正文\n',
  )
  const c = loadCourse(dir, 'networks')
  assert.equal(c.stats.total, 3)
  const { problems } = checkCourses(dir)
  assert.ok(problems.some((p) => p.includes('security/vpn.md') && p.includes('解析失败')))
})

test('空目录与不存在的目录都返回空课程列表', () => {
  assert.deepEqual(loadCourses(tmpDir()), [])
  assert.deepEqual(loadCourses(path.join(tmpDir(), 'none')), [])
})

test('formatRef 生成引用文字，formatDate 生成中文日期', () => {
  const dir = tmpDir()
  scaffold(outline, dir)
  const [course] = loadCourses(dir)
  const section = course.chapters.find((c) => c.slug === 'security').sections[0]
  assert.equal(formatRef(course, section.refs[0]), 'Kurose, Ross，《Computer Networking》，第 8 版，第 8.7 节')
  assert.equal(formatRef(course, { source: 'x', loc: '1.1' }), 'x，1.1')
  assert.equal(formatDate('2026-12-06'), '2026 年 12 月 6 日')
  assert.equal(formatDate(''), '')
})

test('脚手架生成的课程首页与章首页只有 frontmatter，不含网页组件标签', () => {
  const dir = tmpDir()
  scaffold(outline, dir)
  const text = fs.readFileSync(path.join(dir, 'networks', 'index.md'), 'utf8')
  assert.match(text, /^---\n[\s\S]*\n---\n$/)
  assert.doesNotMatch(text, /<CourseHome|<ChapterHome/)
})

test('课程主题：scaffold 写入 color 与 font，check 拒绝格式错误、对比度不足和未知字体', () => {
  const dir = tmpDir()
  scaffold({ ...outline, color: '#2f6b55', font: 'song' }, dir)
  const c = loadCourse(dir, 'networks')
  assert.equal(c.color, '#2f6b55')
  assert.equal(c.font, 'song')
  assert.deepEqual(checkCourses(dir).problems.filter((p) => /color|font/.test(p)), [])

  const index = path.join(dir, 'networks', 'index.md')
  const set = (color, font) => fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace(/^color: .*$/m, `color: ${color}`).replace(/^font: .*$/m, `font: ${font}`))
  set("'green'", 'song')
  assert.ok(checkCourses(dir).problems.some((p) => p.includes('#rrggbb')))
  set("'#f5d76e'", 'song') // 浅黄色，白字看不清
  assert.ok(checkCourses(dir).problems.some((p) => p.includes('对比度')))
  set("'#2f6b55'", 'comic')
  assert.ok(checkCourses(dir).problems.some((p) => p.includes('font 只能是')))
})

test('contrast 按 WCAG 计算；后备配色都能承载白字且同一课程结果固定', () => {
  assert.equal(Math.round(contrast('#000000')), 21)
  assert.equal(contrast('#ffffff'), 1)
  for (const c of PALETTE) assert.ok(contrast(c) >= 4.5, c)
  assert.equal(fallbackColor('networks'), fallbackColor('networks'))
  assert.ok(PALETTE.includes(fallbackColor('任意课程')))
})

test('课程未指定主题时：公式多用宋体，公式少用黑体，颜色取后备配色', () => {
  const dir = tmpDir()
  scaffold(outline, dir)
  // 大纲未给 color 与 font，课程首页中也就没有这两项
  const vpn = path.join(dir, 'networks', 'security', 'vpn.md')
  const head = fs.readFileSync(vpn, 'utf8').replace('status: stub', 'status: written')
  fs.writeFileSync(vpn, head + '\n正文没有公式。\n')
  let c = buildContent(dir).courses[0]
  assert.equal(c.font, 'hei')
  assert.ok(PALETTE.includes(c.color))
  fs.writeFileSync(vpn, head + '\n' + Array.from({ length: 6 }, (_, i) => `公式 $x_${i}$。`).join('\n') + '\n')
  c = buildContent(dir).courses[0]
  assert.equal(c.font, 'song')
})

test('check：已编写的节中，每个二级小标题须有知识点 ID，格式正确且同一课程内不重复', () => {
  const dir = tmpDir()
  scaffold(outline, dir)
  const write = (rel, body) => {
    const f = path.join(dir, 'networks', ...rel.split('/'))
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('status: stub', 'status: written') + body)
  }
  write('intro/what.md', '\n## 有 ID {#same}\n\n正文\n\n## 没有 ID\n\n正文\n\n## 大写 {#Bad_ID}\n\n正文\n')
  write('intro/edge.md', '\n## 跨节重复 {#same}\n\n正文\n')
  write('security/vpn.md', '\n## 甲 {#dup}\n\n## 乙 {#dup}\n')
  const { problems } = checkCourses(dir)
  assert.ok(problems.some((p) => p.includes('「没有 ID」缺少知识点 ID')))
  assert.ok(problems.some((p) => p.includes('「Bad_ID」只能由小写英文字母')))
  assert.ok(problems.some((p) => p.includes('intro/edge.md') && p.includes('「same」与')))
  assert.ok(problems.some((p) => p.includes('security/vpn.md') && p.includes('「dup」在本节内重复')))
  assert.ok(!problems.some((p) => p.includes('「有 ID」')))
})

test('课程语言：scaffold 写入 lang，构建默认 zh，check 拒绝未知语言', () => {
  const dir = tmpDir()
  scaffold(outline, dir)
  assert.equal(buildContent(dir).courses[0].lang, 'zh')

  const en = tmpDir()
  scaffold({ ...outline, lang: 'en' }, en)
  assert.equal(loadCourse(en, 'networks').lang, 'en')
  assert.equal(buildContent(en).courses[0].lang, 'en')
  assert.deepEqual(checkCourses(en).problems.filter((p) => p.includes('lang')), [])

  const index = path.join(en, 'networks', 'index.md')
  fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace(/^lang: .*$/m, 'lang: english'))
  assert.ok(checkCourses(en).problems.some((p) => p.includes('lang 只能是')))
})

test('formatRef：英文课程用英文标点，书名加直引号', () => {
  const course = { lang: 'en', sources: { doc: { title: 'Claude Code documentation', authors: 'Anthropic', edition: 'accessed December 2026' } } }
  assert.equal(formatRef(course, { source: 'doc', loc: 'Docs: Hooks', note: 'not verified' }), 'Anthropic, "Claude Code documentation", accessed December 2026, Docs: Hooks (not verified)')
})

test('课程排序与系统语言无关：最后更新日期相同时按中文排序规则比较标题（本地与 CI 的网页一致）', () => {
  const dir = tmpDir()
  for (const [slug, title] of [
    ['analog', 'Analog Electronics'],
    ['history', '中国历史'],
    ['zebra', 'Zebra'],
  ]) {
    fs.mkdirSync(path.join(dir, slug))
    fs.writeFileSync(path.join(dir, slug, 'index.md'), `---\ntitle: ${title}\ncreated: 2026-12-01\n---\n`)
  }
  // 系统语言为英文时（CI）旧代码排成 Analog、Zebra、中国历史；中文规则下汉字在前
  assert.deepEqual(
    loadCourses(dir).map((c) => c.slug),
    ['history', 'analog', 'zebra'],
  )
})
