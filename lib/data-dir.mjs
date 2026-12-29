// 学习数据目录：存放课程（courses/）、读者画像（profile.md）与配置（lod.config.json）的文件夹，
// 通常是用户自己的 Git 仓库，与本工具（产品）分开。
// 查找顺序：命令行 --data 或环境变量 LOD_DATA → 从当前文件夹向上查找 lod.config.json → 全局配置中登记的目录。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isLangTag, msg, setCliLang } from './lang.mjs'

export const CONFIG_FILE = 'lod.config.json'

/** 全局配置文件：记录默认的学习数据目录，供在任何项目文件夹中提问时使用 */
export function globalConfigPath(env = process.env) {
  if (env.LOD_GLOBAL_CONFIG) return env.LOD_GLOBAL_CONFIG
  const base = env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config')
  return path.join(base, 'learn-on-demand', 'config.json')
}

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

/** 从 start 向上查找含 lod.config.json 的文件夹 */
export function findUp(start) {
  let dir = path.resolve(start)
  for (;;) {
    if (fs.existsSync(path.join(dir, CONFIG_FILE))) return dir
    const up = path.dirname(dir)
    if (up === dir) return null
    dir = up
  }
}

/**
 * @returns {{ dir: string, from: 'flag'|'env'|'cwd'|'global' } | null}
 */
export function locateDataDir({ flag, cwd = process.cwd(), env = process.env } = {}) {
  if (flag) return { dir: path.resolve(cwd, flag), from: 'flag' }
  if (env.LOD_DATA) return { dir: path.resolve(cwd, env.LOD_DATA), from: 'env' }
  const up = findUp(cwd)
  if (up) return { dir: up, from: 'cwd' }
  const g = readJson(globalConfigPath(env))
  if (g?.data) return { dir: path.resolve(g.data), from: 'global' }
  return null
}

/** 数据目录的配置；site 为线上网址（以 / 结尾），lang 为读者的语言（zh、en……），未配置时都为空字符串 */
export function readDataConfig(dir) {
  const c = readJson(path.join(dir, CONFIG_FILE)) || {}
  let site = typeof c.site === 'string' ? c.site.trim() : ''
  if (site && !site.endsWith('/')) site += '/'
  return { ...c, site, lang: isLangTag(c.lang) ? c.lang : '' }
}

/** 数据目录中各部分的位置 */
export function dataPaths(dir) {
  return {
    dir,
    courses: path.join(dir, 'courses'),
    dist: path.join(dir, 'dist'),
    local: path.join(dir, 'local-site'),
    cache: path.join(dir, '.cache'),
  }
}

/** 供各脚本使用：找不到数据目录时给出说明并退出 */
export function requireDataDir(opts) {
  const found = locateDataDir(opts)
  if (!found) {
    console.error(
      msg(
        '未找到学习数据目录。请在数据目录中运行，或运行 lod init <目录> 登记默认数据目录，或用 --data <目录> 指定。',
        'No learning data directory found. Run this inside one, register a default with lod init <dir>, or pass --data <dir>.',
      ),
    )
    process.exit(1)
  }
  if (!fs.existsSync(found.dir)) {
    console.error(msg(`学习数据目录不存在：${found.dir}`, `The learning data directory does not exist: ${found.dir}`))
    process.exit(1)
  }
  setCliLang(readDataConfig(found.dir).lang)
  return found.dir
}
