// 用法：lod find <名称> [<另一个名称> ...] [--all]
// 在全书（各课程的节与问题页）中查找一个概念讲在哪里；同一概念的中文名、英文名、缩写一起写，结果合并。
// 写任何新知识点之前先查：已经讲解过的只链接过去，不在另一处再讲一遍。
import { findConcept, formatFind } from '../lib/find.mjs'
import { requireDataDir, dataPaths } from '../lib/data-dir.mjs'
import { msg } from '../lib/lang.mjs'

const args = process.argv.slice(2)
const all = args.includes('--all')
const terms = args.filter((a) => a !== '--all' && a.trim())
if (!terms.length) {
  console.error(msg('用法：lod find <名称> [<另一个名称> ...] [--all]，例如 lod find 上下文窗口 "context window"', 'Usage: lod find <name> [<another name> ...] [--all], for example lod find "context window" 上下文窗口'))
  process.exit(2)
}
const results = findConcept(dataPaths(requireDataDir()).courses, terms)
console.log(formatFind(results, terms, { limit: all ? Infinity : 20 }))
