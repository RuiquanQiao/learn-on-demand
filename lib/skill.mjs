// 数据目录中的 skill 副本：云端会话（如手机上的 Claude Code）只有仓库里的文件，
// 没有本机全局安装的 skill，所以 skill 要随数据仓库提交一份。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { msg } from './lang.mjs'

const SOURCE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'learn-on-demand', 'SKILL.md')

export const skillCopyPath = (dir) => path.join(dir, '.claude', 'skills', 'learn-on-demand', 'SKILL.md')

/** 副本状态：'current'（与已安装的工具一致）、'stale'（内容不同）、'missing'（没有副本） */
export function skillCopyState(dir, source = SOURCE) {
  const dest = skillCopyPath(dir)
  if (!fs.existsSync(dest)) return 'missing'
  return fs.readFileSync(dest, 'utf8') === fs.readFileSync(source, 'utf8') ? 'current' : 'stale'
}

/** 把已安装工具中的 skill 复制进数据目录；内容已相同时不写，返回是否写入 */
export function syncSkill(dir, source = SOURCE) {
  if (skillCopyState(dir, source) === 'current') return false
  const dest = skillCopyPath(dir)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, fs.readFileSync(source, 'utf8'), 'utf8')
  return true
}

/** lod check 中的提醒文字；副本为最新时返回 null */
export function skillCopyWarning(dir, source = SOURCE) {
  const state = skillCopyState(dir, source)
  if (state === 'current') return null
  // 没有 package.json 的目录（如手工建的目录、产品自带的示例数据）不由 npm 安装本工具，副本缺失不提醒
  if (state === 'missing' && !fs.existsSync(path.join(dir, 'package.json'))) return null
  const what = state === 'missing' ? msg('数据目录中没有 skill 副本', 'the data directory has no copy of the skill') : msg('数据目录中的 skill 副本与已安装的 learn-on-demand 不一致', 'the copy of the skill in the data directory differs from the installed learn-on-demand')
  return msg(`提醒：${what}，云端会话（如手机上的 Claude Code）将${state === 'missing' ? '无法使用此 skill' : '按旧版规则编写'}。请运行 npx lod skill 更新，并把 .claude/skills 一并提交。`, `Note: ${what}, so cloud sessions (such as Claude Code on a phone) ${state === 'missing' ? 'cannot use the skill' : 'will follow outdated rules'}. Run npx lod skill and commit .claude/skills.`)
}
