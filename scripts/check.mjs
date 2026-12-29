// 用法：npm run check
import { checkCourses } from '../lib/check.mjs'
import { requireDataDir, dataPaths, readDataConfig } from '../lib/data-dir.mjs'
import { skillCopyWarning } from '../lib/skill.mjs'
import { lockfileWarning } from '../lib/local-sync.mjs'
import { openCache, cacheRoot } from '../lib/cache.mjs'
import { msg } from '../lib/lang.mjs'

const dir = requireDataDir()
const cache = process.env.LOD_NO_CACHE ? null : openCache(cacheRoot(dir))
const { courses, problems } = checkCourses(dataPaths(dir).courses, { cache, lang: readDataConfig(dir).lang || undefined })
// skill 副本过期只提醒，不算检查失败：课程内容本身没有问题
const warning = [skillCopyWarning(dir), lockfileWarning(dir)].filter(Boolean).join('\n')
const sections = courses.reduce((n, c) => n + c.stats.total, 0)
const written = courses.reduce((n, c) => n + c.stats.written, 0)
if (problems.length) {
  if (warning) console.log(warning)
  console.log(msg(`发现 ${problems.length} 个问题：`, `${problems.length} problem(s) found:`))
  for (const p of problems) console.log('  ' + p)
  process.exit(1)
}
if (warning) console.log(warning)
console.log(msg(`通过：${courses.length} 门课程，共 ${sections} 节，已编写 ${written} 节。`, `Passed: ${courses.length} course(s), ${sections} section(s), ${written} written.`))
