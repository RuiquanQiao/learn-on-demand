// 用法：npm run scaffold -- <大纲.yaml>
import fs from 'node:fs'
import * as yaml from 'js-yaml'
import { scaffold } from '../lib/scaffold.mjs'
import { requireDataDir, dataPaths } from '../lib/data-dir.mjs'
import { msg } from '../lib/lang.mjs'

const file = process.argv[2]
if (!file) {
  console.error(msg('用法：npm run scaffold -- <大纲.yaml>', 'Usage: lod scaffold <outline.yaml>'))
  process.exit(2)
}
const outline = yaml.load(fs.readFileSync(file, 'utf8'))
try {
  const { created, skipped } = scaffold(outline, dataPaths(requireDataDir()).courses)
  console.log(msg(`已创建 ${created.length} 个文件，跳过已存在的 ${skipped.length} 个。`, `Created ${created.length} file(s), skipped ${skipped.length} that already exist.`))
} catch (e) {
  console.error(e.message)
  process.exit(1)
}
