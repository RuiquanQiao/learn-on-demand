// 界面语言的选择。单独成文件：解锁私密内容时（app/private.js）课程内容尚未就绪，也要显示文字，不能引入 app/i18n.js。
import zh from './locales/zh.js'
import en from './locales/en.js'

export const LOCALES = { zh, en }

/** 语言标签（zh-CN、en-AU……）对应的界面语言；没有对应的文案时为 null */
const known = (tag) => {
  const base = String(tag || '').toLowerCase().split('-')[0]
  return Object.hasOwn(LOCALES, base) ? base : null
}

/**
 * setting 为阅读设置中的语言：auto 或 LOCALES 中的一种。
 * 「自动」：先看学习数据目录的 lod.config.json（siteLang，读者的语言），再按浏览器的语言顺序取第一种支持的，都不支持时用英文
 */
export function pickLocale(setting, siteLang) {
  if (known(setting)) return known(setting)
  if (known(siteLang)) return known(siteLang)
  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) if (known(tag)) return known(tag)
  return 'en'
}
