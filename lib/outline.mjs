// 本节目录（网页右侧与副栏下拉）的显示规则，网页与单元测试共用。

/**
 * 目录中显示的小标题：二级、三级始终显示；四级及以下只在当前读到的知识点（二级小标题）之下显示，
 * 深层小标题多时目录不至于过长，读到哪里就展开哪里。
 */
export function visibleHeadings(outline, active) {
  let top = null // 当前读到的知识点：active 所在的二级小标题；active 不在目录中时不展开任何深层小标题
  let h2 = null
  for (const h of outline) {
    if (h.level === 2) h2 = h.id
    if (h.id === active) {
      top = h2
      break
    }
  }
  let parent = null
  return outline.filter((h) => {
    if (h.level === 2) parent = h.id
    return h.level <= 3 || parent === top
  })
}
