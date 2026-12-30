// 用法：
//   npm run outline              列出全部课程
//   npm run outline -- <课程>    打印该课程的完整目录（编号、文件路径、状态、order）
// 供 agent 定位知识点时使用，比逐个读文件省事。
import { loadCourses, loadCourse } from '../lib/courses.mjs'
import { privateNote } from '../lib/private.mjs'
import { requireDataDir, dataPaths } from '../lib/data-dir.mjs'
import { msg } from '../lib/lang.mjs'

const coursesDir = dataPaths(requireDataDir()).courses
const slug = process.argv[2]

if (!slug) {
  const courses = loadCourses(coursesDir)
  if (!courses.length) console.log(msg('暂无课程。', 'No courses yet.'))
  for (const c of courses) {
    const tag = c.private ? msg('（私密）', ' (private)') : ''
    console.log(msg(`${c.slug}\t${c.title}${tag}\t已编写 ${c.stats.written}/${c.stats.total} 节\t${c.description}`, `${c.slug}\t${c.title}${tag}\t${c.stats.written}/${c.stats.total} sections written\t${c.description}`))
  }
} else {
  const c = loadCourse(coursesDir, slug)
  if (!c) {
    console.error(msg(`未找到课程：${slug}`, `Course not found: ${slug}`))
    process.exit(1)
  }
  console.log(msg(`${c.title}（${c.slug}）　大纲依据：${c.basis || '无'}`, `${c.title} (${c.slug}), outline based on: ${c.basis || 'none'}`))
  if (c.private) console.log(privateNote())
  for (const ch of c.chapters) {
    console.log(msg(`第 ${ch.number} 章 ${ch.title}　[${ch.slug}/, order ${ch.order}]`, `Chapter ${ch.number}: ${ch.title}  [${ch.slug}/, order ${ch.order}]`))
    for (const s of ch.sections) {
      const mark = s.status === 'written' ? msg('已编写', 'written') : msg('未编写', 'not written')
      const refs = s.refs.map((r) => r.loc).filter(Boolean).join('；')
      console.log(msg(`  ${s.number} ${s.title}　[${ch.slug}/${s.slug}.md, order ${s.order}, ${mark}${refs ? '，' + refs : ''}]`, `  ${s.number} ${s.title}  [${ch.slug}/${s.slug}.md, order ${s.order}, ${mark}${refs ? ', ' + refs : ''}]`))
    }
  }
}
