// 用法：npm run check
import { checkCourses } from '../lib/check.mjs'
import { requireDataDir, dataPaths } from '../lib/data-dir.mjs'

const { courses, problems } = checkCourses(dataPaths(requireDataDir()).courses)
const sections = courses.reduce((n, c) => n + c.stats.total, 0)
const written = courses.reduce((n, c) => n + c.stats.written, 0)
if (problems.length) {
  console.log(`发现 ${problems.length} 个问题：`)
  for (const p of problems) console.log('  ' + p)
  process.exit(1)
}
console.log(`通过：${courses.length} 门课程，共 ${sections} 节，已编写 ${written} 节。`)
