// 界面文案：简体中文。键与 en.js 一一对应（test/i18n.test.mjs 检查）。
// 用语正式、书面。带参数的句子写成函数；句中夹有链接等元素的，返回由文字与元素组成的数组（见 app/i18n.js 的 Rich）。
import { BRAND } from '../brand.js'

const WEEK = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']
const two = (n) => String(n).padStart(2, '0')
const md = (day) => `${Number(day.slice(5, 7))} 月 ${Number(day.slice(8, 10))} 日`
const ymd = (day) => `${Number(day.slice(0, 4))} 年 ${md(day)}`

export default {
  htmlLang: 'zh-CN',
  langName: '简体中文',
  ...BRAND.zh,

  /* 标点与格式 */
  gap: '　', // 编号与标题之间
  comma: '，',
  semicolon: '；',
  period: '。',
  listSep: '、',
  md,
  ymd,
  dateTime: (d) => `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 ${two(d.getHours())}:${two(d.getMinutes())}`,
  weekday: (day) => WEEK[new Date(`${day}T12:00:00`).getDay()],
  chapter: (n) => `第 ${n} 章`,
  chapterTitle: (n, title) => `第 ${n} 章　${title}`,
  book: (title) => `《${title}》`,

  /* 通用 */
  close: '关闭',
  retry: '重试',
  today: '今天',
  toc: '目录',

  nav: {
    label: '站点',
    courses: '全部课程',
    progress: '学习概况',
    footprint: '学习足迹',
    search: '搜索',
    settings: '阅读设置',
    toLight: '切换为浅色外观',
    toDark: '切换为深色外观',
    missing: '未找到此页面',
  },

  status: {
    learning: '学习中',
    learned: '已学会',
    shelved: '暂时搁置',
    none: '尚未标注',
    mark: '标注状态',
    clear: '清除状态',
    of: (num) => `${num} 的学习状态`,
    ofIs: (num, s) => `${num} 的学习状态：${s}`,
  },

  level: {
    known: '已掌握',
    learned: '已学会',
    written: '已编写',
    none: '未编写',
    parts: (t) => [`已学会 ${t.learnedSections} 节`, `已编写 ${t.written} / ${t.total} 节`],
    chapterTip: (n, title, t) => `第 ${n} 章　${title}：已编写 ${t.written} / ${t.total} 节`,
    sectionTip: (n, title, state) => `${n}　${title}：${state}`,
    legendLearned: '已学会或已掌握',
    legendWritten: '已编写，尚未学会',
    legendNone: '未编写',
  },

  gallery: {
    summary: (courses, written) => `共 ${courses} 门课程，已编写 ${written} 节。`,
    empty: '暂无课程。在 Claude Code 中提出第一个问题后，相关课程将出现在此处。',
    updated: (date) => `更新于 ${date}`,
  },

  course: {
    basis: (s) => `大纲依据：${s}`,
    abstract: '简介',
    otherSources: '其他参考',
    progress: '学习进度',
    contents: '目录',
    written: (n, total) => `已编写 ${n} / ${total}`,
    sidebar: '课程目录',
    fold: (n) => `折叠第 ${n} 章`,
    unfold: (n) => `展开第 ${n} 章`,
  },

  section: {
    failed: '无法加载本节内容。',
    loading: '正在加载本节内容……',
    refs: '参考教材',
    asked: '提问记录',
    pager: '上一节与下一节',
    prev: '上一节',
    next: '下一节',
    outline: '本节目录',
    toTop: '返回顶部',
    knownSince: (date) => `已标为已掌握（${date}），本节无需编写。`,
    knownHint: '如需温习，在 Claude Code 中请 AI 编写本节，编写后可逐个知识点标为已学会。',
    stub: '本节尚未编写。',
    stubHint: '在 Claude Code 中提出与本节相关的问题后，内容将编写在此处。如已掌握本节内容，请勾选「已掌握」，无需编写。',
    // 提问记录中的动作（questions[].action）
    actions: { added: '新增', revised: '修订', written: '补写' },
  },

  missing: {
    text: '此页面不存在，可能已被移动或删除。',
    toCourse: (title) => `返回《${title}》目录`,
    toAll: '返回全部课程',
  },

  lock: {
    unlockTitle: '解锁私密内容',
    openTitle: '私密内容已解锁',
    tag: '私密',
    intro: '此网站的部分内容已加密，输入密码后方可阅读。',
    password: '密码',
    show: '显示密码',
    hide: '隐藏密码',
    remember: '在此设备上记住',
    rememberOff: '关闭此标签页后，须重新输入密码。',
    rememberOn: '下次打开时自动解锁。请勿在公用设备上使用。',
    unlock: '解锁',
    checking: '正在验证……',
    opening: '正在解锁私密内容……',
    errors: {
      empty: '请输入密码。',
      wrong: '密码不正确，请重新输入。密码区分大小写。',
      unsupported: '当前浏览器无法解密。请更新浏览器，并通过以 https:// 开头的网址打开。',
    },
    openRemembered: '已在此设备上记住，下次打开时自动解锁。',
    openSession: '仅在当前标签页有效，关闭标签页后须重新输入密码。',
    lockNote: '重新锁定后，须再次输入密码方可阅读。学习记录不受影响。',
    lock: '重新锁定',
    failed: '无法加载私密内容。请检查网络连接后重试。',
    gallery: '部分内容已加密，解锁后显示。',
    galleryEmpty: '暂无公开课程。此网站的内容已加密，解锁后显示。',
    missing: '此页面可能属于已加密的内容，请解锁后查看。',
  },

  toast: {
    learned: (num, text) => `已学会 ${num}　${text}`,
    today: (n) => `今日已学会 ${n} 个知识点。`,
    sectionDone: (n) => `本节的 ${n} 个知识点已全部学会。`,
  },

  continue: {
    label: '继续学习',
    done: '已编写的知识点均已学会或暂时搁置',
    doneHint: '在 Claude Code 中提出新的问题后，新的知识点将出现在此处。',
    learning: (title) => `《${title}》中最近标为学习中的知识点。`,
    next: (title) => `《${title}》中下一个尚未学习的知识点。`,
  },

  progress: {
    sub: '今日成果、待解决的提问与各课程的进度。',
    stats: '统计',
    statToday: '今日学会的知识点',
    statLearned: '累计学会的知识点',
    statLearning: '学习中的知识点',
    openQuestions: '待解决的提问',
    all: (n) => `全部 ${n} 个`,
    daily: '近 30 天每天学会的知识点',
    chartSum: (total, max) => `共 ${total} 个，单日最多 ${max} 个`,
    chartLabel: (days, total) => `近 ${days} 天每天学会的知识点数，共 ${total} 个`,
    chartDay: (day, n) => `${md(day)}：${n} 个`,
    learning: '学习中',
    learningEmpty: '暂无学习中的知识点。在节页面的知识点旁将状态设为「学习中」后，将列在此处。',
    perCourse: '各课程进度',
    shelved: '暂时搁置',
    backup: '备份学习记录',
    backupHint: '学习记录保存在当前浏览器中，不同浏览器、不同设备之间互不相通。更换浏览器或清除浏览器数据之前，请先导出备份；导入时与现有记录合并，不会覆盖。',
    export: '导出',
    import: '导入',
    imported: (n) => `已导入并合并学习记录，现有 ${n} 个知识点带有状态。`,
    importFailed: (reason) => `导入失败：${reason}`,
    errors: {
      json: () => '文件不是有效的学习记录（JSON 格式错误）',
      format: () => '文件不是有效的学习记录',
      status: (key) => `学习记录中「${key}」的状态无效`,
    },
    file: '学习记录',
  },

  footprint: {
    since: (t) =>
      `自 ${md(t.since)}起，涉猎 ${t.courses} 门课程、${t.sections} 节，编写 ${t.written} 节，学会 ${t.learned} 个知识点${t.known > 0 ? `，另有 ${t.known} 节已掌握、无需编写` : ''}。`,
    empty: '暂无学习足迹。在 Claude Code 中提出第一个问题后，新增、编写与学会的进展将记录在此处。',
    map: '学习版图',
    pickDate: '查看日期',
    play: '回放',
    pause: '暂停回放',
    state: (courses, s) => `涉猎 ${courses} 门课程、${s.seen} 节；已编写 ${s.written} 节；已学会或已掌握 ${s.learned} 节`,
    legendNone: '新增，尚未编写',
    legendWritten: '已编写',
    legendLearned: '已学会或已掌握',
    journal: '学习日志',
    openDetail: (label) => `查看${label}明细`,
    closeDetail: (label) => `收起${label}明细`,
    kinds: { question: '提问', goal: '学习目标', bulk: '批量编写' },
    added: '新增',
    written: '编写',
    learned: '学会',
    newCourses: '新开课程',
    sections: (n) => `${n} 节`,
    addedMany: (courses, sections) => `新开 ${courses} 门课程，共 ${sections} 节`,
    addedFew: (courses, names, sections) => [`新开 ${courses} 门课程：`, names, `，共 ${sections} 节`],
    addedTo: (names, sections) => ['在', names, `中新增 ${sections} 节`],
    addedToMany: (courses, sections) => `在 ${courses} 门已有课程中新增 ${sections} 节`,
    // 编写的节按来由分项；只有一类时不重复节数
    writtenSum: (n, by) => {
      const parts = [
        by.question > 0 && ['由提问引出', by.question],
        by.goal > 0 && ['按学习目标', by.goal],
        by.bulk > 0 && ['批量', by.bulk],
      ].filter(Boolean)
      if (parts.length === 1) return `编写 ${n} 节，均${{ 由提问引出: '由提问引出', 按学习目标: '按学习目标编写', 批量: '批量编写' }[parts[0][0]]}`
      return `编写 ${n} 节：${parts.map(([l, c]) => `${l} ${c} 节`).join('，')}`
    },
    askedSum: (n) => `提问 ${n} 次`,
    askedToday: '当天的提问',
    learnedSum: (n) => `学会 ${n} 个知识点`,
    knownSum: (n) => `${n} 节标为已掌握，无需编写`,
    resolvedSum: (n) => `解决 ${n} 个提问`,
    resolvedToday: '解决的提问',
    goal: '学习目标',
    bulk: '批量编写',
    bulkCourses: (n, names) => [`批量新开 ${n} 门课程：`, names],
  },

  question: {
    tracks: '提问追踪',
    tracksEmpty: '暂无提问记录。在 Claude Code 中提出具体问题后，由此引出的各节及其学习进度将列在此处。',
    tracksSum: (open, shelved, done) =>
      `待解决 ${open} 个${shelved > 0 ? `，暂时搁置 ${shelved} 个` : ''}，已解决 ${done} 个。各节按学习顺序排列；涉及多节的提问另有综合解答，排在最前。全部知识点学会后自动视为已解决。`,
    state: { open: '未开始', learning: '学习中', resolved: '已解决', shelved: '暂时搁置' },
    status: '提问的状态',
    statusIs: (s) => `提问的状态：${s}`,
    byProgress: '按学习进度判断',
    roles: { summary: '综合解答', prerequisite: '前置知识', answer: '解答' },
    learnedOf: (n, total) => `已学会 ${n}/${total}`,
    follows: '追问与勘误',
    follow: '追问',
    correction: '勘误',
    corrected: '已更正：',
    answered: '解答：',
    asked: (day) => `${md(day)}提问`,
    daysOpen: (n) => `已过 ${n} 天`,
    resolvedManually: (day) => `${md(day)}标为已解决`,
    resolvedByLearning: (day) => `${md(day)}全部学会`,
    pointsLearned: (n, total) => `已学会 ${n}/${total} 个知识点`,
    path: '引出的各节，按学习顺序排列',
    shelvedGroup: '暂时搁置的提问',
    doneGroup: '已解决的提问',
    count: (n) => `${n} 个`,
    summary: '综合解答',
    askedOn: (day) => `${ymd(day)}的提问`,
    failed: '无法加载此页内容。',
    loading: '正在加载此页内容……',
    pathTitle: '学习路径',
    pathNote: '组成本解答的各部分分别在以下各节中讲解，按顺序阅读即可。',
    pathState: (state, learned, total) =>
      `此提问${{ open: '尚未开始', learning: '学习中', resolved: '已解决', shelved: '暂时搁置' }[state]}${total > 0 ? `，已学会 ${learned}/${total} 个知识点` : ''}。`,
    pathLabel: '组成本解答的各节，按学习顺序排列',
    pathEmpty: '暂无与此提问对应的节。',
  },

  clamp: { open: '展开全文', close: '收起' },

  revisions: {
    title: '修订记录',
    unread: '有未读修订',
    intro: '选择一个以往版本，正文中将标出此后的修改。',
    versions: '对比版本',
    off: '不标出修改',
    offNote: '正文按当前版本显示',
    since: (added, modified, deleted) =>
      '此后' +
      [
        ['新增', added],
        ['修改', modified],
        ['删除', deleted],
      ]
        .filter((c) => c[1] > 0)
        .map(([l, n]) => `${l} ${n} 处`)
        .join('，'),
    lastRead: '上次阅读时',
    showOld: '同时显示修改前的原文',
    added: '新增',
    modified: '修改',
    removed: '删除或修改前的原文',
    markRead: '标为已读',
    notice: (n, marked) => `本节自上次阅读后有 ${n} 处修改${marked ? '，已在正文中标出' : ''}。`,
    view: '查看修订记录',
    deletedNote: '已删除的内容',
    oldNote: '修改前的原文',
  },

  search: {
    placeholder: '搜索全部课程的标题与正文',
    partial: (loaded, total) => `正在加载正文（已加载 ${loaded} / ${total}），已显示标题与小标题中的结果，正文中的结果将陆续补充。`,
    failedText: (courses, questions) =>
      `${[courses > 0 && `${courses} 门课程`, questions && '问题页'].filter(Boolean).join('与')}的正文无法加载，这些内容暂只搜索标题与小标题。`,
    loading: '正在加载搜索索引……',
    failed: '无法加载搜索索引。',
    hint: '输入关键词，搜索全部课程的标题与正文。',
    pending: '标题与小标题中暂无结果，正在搜索正文……',
    none: '无相关结果。',
    stub: '未编写',
    course: '课程',
    crumb: (course, n, chapter, section) => `${course} › 第 ${n} 章 ${chapter} › ${section}`,
    keyMove: '切换',
    keyOpen: '打开',
    keyClose: '关闭',
  },

  share: {
    button: '分享与导出',
    section: '分享本节',
    course: '分享课程',
    copy: '复制链接',
    copyOnline: '线上网址，他人可直接打开',
    copyPrivate: '线上网址，他人须输入密码方可阅读',
    copyLocal: '本网页的地址',
    copied: '已复制链接',
    copyFailed: '无法复制链接',
    markdown: '导出为 Markdown',
    markdownSection: '本节正文与参考教材',
    markdownCourse: '已编写的各节，按目录顺序合并',
    print: '打印或导出为 PDF',
    printNote: '在打印对话框中选择「另存为 PDF」',
  },

  viewer: {
    label: '查看图片',
    fit: '适应窗口',
    actual: '实际大小',
    closeTip: '关闭（Esc）',
    prev: '上一张',
    prevTip: '上一张（←）',
    next: '下一张',
    nextTip: '下一张（→）',
  },

  // 正文中由构建写入的操作按钮，见 app/i18n.js 的 localizeDoc
  doc: {
    openTab: () => '在新标签页中打开',
    zoom: (alt) => `放大查看${alt ? '：' + alt : '图片'}`,
  },

  settings: {
    title: '阅读设置',
    reset: '恢复默认设置',
    foot: '设置保存在当前浏览器中。',
    lang: '界面语言',
    langAuto: '自动',
    theme: '外观',
    themes: { auto: '跟随系统', light: '浅色', dark: '深色' },
    size: '字号',
    sizes: { 16: '小', 17: '中', 18: '大', 20: '特大' },
    font: '正文字体',
    fonts: { course: '跟随课程', hei: '思源黑体', song: '思源宋体', kai: '霞鹜文楷', cmu: 'Computer Modern' },
    fontNotes: { course: '各课程自有的字体', hei: '无衬线，屏幕显示最清晰', song: '衬线，近似印刷书籍', kai: '手写风格', cmu: 'LaTeX 默认字体' },
    courseFont: (name) => `本课程为${name}`,
    scheme: '配色',
    schemes: { course: '跟随课程', green: '墨绿', indigo: '靛蓝与琥珀', mono: '黑白' },
  },
}
