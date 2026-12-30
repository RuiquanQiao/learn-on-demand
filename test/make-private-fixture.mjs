// 用于「私密课程」测试的示例学习数据目录：一门公开课程、一门私密课程与两个问题页。内容全部虚构。
// 私密内容的每一处都埋有标记 ZQX…（正文、标题、目录名、旧版本、附件名、附件内容、提问等），线上产物中不得出现任何 ZQX。
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import sharp from 'sharp'

/** 标记的全部写法。附件与字体在产物中是 base64，过短的写法会偶然出现，所以只查完整的标记与带连字符的目录名 */
export const markersIn = (text) => [...new Set(text.match(/ZQX[a-z]{4,}|zqx-[a-z]+/g) || [])]
export const PASSWORD = 'fictional test phrase 4271' // 仅用于测试的虚构密码
export const SHARED_Q = '虚构提问ZQXshared：示例人物的收入应当如何申报？'
export const FOLLOW_Q = '追问ZQXfollow：如果示例人物搬家了呢？'

const PUBLIC = {
  'lod.config.json': '{ "site": "https://example.github.io/learning/", "lang": "zh" }\n',
  'courses/garden/index.md': '---\ntitle: 园艺入门\ndescription: 公开的示例课程。\norder: 1\nlang: zh\ngoals:\n  - date: 2026-12-01\n    text: 学会照料阳台上的植物\n---\n',
  'courses/garden/soil/index.md': '---\ntitle: 土壤\norder: 1\n---\n',
  'courses/garden/soil/water.md': `---
title: 浇水
order: 1
status: written
questions:
  - date: 2026-12-02
    q: 多久浇一次水？
    title: 浇水的频率
    kind: question
---

## 何时浇水 {#when-to-water}

表层土壤干燥时浇水。设每日失水量为 $w = kA$，其中 $A$ 为叶面积。

![阳台上的花盆](/images/garden-pot.png "虚构示例图")
`,
  'courses/garden/soil/light.md': '---\ntitle: 光照\norder: 2\nstatus: stub\n---\n',
  'courses/public/CNAME': 'example.invalid\n',
}

// 公开课程中同时记录了私密课程里的提问，构建时须隐去
const SHARED = {
  'courses/garden/soil/light.md': `---
title: 光照
order: 2
status: written
questions:
  - date: 2026-12-03
    q: "${SHARED_Q}"
    title: 标题ZQXqtitle
    kind: question
  - date: 2026-12-04
    q: "${FOLLOW_Q}"
    title: 标题ZQXftitle
    kind: question
    follows: "${SHARED_Q}"
---

## 光照时长 {#light-hours}

多数蔬菜每天需要六小时以上的直射光。
`,
}

const SECRET = 'courses/zqx-dossier'
const PRIVATE = {
  [`${SECRET}/index.md`]: `---
title: 示例人物的档案ZQXtitle
description: 简介ZQXdescription
order: 2
private: true
formerly: [zqx-old-name]
goals:
  - date: 2026-12-03
    text: 学习目标ZQXgoal
sources:
  zqx-book:
    title: 参考教材ZQXsource
    author: 虚构作者
    edition: 第 1 版
    year: 2020
---
`,
  [`${SECRET}/zqx-tax/index.md`]: '---\ntitle: 章ZQXchapter\norder: 1\npart: 部ZQXpart\n---\n',
  [`${SECRET}/zqx-tax/zqx-return.md`]: `---
title: 节ZQXsection
order: 1
status: written
questions:
  - date: 2026-12-03
    q: "${SHARED_Q}"
    title: 标题ZQXqtitle
    kind: question
refs:
  - source: zqx-book
    loc: 第 3 章ZQXlocation
---

## 小标题ZQXheading {#zqx-kp}

正文ZQXbody，当前版本。罕用字龘只在此处出现。$\\aleph_{0} \\geq \\oint q$

小标题之间的站内链接：[下一节ZQXlink](/zqx-dossier/zqx-tax/zqx-notes#zqx-notes-kp)。

![图注ZQXcaption](/images/zqx-dossier-photo.png "出处ZQXcredit")

<Scan src="/scans/zqx-dossier-page.png" title="手稿ZQXscan" date="2026-12-03" />

<Demo src="/demos/zqx-dossier-demo.html" title="演示ZQXdemo" height="180" />

[下载文件ZQXfile](/files/zqx-dossier-form.pdf)
`,
  [`${SECRET}/zqx-tax/zqx-notes.md`]: '---\ntitle: 补充ZQXnotes\norder: 2\nstatus: written\n---\n\n## 另一知识点ZQXpoint {#zqx-notes-kp}\n\n正文ZQXother。\n',
  'questions/zqx-question.md': `---
q: "${SHARED_Q}"
date: 2026-12-03
title: 标题ZQXqtitle
---

## 结论ZQXanswer {#zqx-answer}

综合解答ZQXsummary，见[该节](/zqx-dossier/zqx-tax/zqx-return)。
`,
  'courses/public/demos/zqx-dossier-demo.html': '<!doctype html><meta charset="utf-8"><title>ZQXdemotitle</title><p id="t">演示内容ZQXdemobody</p><img src="../images/zqx-dossier-inner.png" alt="">',
  'courses/public/files/zqx-dossier-form.pdf': '%PDF-1.4\n% ZQXpdfbody\n',
  'courses/public/scans/zqx-dossier-unused.txt': '不再被引用的附件ZQXunused\n',
}

const write = (dir, files) => {
  for (const [rel, text] of Object.entries(files)) {
    const f = path.join(dir, rel)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, text)
  }
}
const image = async (dir, rel, color) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
  await sharp({ create: { width: 320, height: 200, channels: 3, background: color } }).png().toFile(path.join(dir, rel))
}

/**
 * @param {string} dir 目标目录，会先清空
 * @param {{ secret?: boolean, files?: Record<string, string> }} [opts]
 *   secret 为 false 时只有公开内容（公开课程中不含私密提问），用于与线上产物比较；files 为另外写入或替换的文件
 */
export async function makePrivateFixture(dir, { secret = true, files = {} } = {}) {
  fs.rmSync(dir, { recursive: true, force: true })
  write(dir, PUBLIC)
  await image(dir, 'courses/public/images/garden-pot.png', '#5a8f5a')
  const git = (date, ...args) =>
    execFileSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], {
      cwd: dir,
      stdio: 'ignore',
      env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
    })
  git('2026-12-01T10:00:00Z', 'init', '-q', '-b', 'main')
  if (secret) {
    write(dir, PRIVATE)
    await image(dir, 'courses/public/images/zqx-dossier-photo.png', '#8f5a5a')
    await image(dir, 'courses/public/images/zqx-dossier-inner.png', '#5a5a8f')
    await image(dir, 'courses/public/scans/zqx-dossier-page.png', '#8f8f5a')
    // 第一版：私密节与公开节各有一处旧内容，公开节的旧版本曾提到私密课程
    const f = path.join(dir, SECRET, 'zqx-tax/zqx-return.md')
    fs.writeFileSync(f, PRIVATE[`${SECRET}/zqx-tax/zqx-return.md`].replace('正文ZQXbody，当前版本。', '旧版本ZQXhistory的正文。'))
    write(dir, { 'courses/garden/soil/water.md': PUBLIC['courses/garden/soil/water.md'].replace('表层土壤干燥时浇水。', '参见示例人物的档案ZQXtitle。') })
  }
  git('2026-12-01T10:00:00Z', 'add', '-A')
  git('2026-12-01T10:00:00Z', 'commit', '-qm', 'v1')
  write(dir, { ...PUBLIC, ...(secret ? { ...PRIVATE, ...SHARED } : { 'courses/garden/soil/light.md': SHARED['courses/garden/soil/light.md'].replace(/questions:[\s\S]*?\n---/, '---') }), ...files })
  git('2026-12-05T10:00:00Z', 'add', '-A')
  git('2026-12-05T10:00:00Z', 'commit', '-qm', 'v2')
  return dir
}

/** 目录中的全部文件：[相对路径, 内容] */
export const filesIn = (dir) =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => [path.relative(dir, path.join(e.parentPath, e.name)).replace(/\\/g, '/'), fs.readFileSync(path.join(e.parentPath, e.name))])
    : []
