// 用法：lod links <课程/章/节>[#知识点ID]
// 列出链接到这一节（或其中某个小标题）的各处：所在的节、行号与那一行。修订一节之前先看，改完检查那几处的说法是否仍然成立。
import { linksTo } from '../lib/links.mjs'
import { privateRoutes, privateNote } from '../lib/private.mjs'
import { requireDataDir, dataPaths } from '../lib/data-dir.mjs'
import { msg } from '../lib/lang.mjs'

const target = process.argv[2]
if (!target) {
  console.error(msg('用法：lod links <课程/章/节>[#知识点ID]', 'Usage: lod links <course/chapter/section>[#knowledge-point-ID]'))
  process.exit(2)
}
const { courses } = dataPaths(requireDataDir())
const links = linksTo(courses, target)
if (privateRoutes(courses)(target.replace(/^\//, ''))) console.log(privateNote())
if (!links.length) console.log(msg(`暂无其他节链接到 ${target}。`, `No other section links to ${target}.`))
for (const l of links) console.log(`${l.from}.md:${l.line}\t→ ${l.target}${l.anchor ? '#' + l.anchor : ''}\t${l.text}`)
