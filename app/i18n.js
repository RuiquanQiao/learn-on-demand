// 界面语言。界面上的文字只写在 app/locales/ 中，组件一律用 ui.xxx 取用；增加一种语言只需再加一份文案。
// 课程正文的语言由课程自己决定（lib/lang.mjs），与这里无关。
//
// ui 与 locale 是随 applyLang 改变的导出变量：组件在渲染时读取，切换语言后由 App 重新渲染整个界面。
// 因此不要在模块顶层把 ui 的内容存成常量。
import { createElement, Fragment } from 'react'
import content from 'virtual:lod-content'
import zh from './locales/zh.js'
import en from './locales/en.js'

export const LOCALES = { zh, en }

/** 语言标签（zh-CN、en-AU……）对应的界面语言；没有对应的文案时为 null */
const known = (tag) => {
  const base = String(tag || '').toLowerCase().split('-')[0]
  return Object.hasOwn(LOCALES, base) ? base : null
}

/** 「自动」：先看学习数据目录的 lod.config.json（lang，读者的语言），再按浏览器的语言顺序取第一种支持的，都不支持时用英文 */
export function autoLang() {
  if (known(content.lang)) return known(content.lang)
  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) if (known(tag)) return known(tag)
  return 'en'
}

export let locale = 'en'
export let ui = en

/** setting 为阅读设置中的语言：auto 或 LOCALES 中的一种 */
export function applyLang(setting) {
  locale = known(setting) || autoLang()
  ui = LOCALES[locale]
  return locale
}

/** 夹有链接等元素的句子：文案返回由文字与元素组成的数组，在这里拼成一段 */
export const Rich = ({ parts }) => createElement(Fragment, null, ...parts.flat(Infinity))

/** 把几个元素按界面语言的习惯并列（中文用顿号，英文用逗号） */
export const listed = (nodes) => nodes.flatMap((n, i) => (i ? [ui.listSep, n] : [n]))

/**
 * 正文中由构建写入的操作按钮（放大图片、在新标签页中打开演示）：名称随界面语言，不随课程语言。
 * 构建时写成 lod-ui:名称 或 lod-ui:名称|参数（见 lib/render.mjs），显示前在这里换成文字。
 */
export const localizeDoc = (html) => html.replace(/="lod-ui:(\w+)(?:\|([^"]*))?"/g, (m, key, arg) => `="${ui.doc[key](arg || '')}"`)
