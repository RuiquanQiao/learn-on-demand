# learn-on-demand

产品名为「**按需学习**」/ **Learn on Demand**，中英文是同一个品牌，含义必须一致（用户 2026-12-30 否决了「辑知」「化零为整」）；一句话说明为「碎片化摄入，系统化存放」/ "Learned in fragments, kept as a system"，都只在 `app/brand.js` 中定义。仓库、skill 与命令行的标识为 `learn-on-demand` 与 `lod`。

本工具不是中文专用：界面、命令行、skill 与新建的数据目录都支持中英文，见「语言」一节。

工具的用途：用户在任何项目文件夹里向 AI 提问，agent 按 skill（`skills/learn-on-demand/SKILL.md`）把知识编进用户自己的个人教科书，网页负责呈现。

## 语言

- **四种语言互相独立**：对话的回复随提问；正文随课程（`index.md` 的 `lang`）；提问标题、画像与新课程的缺省语言随读者（`lod.config.json` 的 `lang`）；网页界面由读者在「阅读设置」中选定，默认跟随浏览器。
- 界面文字全部在 `app/locales/zh.js` 与 `en.js` 中，组件用 `app/i18n.js` 的 `ui` 取用，**组件中不得写文字**；书中的固定文字（图注前缀、参考教材等）由 `lib/lang.mjs` 的 `bookText(lang)` 随课程语言给出；正文 HTML 中的按钮名称写成 `lod-ui:<键>`，显示时由 `localizeDoc` 换成界面语言。命令行输出用 `msg(zh, en)`，语言取 `LOD_LANG`、数据目录的 `lang` 或系统语言。新增界面语言：加一份 locale 文件并在 `app/i18n.js` 登记。
- 英文文案用直引号与三个点 `...`：弯引号与省略号在思源黑体中是全角宽度。
- 检查：`test/i18n.test.mjs`（两份文案逐项对应、组件中没有写死的文字、英文示例数据目录检查全部通过），`test/i18n.e2e.mjs`（英文界面除书的内容外没有中文；中英文在 320 至 1280 各宽度下不溢出、不裁切、单词不断开）。英文示例数据由 `test/make-fixture-en.mjs` 生成。
- `SKILL.md` 用英文写，适用于任何语言的读者；专属于中文写作的规则（全角标点、中文引号等）在其中单独写明。`action` 的值为 `added` / `revised` / `written`，以往的 新增 / 修订 / 补写 仍然有效。

## 品牌与界面风格

- 标志：一叠书，也是一层层的存储：顶面为形状各异的碎片（朱红），下面两层完整有序（墨色），即「碎片化摄入，系统化存放」；不含字母（用户 2026-12-30 否决了 L 加 D 的字母标志：标志要表现理念，不是名称缩写；叠放的形式由用户选定，胜过翻开的书与线条归为目录两种方案）。界面中由 `app/Brand.jsx` 绘制，源文件与用法在 `docs/brand/`，测试检查图形一致。朱红（`--brand`）只用于标志与顶栏当前页的横线，不用于学习状态。
- 课程以书封表示（`CourseCover`，`app/Levels.jsx`）：书脊、书名、按章的小方格，用于课程卡片、课程首页与「继续学习」。三个总览页为浅灰底（`--canvas`）上的白色面板，每个分区一块，面板不嵌套。
- 顶栏由宽到窄依次收起：1023px 以下搜索框变图标，767px 以下去掉外观切换与「全部课程」（点标志即可），559px 以下英文名称只留标志，359px 以下只留标志。

## 产品与学习数据分开

- 本仓库只有工具：skill、网页（`app/`）、构建与检查（`lib/`、`scripts/`）、命令行 `lod`（`bin/lod.mjs`）、测试。**不放任何真实的学习数据**，测试只用 `test/fixtures/` 中的示例数据。
- 学习数据目录（课程 `courses/`、读者画像 `profile.md`、配置 `lod.config.json`）是用户自己的仓库，依赖本工具构建网页。查找顺序见 `lib/data-dir.mjs`：`--data` 或环境变量 `LOD_DATA` → 从当前文件夹向上找 `lod.config.json` → 全局配置 `~/.config/learn-on-demand/config.json` 的 `data`。构建产物（`dist/`、`local-site/`）写回数据目录。
- 正文一律左对齐，不用两端对齐，也不断词：不能拆开的长公式、网址移到下一行时，两端对齐会把上一行剩下的几个词拉开填满整行。
- 线上网址来自数据目录的 `lod.config.json`（`site`），未配置时分享链接退化为本网页地址。
- 安装：`npx skills add <本仓库> -g`（跨 agent），或 Claude Code 插件市场（`.claude-plugin/`）；数据目录用 `lod init <目录>` 新建并登记。

## 用户看网页的方式：不用 localhost

- 网页是 `app/` 下的 Vite + React 单页应用，构建为一个 HTML 文件（脚本、样式与课程结构内联）、`content/` 下按需加载的课程内容和 `fonts/` 下按需加载的字体文件，路由写在网址 `#` 之后。本地版与线上版是**同一份构建产物**。
- 按需加载（`lib/split.mjs`、`app/content.js`）：index.html 只内联课程结构（目录、学习概况、学习足迹所需）；每门课程各节的正文、本节目录、导出用的 Markdown、修订记录写成 `content/course-<课程>-<摘要>.js`，第一次进入这门课程时加载；搜索索引分两层：标题索引（页标题、位置、小标题与锚点）写成 `content/search-<摘要>.js`，各段正文按课程写成 `content/search-<课程>-<摘要>.js`，第一次打开搜索（或指针移到搜索按钮上）时同时开始加载。标题索引先到，先给出标题与小标题中的结果，各课程的正文到达后陆续并入（`mergeSearch`），全部到齐后与完整索引的结果相同；加载期间搜索框下显示进度，个别课程的正文加载失败时提示并提供「重试」。书更新后只有改动过的课程的正文文件换名，读者再次搜索只重新下载这几门课程的正文。在真实数据上，打开搜索后先下载约 0.25 MB（gzip）即可出结果，此前要下载全部正文 2.9 MB。文件是调用 `window.__lodData` 的普通脚本，双击打开时同样能加载；文件名含内容摘要，线上更新后不会用到缓存的旧文件。加载中与加载失败时节页面照常显示标题，正文处给出状态与「重试」按钮。浏览器测试打开页面后要等 `.lod-loading` 消失再检查正文。
- 网页体积：公式的字形轮廓全站只定义一次（`lib/math.mjs`，`app/App.jsx` 中的 `lod-glyphs`），公式里用 `<use>` 引用；MathJax 每个公式都相同的内联样式改由 `app/style.css` 给出。不这样做时字形轮廓占网页体积的一半以上。
- 绝不让用户打开 localhost 或运行命令来看结果。`npm run dev` 只供 agent 自己检查界面（使用示例数据）。
- 版式结构沿用 LaTeX 的习惯（小标题编号、目录点线、三线表）。配色与正文字体不设全站默认：每门课程在 `index.md` 的 frontmatter 中写 `color`（白字对比度 ≥ 4.5）与 `font`（song / hei / kai / cmu），由 AI 新建课程时按主题选定；`lang`（语言标签，如 zh、en、ja）决定正文语言，与提问语言无关；读者可在网页右上角「阅读设置」中改为其他配色、字体、字号与深浅色，设置保存在浏览器中。

## 本地网页自动更新

- 读者双击打开的是数据仓库**主工作树**中的 `local-site/index.html`。agent 常在 git 工作树中写作并推送，主工作树不会随之变化，所以 `lod build`、`lod skill`、`lod init` 会在数据仓库中安装 `reference-transaction` 钩子（`lib/local-sync.mjs`）：任何工作树推送使远端分支更新后，在后台（不弹窗口）运行 `lod sync`，把主工作树快进到最新提交并重新构建。多个会话同时推送时加锁，构建期间又有推送的再构建一次；主工作树有冲突的未提交改动时不覆盖，日志在 `.git/lod-sync.log`。
- 会话按「提交 → `pull --rebase` → 构建 → 推送」的顺序工作（skill 第五步）；构建在数据目录的 `.cache/lod-built.json` 记下提交、是否干净与构建工具摘要。**本地网页的用处是不等推送与 CI 就能看到新内容**：在工作树中构建（已提交、已 rebase 到最新）时，`lod build` 立即把结果装为主工作树的 `local-site/`（只在它包含已安装网页的全部内容时）；推送后 `lod sync` 只负责快进主工作树，构建与提交不一致时才在主工作树重新构建。`local-site/` 与 `dist/` 是构建产物，不提交（每个会话都会改动这些文件，提交它们会让并行会话每次 rebase 都冲突）。本地网页整体替换（`installLocalSite`），较旧提交的构建不覆盖较新的（`.cache/lod-local.json`）。
- 钩子运行时 git 会设置 `GIT_DIR` 等变量指向触发它的工作树，后台进程必须去掉这些变量。
- 读者的本地网页只由主目录按 `package-lock.json` 安装的本工具版本构建：`lod sync` 用主目录 `node_modules` 中的 lod 构建（`buildBin`），不用发起它的工作树里装的那一份；在工作树中构建时，工作树与主目录装的版本不同（`node_modules/.package-lock.json` 摘要不同）就不装为本地网页，留给推送后的 `lod sync`。
- 工作树中的 lod 运行任何命令前先核对版本（`toolOutdated`）：它是工作树自己 `node_modules` 中装的那一份、而工作树的 `package-lock.json` 记录了另一个版本（会话 rebase 后拿到了别的会话更新本工具的提交）时，先在工作树中 `npm ci`，再用新装的版本运行同一条命令（`LOD_TOOL_UPDATED` 防止重复）。这样更新本工具后，各个会话在下一次运行 lod 时自动跟上，不会用旧版本构建、把旧网页装为本地网页。
- 在主目录中直接运行 `lod build` 时持有与 `lod sync` 相同的锁（`withMainLock`，最多等 30 分钟），构建途中不会被别的会话触发的 `lod sync` 重装依赖；期间排队的更新在结束后于后台补做。由 `lod sync` 发起的构建带 `LOD_IN_SYNC`，不再取锁。
- `lod where` 在工作树中给出主工作树的本地网页地址。
- 本地网页与线上网页必须逐字节相同：数据仓库提交 `package-lock.json`，CI 用 `npm ci` 安装；`lod sync` 发现锁定文件变了就先在主工作树 `npm ci` 再构建；`lod check` 在锁定文件缺失、被忽略或未提交时提醒。不提交锁定文件时，CI 每次安装最新的 vite 等依赖，压缩后的脚本与本地不同。

## 知识点与学习记录

- 知识点 = 已编写的节中的二级小标题（8.7.1 这一级）。构建时每个知识点包在 `<section class="lod-kp-sec">` 中，第一个子元素是状态按钮的位置（`lod-kp-rail`）。每个知识点只有一个状态按钮（真正的按钮，不用文字链接），点开菜单选学习中 / 已学会 / 暂时搁置或清除。按钮放在正文左侧空白中，吸附在顶部、跟随当前知识点，知识点滚完时随之离开；形式按正文左侧实际空白在运行时决定（`app/Progress.jsx` 的 `modeOf`）：够宽显示圆点加文字，较窄显示圆形按钮，放不下时放进顶部副栏，显示当前读到的知识点。知识点不加边框，打开菜单时整个知识点显示浅底色。「学习概况」页（`#/progress`）汇总今日与近 30 天的学会数、学习中的知识点、各课程进度，并提供「继续学习」入口。
- 每个二级小标题在 Markdown 行末写固定 ID（`## 标题 {#vpn-goals}`），学习记录键为「课程:ID」。改小标题文字、移动到别的节都不影响状态；ID 永不修改。`lod check` 要求已编写节的每个二级小标题都有 ID 且课内不重复。旧版按标题锚点记录的状态在浏览器中读取时自动迁移。
- 记录目前保存在浏览器 localStorage（`app/progress-store.js`），可在学习概况页导出与导入；统计逻辑在 `lib/progress.mjs`。日后加入多设备同步时只替换 `app/progress-store.js` 的读写。

## 分部与课程改名、合并

- 分部：章 `index.md` 的 frontmatter 可写 `part`（自由文字，如 `part: "Part I · Methods"`）。连续几章 `part` 相同即为一部（`startsPart`，`lib/export.mjs`），课程首页目录（`app/Pages.jsx`，`.lod-toc-part`，仿 LaTeX 目录的 `\part` 条目）、侧栏（`app/Sidebar.jsx`，`.lod-sb-part`）与整门课程导出的 Markdown（部为二级标题，章、节各降一级）在每一部的第一章之前显示部名；章号跨部连续。`lod check` 报告同一部的各章不相邻。构建结果中只有写了 `part` 的章才有此字段，没有分部的课程构建出的课程内容与以往逐字节相同。
- 改名与合并：课程 `index.md` 的 frontmatter 可写 `formerly: [旧课程名, ...]`（本课程以往用过或并入的课程名）。合并时章名、节名、知识点 ID 不变，只有课程名改变，所以网页按「旧课程名 → 新课程名」（`lib/formerly.mjs`）：打开 `#/旧课程名/…` 时原地换成新课程名的同一页面与小标题（`history.replaceState`，不多出历史记录，`app/route.js` 的 `useRoute`）；学习记录在读取与导入时先 `renameCourseKeys`（points 与 log 都改，新旧键冲突时取较晚的一条，提问键不变）再 `migrateKeys`，并写回；修订记录的已读版本 `lod-seen` 同样改写（`renameRouteKeys`）。
- `lod check` 与构建（`buildContent` 的 `invalid`，vite 插件据此中止）报告：`formerly` 中的名称仍是现有课程目录、被两门课程认领、是保留名称（`questions`、`progress`、`footprint`）、是本课程自己或格式不对。指向旧课程名的站内链接仍报为失效链接，须改写正文。
- 学习足迹与修订记录跟踪 `git mv`（`-M`），合并时先单独提交移动再改内容，测试见 `test/formerly.test.mjs`。网页测试 `test/parts.e2e.mjs` 另建数据目录 `.cache/parts-data`（示例数据加一门分部、带 `formerly` 的课程）单独构建。

## 问题页（综合解答）

- 一个提问涉及几门课程或几节、而综合解答不属于任何一门课程时，agent 在数据目录的 `questions/<ID>.md`（与 `courses/` 并列）写问题页（`lib/questions.mjs`，知识管理中的结构笔记）：frontmatter 有 `q`（与各节提问记录逐字相同，据此对应）、`date`、`title`；正文直接回答，二级小标题是知识点（记录键 `questions:<ID>`，各问题页之间不重复）。课程名不得为 `questions`、`progress`、`footprint`。
- 构建：问题页与节一样渲染（不编节号、没有修订记录），正文按需加载（键 `course:questions`，文件 `content/questions-<摘要>.js`），可被搜索；网页路由 `#/questions/<ID>`（`app/QuestionPage.jsx`），末尾的「学习路径」由 `questionTracks` 按提问记录列出。提问追踪中问题页排在最前（role `summary`，「综合解答」），它的知识点同样计入是否解决。节末提问记录对有问题页的提问给出入口。

## 小标题层级

- 二到六级小标题都可用。二级（知识点）编号 8.7.1，三级 8.7.1.1，四级及以下不编号（网页 `lib/render.mjs` 与导出的 Markdown `lib/export.mjs` 一致）；所有层级都有锚点，可被链接与搜索。本节目录始终列出二级、三级，四级及以下只在正在读的知识点之下展开（`visibleHeadings`）。

## 站内链接

- `lod find <名称> [<别名> ...]`（`lib/find.mjs`）在全书（各课程与问题页）中查一个概念讲在哪里，按「专门讲解（小标题或节标题含此名称）/ 加粗定义 / 只是提到」排列；英文名称按整词、不分大小写匹配。skill 要求写任何新知识点之前先查，避免跨课程重复讲解。同样只读正文，不另存索引。
- 链接只写在正文中，不另存索引；`lod links <课程/章/节>[#ID]`（`lib/links.mjs`）从正文读出哪些节链接到它，供修订前查看。`lod check` 与构建都检查站内链接的目标页面与小标题锚点是否存在（锚点不存在时点开停在节首）。

## 学习足迹

- 「学习足迹」页（`#/footprint`，`app/Footprint.jsx`）按天记录三个层次：新增（节文件首次提交，代表开始涉猎）→ 编写（首次提交为已编写，分「按学习目标」与「由提问引出」）→ 学会（知识点标为已学会；未编写的节可标为「已掌握」，单独计数）。上半部是版图回放：每门课程一个按章排列的小格图，拖动时间轴（自绘滑块，方向键可用）看任一天结束时的状态；「回放」从空白版图开始，按新增、编写、学会实际发生的时刻逐帧播放（10 分钟归并，最多 90 帧，约 8 秒，`replayFrames`），只有几天的记录时也能看到版图逐步生长；下半部是学习日志，一天新开超过 3 门课程时课程名收进「明细」。
- 新增与编写的时间在构建时从数据仓库的 Git 历史一次读出（`lib/timeline.mjs`，跟踪改名，取作者时间，本地与 CI 结果相同）；按天汇总与任一天的状态在 `lib/footprint.mjs`。
- 编写的来由分三类（节的 `questions[].kind`，由 agent 判断并记录，读者不必选择）：`question` 由具体提问引出（缺省）、`goal` 按学习目标编写、`bulk` 批量编写（为用满额度补写整本书、补写尚未编写的节、维护性修订）。同一天一节有多条记录时按 question > goal > bulk 归类；当天没有记录时视为按学习目标编写。课程 `index.md` 的 `goals`（`date`、`text`，批量开课加 `kind: bulk`）显示读者在哪一天、为什么开始学这门课。
- 一件事只记一个 `q`：读者一条消息可含几件互不相关的事，各记各的；一件事的 `q` 由主会话整理一次（去掉口头语、不加注释），引出的各节逐字相同，子代理不得截取或改写。要一门课并列出范围的是学习目标（`goal`），不是提问。`lod check`（`questionTextProblems`）报告同一天中互相包含、只差标点或带省略号的 `q`，`bulkCopyProblems` 报告照抄了提问原话的 `kind: bulk` 记录；超过两行的原话折叠（`app/Clamp.jsx`：末行右端渐隐，展开按钮就在渐隐处，展开后收起按钮跟在最后一个字之后；不用省略号）。
- 提问的标题与归并：`questions[].title` 为精炼标题（读者的语言，不超过 40 个汉字或约 90 个字母的宽度；有问题页的以问题页的 `title` 为准），所有列出提问的地方先显示标题、再显示原话，学习概况页只显示标题。`questions[].follows`（先前提问的 `q`）表示追问，另加 `correction: true` 表示读者指出书中有误、已据此更正；`questionTracks` 把它们沿 `follows` 归入最早的提问，不另列一条，新引出的节接在同一条学习路径末尾，原提问的原话不改动；追问晚于手动标记时标记失效。`lod check` 的 `questionTitleProblems` 检查缺标题、标题不一致与写错的 `follows`。
- 「提问」只计 `kind: question` 的记录，同一天同一个提问引出多节只计一次；批量编写与学习目标都不算提问。
- 提问追踪（学习足迹页最上方，`questionTracks`）：原话相同的记录归为一个提问（日期取最早一次）；一个提问可以有多个解答节（涉及几门课程时各部分写进所属的节，每门课程只讲本学科的内容，不硬定一个最主要的位置）；`questions[].role: prerequisite` 标出为它补写的前置知识；各节按 `questions[].step`（agent 排定的阅读顺序）排列，没写时按「先前置知识、后解答」；`questions[].at`（本节知识点 ID）使链接直达该知识点。状态按各节知识点自动判断（未开始 / 学习中 / 全部学会即已解决）；每个提问**只有一个状态按钮**，外观与知识点的状态按钮相同（`lod-kp-chip`），点开菜单可手动标为已解决或暂时搁置，或改回按学习进度判断。手动标记的记录键为 `questionKey`（以 `?` 开头），状态 `resolved` / `shelved`，与知识点状态同存于学习记录。暂时搁置与已解决的提问各收进一组。节末「提问记录」只列 `kind: question`，同一问题只列一次（`askedQuestions`）。学习概况页列出最早的三个待解决提问及下一节入口。这是本工具「碎片化摄入、系统化存放」的核心：每个提问都要能追溯到是否学完。
- 未编写的节在节页面可「标为已掌握」，不必为已经会的内容花 AI 用量；记录键为 `课程:§章/节`（`sectionKey`），只用于整节，不出现在知识点的状态菜单中；进度中按学会计。
- 全部课程、学习概况、学习足迹三页共用 `.lod-index`（同一宽度 `--w-page`、字体与标题字号），由顶栏互相切换，页内不再放第二套切换。窄屏的节与课程页面顶栏另有本页操作，只留「学习概况」；总览页两个入口都在。

## 构建速度

- 构建缓存（`lib/cache.mjs`）：一节的渲染结果、修订比较结果、字体裁剪结果按内容存在数据仓库的 `.git/lod-cache`（各工作树共用，不会提交）。缓存版本由缓存结果所依赖的源文件（`cacheSources`：从 render、history、fonts、cache 出发沿 import 自动找出）与渲染相关依赖的版本算出，任何一项变了就换一个缓存目录；改学习足迹、课程排序等其他文件不影响缓存。新增影响渲染、修订比较或字体结果的代码时，要放在这些文件或它们引用的文件里，所以取自缓存的结果与重新计算的逐字节相同。`lod check` 与 `lod build` 共用渲染结果；`LOD_NO_CACHE=1` 时不用缓存。
- 公式渲染用 `lib/mathjax.mjs`（整次构建共用一个 MathJax 文档，一节的公式合并后只跑一次 juice），输出与 markdown-it-mathjax3 逐字节相同；不要换回 markdown-it-mathjax3 自带的渲染（每个公式都新建 MathJax 文档并注册新的处理器，占构建时间一半以上）。
- 在真实数据（1600 节）上：无缓存约 1.5 分钟，没改内容时约 20 秒，改一节约 16 秒；出现新的汉字时宋体、黑体要整套重新裁剪，多约 25 秒（Noto 中文字体是一个文件；自行按码位分组会让字体文件大 15%–19%，不值）。
- 改动构建流程后，用真实数据目录的克隆构建一次，与读者现有的本地网页逐字节比较（`diff -r`），再看耗时。

## 修订标记

- 构建时从数据目录的 Git 历史读出每个已编写节以往的版本（`lib/history.mjs`，最多 10 个，只看正文，不看 frontmatter），按正文最外层的块与当前版本比较，结果随本课程的内容文件一起加载。显示效果相同的版本（例如只补了小标题 ID）视同当前版本。
- 历史一次读出（`gitHistory`：一条 `git log --raw` 加一个 `git cat-file --batch`），**不准逐个文件运行 git**：1600 节时逐个文件读要启动上万个 git 进程，在 Windows 上构建一次 12 分钟。测试 `test/build-speed.test.mjs` 统计 git 进程数。在 Git 仓库中读取历史失败时重试，仍失败就中止构建（`gitRead`），不把失败当作「没有历史」悄悄发布缺了修订标记或学习足迹的网页。
- 网页（`app/Revisions.jsx`）：顶栏右侧「修订记录」按钮（有未读修订时带圆点）打开右侧面板（窄屏为底部面板），在其中选对比版本、显示方式、标为已读；上次阅读后有修订时，节标题下另有一行提示。正文中按 VS Code 的样式标记：新增为绿色竖条，修改为斜线填充的竖条，删除的内容以红底显示在原位置；可显示修改前的原文。
- 读者打开某节时，浏览器记下当时的版本号（localStorage `lod-seen`）；之后本节被修订，再次打开时默认对比上次阅读时的版本，选择「标为已读」后不再提示。
- 数据仓库的 CI 中 checkout 须 `fetch-depth: 0`，否则没有历史版本。产品测试用 `test/make-fixture.mjs` 生成带历史的示例数据仓库 `.cache/fixture-data`。

## 图片与原始手稿

- 图片、手稿照片、演示文件放在数据目录的 `courses/public/` 下（`images/`、`scans/`、`demos/`），正文用以 `/` 开头的路径引用，构建时改为相对路径，双击打开的本地网页与线上网页都能找到。`lod check` 检查引用的文件是否存在。
- 单独成段的图片渲染为带图注的 figure（`![图注](/images/x.jpg "出处与许可")`，出处写进图注，不保留 `title` 属性），可点击放大。
- `<Scan src="/scans/x.jpg" title="说明" date="YYYY-MM-DD" />` 渲染为原始手稿入口（缩略图加说明的按钮）。手写推导的识别由 agent 自带的视觉能力完成，不接其他识别工具。
- 点开后由 `app/ImageViewer.jsx` 全屏查看：同一节的所有图片为一组，左右键切换，可切换实际大小，Esc 或点击背景关闭，焦点回到入口。
- `lod image <照片> <目标>` 用 sharp 整理照片：按拍摄方向摆正、长边缩到 2000 像素、转 JPEG、去掉含拍摄地点的元数据。

## 云端会话（手机上的 Claude Code）

- 云端会话只有仓库里的文件，没有本机全局安装的 skill。`lod skill`（`lod init` 与数据仓库的 `npm install` 也会执行）把 skill 复制到数据目录的 `.claude/skills/learn-on-demand/`，随数据仓库提交。用 `npm install <包>` 更新本工具时 npm 不运行数据仓库的 postinstall，副本不会更新，所以 `lod check` 在副本过期（或有 package.json 却缺少副本）时提醒运行 `lod skill`（`lib/skill.mjs`）。
- 手机上发来的照片由 Claude Code 存为文件（通常在 `~/.claude/uploads/` 下），agent 用 `lod image` 存进数据目录。

## 分享与导出

- 节页面与课程首页的顶栏右侧有「分享」按钮与菜单（`app/ShareMenu.jsx`）：复制链接（配置了线上网址时一律给线上网址）、导出为 Markdown（本节，或整门课程按目录合并）、打印或导出为 PDF（仅节页面，调用浏览器打印）。
- 导出的 Markdown 在构建时生成（`lib/export.mjs`）：小标题补编号、去掉固定 ID，站内链接与演示改为线上网址，提示框改为引用块，末尾附参考教材。
- 打印样式在 `app/style.css` 的 `@media print` 中：只保留正文，深色模式下也按浅色打印。网页上新增操作部件时，要把它加进打印时隐藏的列表。

## 界面组件

- 不使用任何浏览器自带外观的组件（下拉框、单选框、复选框、`title` 提示、`alert` 等）。菜单用 `app/Popover.jsx` 的 `Menu`（上下键、Home、End、Esc、点击别处关闭，超出屏幕时自动平移或向上打开），提示用 `data-tip`，由全站唯一的 `TipLayer` 渲染。
- 尺度集中管理：字号、颜色、圆角、阴影、页面宽度只在 `app/style.css` 的 `:root` 中定义，图标尺寸只在 `app/icons.jsx` 的 `ICON_SIZE` 中定义，`test/style.test.mjs` 检查没有写死的值。
- 少用文字按钮：展开、收起、关闭、回放、修订记录、分享等用 `IconButton`（图标加悬停提示），开与关用开关（`.lod-switch`）或复选框，只有真正执行一件事的操作（重试、标为已读、导出、导入）才用带文字的按钮。同一测试检查没有「展开」「关闭」「明细」之类的文字按钮。
- `npm run test:local` 中有一项检查页面上没有 `select`、`title` 提示和系统外观的输入框。

## 界面测试的写法

- 每个面板、弹窗、下拉、抽屉都要测「滚动到中间」「内容超长」「窄屏」三种状态，用脚本取点或量尺寸判断，不能只测打开和关闭。
- 新测试先在旧代码上跑一次，确认会失败，再修。
- 有过渡动画的元素不要在动画进行中测量渲染尺寸：等动画结束，或读样式中设定的目标值。CI 机器较慢，本地能过、CI 失败的测试多半是这个原因。

## 常用命令

- `npm test`：单元测试，不调用 AI。
- `npm run build`：生成示例数据仓库并构建网页（`.cache/fixture-data/dist` 与 `local-site`）。
- `npm run test:local`：构建后用无头浏览器检查网页交互（不操作真实鼠标键盘）。本机优先用 chrome-headless-shell；未安装时退回系统 Edge/Chrome 并给出警告。
- `npm run browser:install`：把 chrome-headless-shell 安装到 puppeteer 的全局缓存。
- `npm run check`：检查示例课程文件是否符合约定。
- `node bin/lod.mjs <命令> --data <目录>`：对任意数据目录运行 `lod`（init / where / outline / scaffold / check / build / dev）。

## 提交

做完并测试通过后自行 commit 并 push 到 `origin/main`。提交前确认没有学习数据、个人信息与密钥。

推送本工具后（只改了说明文档、不影响网页、skill 与 lod 命令时除外），接着更新读者数据仓库中的工具版本（数据目录见全局配置 `~/.config/learn-on-demand/config.json` 的 `data`），否则读者的本地网页与线上网页仍按 `package-lock.json` 中记录的旧版本构建，任何 lod 命令都不会自动拉取新版本：

1. 在数据仓库中新建一个工作树（放在 `.claude/worktrees/` 下），不在主工作树中改动，以免与正在写作的会话冲突。
2. 在工作树中 `npm ci`，再 `npm install learn-on-demand`，使 `package-lock.json` 记录刚推送的提交；`.claude/skills/` 的副本有变化时一并提交。
3. 按数据仓库的顺序「提交 → `pull --rebase` → `lod build` → 推送」，提交说明写「更新 learn-on-demand 至 <提交号>（改动要点）」。
4. 确认主工作树的 `local-site/` 已由 `lod sync` 重新构建（`.cache/lod-built.json` 的 commit 为刚推送的提交）、数据仓库的 CI 成功，然后删除工作树。
