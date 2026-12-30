// 语言。三处各自独立，不要混用：
//   课程正文的语言：课程 index.md 的 lang，没写时用学习数据目录的 lang（lod.config.json），再没有时为 zh；
//   界面语言：app/i18n.js，读者可在阅读设置中改；
//   命令行输出的语言：cliLang()，依次看环境变量 LOD_LANG、数据目录的 lang、系统语言。
// 本文件只含写进书中的固定文字（提示框的默认标题、导出的 Markdown 中的说明等），随课程正文的语言。

export const isZh = (lang) => /^zh\b/i.test(lang || '')

/** BCP 47 语言标签，如 zh、en、ja、pt-BR */
export const isLangTag = (s) => typeof s === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(s)

/** HTML 的 lang 属性 */
export const htmlLang = (lang) => (!lang || lang === 'zh' ? 'zh-CN' : lang)

const BOOK = {
  zh: {
    callouts: { tip: '提示', info: '说明', warning: '注意', danger: '警告' },
    demo: '交互演示',
    demoLink: (title) => `${title}（交互演示，在浏览器中打开）`,
    scan: '原始手稿',
    colon: '：',
    stop: '。',
    gap: '　',
    chapter: (n, title) => `第 ${n} 章　${title}`,
    source: (course, n, chapter, url) => `《${course}》第 ${n} 章　${chapter}。在线阅读：${url}`,
    online: (url) => `在线阅读：${url}`,
    refs: '参考教材',
    attachment: (label, file) => `［附件：${label ? label + '，' : ''}${file}］`,
    stub: '（本节尚未编写。）',
  },
  en: {
    callouts: { tip: 'Tip', info: 'Note', warning: 'Caution', danger: 'Warning' },
    demo: 'Interactive demo',
    demoLink: (title) => `${title} (interactive demo, opens in a browser)`,
    scan: 'Original manuscript',
    colon: ': ',
    stop: '. ',
    gap: ' ',
    chapter: (n, title) => `Chapter ${n}: ${title}`,
    source: (course, n, chapter, url) => `${course}, Chapter ${n}: ${chapter}. Read online: ${url}`,
    online: (url) => `Read online: ${url}`,
    refs: 'References',
    attachment: (label, file) => `[Attachment: ${label ? label + ', ' : ''}${file}]`,
    stub: '(This section has not been written.)',
  },
}

/** 写进书中的固定文字；没有对应译文的语言用英文 */
export const bookText = (lang) => (!lang || isZh(lang) ? BOOK.zh : BOOK.en)

let cli = null
/** 命令行输出的语言；数据目录找到之后由 setCliLang 改为其中登记的语言 */
export function cliLang() {
  cli ??= isZh(process.env.LOD_LANG || Intl.DateTimeFormat().resolvedOptions().locale) ? 'zh' : 'en'
  return cli
}
export function setCliLang(lang) {
  if (lang && !process.env.LOD_LANG) cli = isZh(lang) ? 'zh' : 'en'
}
/** 命令行的一条消息：两种语言写在一起，改动时不会漏掉一边 */
export const msg = (zh, en) => (cliLang() === 'zh' ? zh : en)
