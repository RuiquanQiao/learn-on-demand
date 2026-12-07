// 用法：
//   npm run outline              列出全部课程
//   npm run outline -- <课程>    打印该课程的完整目录（编号、文件路径、状态、order）
// 供 agent 定位知识点时使用，比逐个读文件省事。
import { loadCourses, loadCourse } from '../lib/courses.mjs'
import { requireDataDir, dataPaths } from '../lib/data-dir.mjs'

const coursesDir = dataPaths(requireDataDir()).courses
const slug = process.argv[2]

if (!slug) {
  const courses = loadCourses(coursesDir)
  if (!courses.length) console.log('暂无课程。')
  for (const c of courses) {
    console.log(`${c.slug}\t${c.title}\t已编写 ${c.stats.written}/${c.stats.total} 节\t${c.description}`)
  }
} else {
  const c = loadCourse(coursesDir, slug)
  if (!c) {
    console.error(`未找到课程：${slug}`)
    process.exit(1)
  }
  console.log(`${c.title}（${c.slug}）　大纲依据：${c.basis || '无'}`)
  for (const ch of c.chapters) {
    console.log(`第 ${ch.number} 章 ${ch.title}　[${ch.slug}/, order ${ch.order}]`)
    for (const s of ch.sections) {
      const mark = s.status === 'written' ? '已编写' : '未编写'
      const refs = s.refs.map((r) => r.loc).filter(Boolean).join('；')
      console.log(`  ${s.number} ${s.title}　[${ch.slug}/${s.slug}.md, order ${s.order}, ${mark}${refs ? '，' + refs : ''}]`)
    }
  }
}
