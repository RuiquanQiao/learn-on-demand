// 问题页：一个提问涉及几门课程或几节、而把各部分组合起来的综合解答不属于任何一门课程时，
// 综合解答写在数据目录的 questions/<ID>.md 中（与 courses/ 并列），不写进任何课程，课程只讲本学科的内容。
// 知识管理中称为结构笔记（structure note，或 Map of Content）：直接回答这个提问，并指向分散在各课程中的各部分。
// frontmatter：q（读者的原问题，与各节 questions[].q 完全相同，网页靠它把问题页与提问追踪对应起来）、date、title（正式的页标题），可选 lang（与读者的语言不同时）、private: true（整页私密，见 lib/private.mjs）。
// 正文的二级小标题与节一样是知识点（记录键为 questions:<知识点 ID>，各问题页之间不得重复），学习路径由网页按各节的提问记录列出，不在正文中重复。
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { QUESTIONS } from './progress.mjs'

export { QUESTIONS }

/** 课程不能使用的名称：与网页自身的页面或问题页的路由冲突 */
export { RESERVED_SLUGS } from './formerly.mjs'

/** 问题页所在的目录：与 courses/ 并列 */
export const questionsDirOf = (coursesDir) => path.join(path.dirname(coursesDir), QUESTIONS)

export const questionRoute = (id) => `${QUESTIONS}/${id}`

const date = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? '' : String(v))

/**
 * 读出全部问题页，按提问日期从早到晚排列。
 * @returns {{ id: string, file: string, q: string, date: string, title: string, body: string, error?: string }[]}
 */
export function loadQuestionPages(coursesDir) {
  const dir = questionsDirOf(coursesDir)
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const id = f.slice(0, -3)
      const file = path.join(dir, f)
      try {
        const { data, content } = matter(fs.readFileSync(file, 'utf8'), {})
        return { id, file, q: data.q == null ? '' : String(data.q), date: date(data.date), title: data.title == null ? '' : String(data.title), lang: data.lang == null ? '' : String(data.lang), rawPrivate: data.private, private: data.private != null && data.private !== false, body: content }
      } catch (e) {
        return { id, file, q: '', date: '', title: '', body: '', error: e.message }
      }
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}
