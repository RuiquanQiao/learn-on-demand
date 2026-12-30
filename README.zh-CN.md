<div align="center">

<img src="docs/brand/icon.svg" alt="" width="72">

# 按需学习 · Learn on Demand

**碎片化摄入，系统化存放。**

**在任何地方提问，AI 智能体把回答编进一本越修越好的个人教科书。**

[![CI](https://github.com/RuiquanQiao/learn-on-demand/actions/workflows/ci.yml/badge.svg)](https://github.com/RuiquanQiao/learn-on-demand/actions/workflows/ci.yml)
![Agent Skill](https://img.shields.io/badge/Agent%20Skill-Claude%20Code%20%7C%20skills%20CLI-3b3b8f)
![Languages](https://img.shields.io/badge/interface-English%20%7C%20%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-d0402a)
![Offline](https://img.shields.io/badge/reader-single%20HTML%20file%2C%20works%20offline-2f6b55)

[English](README.md) · 简体中文

<img src="docs/images/zh/section.png" alt="节页面：编号小标题、每个知识点旁的学习状态按钮、右侧本节目录" width="880">

</div>

## 为什么做这个

对话窗口里的回答，问完就沉进聊天记录；教科书能留下来，却不会因为读者没看懂而改写。

「按需学习」由一个 [Agent Skill](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview) 和一个阅读网页组成。在任何项目文件夹里提出概念性问题时，智能体不再充当聊天机器人，而是充当**个人教科书的作者与编辑**：

- 判断问题属于哪门**课程**、哪一**节**。新课程先按权威教材（例如计算机网络课程按 Kurose & Ross）搭好完整大纲。
- 该节已讲过而读者仍未看懂时，**直接修订原文**，使第一次读这一节的读者也能读懂，而不是在末尾追加问答。
- 问题实际属于前置知识时，补写前置知识那一节，并在原处加上链接。
- 读者质疑书中内容有误时，核实后**直接改正原文**，并把这次质疑作为勘误归入它所针对的提问。
- 每次修改都提交到**读者自己的** Git 仓库。阅读网页以 VS Code 的样式标出自上次阅读以来的修订。

全书只为一位读者编写。读者画像（`profile.md`）记录读者的背景与偏好的讲解方式，个性化正是本工具的意义所在。

## 语言

- **可用任何语言提问、写书。** `lod.config.json` 中的 `lang` 记录读者的语言，新课程、提问标题与读者画像都使用它；个别课程可另设语言（课程 `index.md` 中的 `lang`），例如中文读者的英文课程。
- **阅读网页提供简体中文与英文界面**，默认跟随浏览器，可在「阅读设置」中切换；命令行 `lod` 跟随数据仓库或系统的语言。
- 新增界面语言：复制 `app/locales/en.js` 并翻译，在 `app/i18n.js` 中登记；测试会报告缺少的条目。

## 功能

| | |
| --- | --- |
| <img src="docs/images/zh/gallery.png" alt="课程总览" width="420"> | **课程总览。** 每门课程是一张书封，以小方格展示整门课程的大纲：亮色为已学会，中间色为已编写，暗色为尚未编写。「继续学习」卡片始终指向下一处该读的内容。 |
| <img src="docs/images/zh/revisions.png" alt="修订标记" width="420"> | **修订标记。** 从 Git 历史读出以往版本：新增为绿色竖条，修改为斜线竖条，删除的内容以红底显示在原位置。可与上次阅读时的版本对比。 |
| <img src="docs/images/zh/progress.png" alt="学习概况" width="420"> | **知识点与学习进度。** 每个二级小标题是一个带固定 ID 的知识点，可标为学习中、已学会或暂时搁置。「学习概况」页汇总今日、近 30 天与各课程的进度。 |
| <img src="docs/images/zh/mobile-dark.png" alt="手机，深色模式" width="200"> | **手机、深色模式与阅读设置。** 窄屏版式完整可用；可切换配色、字体（思源宋体、思源黑体、霞鹜文楷、Computer Modern）与字号，设置保存在浏览器中。 |

此外：

- **双击即可打开，可离线阅读。** 网页构建为一个 HTML 文件，课程正文、搜索索引与字体按需加载，首次打开只加载课程目录。双击打开的本地版与线上版是同一份构建产物（有私密课程时除外）。
- **私密课程。** 课程标记 `private: true` 后，线上网页中只有它的密文，输入密码后方可阅读。见[私密课程](#私密课程)。
- **LaTeX 风格排版。** 编号小标题、目录点线、三线表、MathJax 公式。
- **帮助理解的图示。** 内联 SVG 示意图、交互演示（`<Demo>`）、注明出处的实物照片，以及**手写推导**的原始手稿（`<Scan>`），均可在全屏查看器中打开。
- **分享与导出。** 复制任一知识点的链接，把一节或整门课程导出为 Markdown，或打印为 PDF。
- **搜索**全部课程的标题与正文（按 `/`）。

## 工作原理

```mermaid
flowchart LR
  Q["提出问题<br/>（任何项目文件夹，<br/>或手机上的 Claude Code）"] --> S["learn-on-demand skill<br/>定位课程与节"]
  S --> A{"需要做什么？"}
  A -->|"已讲过但未看懂"| R["修订原文"]
  A -->|"该节尚未编写"| F["编写该节"]
  A -->|"大纲中没有"| N["新增一节<br/>（或按教材大纲<br/>新建课程）"]
  R & F & N --> C["lod check、lod build<br/>git commit 与 push"]
  C --> P["GitHub Actions<br/>构建并发布到<br/>GitHub Pages"]
  C --> L["local-site/index.html<br/>（双击阅读）"]
```

工具与学习数据分开存放：

- **本仓库**只有工具：skill、阅读网页（`app/`，Vite + React）、构建与检查（`lib/`、`scripts/`）、命令行 `lod`（`bin/lod.mjs`）。
- **学习数据仓库**只有课程、`profile.md` 与 `lod.config.json`，依赖本工具构建网页。

## 快速开始

**1. 安装 skill**（每台电脑一次）：

```bash
npx skills add RuiquanQiao/learn-on-demand -g
```

也可以通过 Claude Code 插件市场安装：

```text
/plugin marketplace add RuiquanQiao/learn-on-demand
/plugin install learn-on-demand@learn-on-demand
```

**2. 新建学习数据仓库：**

```bash
npx --yes github:RuiquanQiao/learn-on-demand init ~/learning --site https://<用户名>.github.io/learning/ --lang zh
cd ~/learning && npm install
```

`init` 会建好 `courses/`、`lod.config.json`、`profile.md` 模板、`package.json`、GitHub Pages 工作流，以及供云端会话使用的 skill 副本，并把该目录登记为默认数据目录：在任何文件夹中提出的问题都会编进这里。

**3. 填写读者画像** `profile.md`：背景、学习目标、偏好的讲解方式。

**4. 发布（可选）。** 把该目录推送到 GitHub，在仓库的 *Settings → Pages* 中把 *Source* 设为 *GitHub Actions*。
- **私有仓库**使用 GitHub Pages 需要 GitHub Pro、Team 或 Enterprise。学生可通过 GitHub Student Developer Pack 免费获得 Pro。
- 即使仓库是私有的，**发布出的网页对任何知道网址的人公开**。`profile.md` 不会发布。涉及个人信息的内容请放进[私密课程](#私密课程)。

**5. 提问。** 在任何项目中向智能体提出概念性问题，例如「VPN 是什么？为什么在家连上它就能访问校园网？」智能体给出简短回答，并附上直达所写或所修订知识点的链接。双击 `local-site/index.html` 即可阅读；推送约一分钟后线上版也会更新。

## 学习数据仓库

```text
learning/
├─ lod.config.json          # { "site": "https://<用户名>.github.io/learning/", "lang": "zh" }
├─ profile.md               # 读者画像：讲到多深、用什么类比
├─ courses/
│  ├─ computer-networks/
│  │  ├─ index.md           # 课程名、主题色、字体、正文语言、参考教材
│  │  └─ security/
│  │     ├─ index.md
│  │     └─ ipsec-vpn.md    # 每节一个文件
│  └─ public/               # images/、scans/、demos/
├─ .github/workflows/pages.yml
└─ local-site/index.html    # 构建产物，双击阅读（不提交）
```

每节是普通的 Markdown，另有少量扩展语法：

```markdown
## 隧道：把一个包装进另一个包 {#tunneling}

每个二级小标题是一个知识点。行末的 ID 永不修改，
因此改标题、移动位置都不会丢失学习进度。

![CPU 晶片](/images/cpu-die.jpg "作者，CC BY-SA 4.0，Wikimedia Commons")

<Demo src="/demos/computer-networks-vpn-tunnel.html" title="每一跳能看到什么" :height="420" />

<Scan src="/scans/linear-algebra-eigen-2026-12-08-1.jpg" title="特征值推导手稿" date="2026-12-08" />

::: tip 面试提示
AH 与 ESP 的区别：ESP 还负责加密。
:::
```

## 私密课程

发布出的网页对任何知道网址的人公开。不宜公开的内容（例如关于自己报税情况的笔记）放进私密课程：

1. 先在学习数据仓库中更新本工具（`npm install learn-on-demand`，并提交 `package-lock.json`）。旧版本不识别此标记，会以明文发布。
2. 在 `.github/workflows/pages.yml` 的构建步骤中传入密码（新建的学习数据仓库已写好）：

   ```yaml
   - run: npx lod build
     env:
       LOD_PRIVATE_PASSWORD: ${{ secrets.LOD_PRIVATE_PASSWORD }}
   ```

3. 在 GitHub 仓库的 *Settings → Secrets and variables → Actions* 中新建名为 `LOD_PRIVATE_PASSWORD` 的 Secret：至少 16 个字符，建议由密码管理器生成。密文任何人都能下载并离线尝试密码，因此长度十分重要。
4. 在课程 `index.md` 的 frontmatter 中写 `private: true`，提交并推送。

保护范围：

- 课程标题、目录、正文、搜索索引、修订记录、提问、文件名、附件，以及字体文件中用到的字，都不出现在公开的文件中；私密内容以 AES-256-GCM 加密，密钥由密码经 PBKDF2-SHA-256 派生（100 万次迭代，每次构建更换盐）。
- 没有密码或密码过短时，发布构建**报错中止**，不会以明文发布。公开内容链接到或提到私密课程时同样中止。
- 网页顶栏的锁形按钮用于输入密码。解锁状态保留到关闭标签页为止，勾选「在此设备上记住」后长期有效；「重新锁定」对所有已打开的标签页生效。
- 本机的 `local-site/` 无需密码即可阅读。

须知：

- **忘记密码后无法找回。** 内容不会丢失，原文仍在学习数据仓库中：设置新的 Secret 并重新运行发布工作流即可。
- 学习数据仓库中保存的是明文，必须设为私有。仓库公开时，构建拒绝发布私密课程。
- 他人能看到网站中存在加密内容，以及密文文件的数量与大小。
- 把公开课程改为私密，无法收回公开期间已被他人或搜索引擎保存的副本。公开的节以往含有不宜公开的内容时，在该节的 frontmatter 中写 `historySince: YYYY-MM-DD`，只发布该日之后的修订记录。
- 学习记录保存在浏览器中，重新锁定后仍保留，其中有课程目录名与知识点 ID，没有正文。

## 命令行

在数据仓库中运行 `npx lod <命令>`，或在任何位置加 `--data <目录>`。

| 命令 | 作用 |
| --- | --- |
| `lod init [目录] [--site <网址>] [--lang <语言>]` | 新建或登记学习数据仓库，并设为默认 |
| `lod where` | 显示数据目录、本地网页与线上网址 |
| `lod outline [课程]` | 列出全部课程，或输出某门课程的完整大纲 |
| `lod scaffold <大纲.yaml>` | 按大纲建立课程骨架，不覆盖已有文件 |
| `lod find <名称> [<别名> ...]` | 查一个概念在全书中讲在哪里、在哪里定义或提到 |
| `lod links <节>` | 列出链接到某一节的各节 |
| `lod check` | 检查 frontmatter、知识点 ID、参考教材、链接与引用的文件 |
| `lod build` | 构建 `dist/`（供发布）与 `local-site/`（供双击打开）；有私密课程时，生成 `dist/` 需要 `LOD_PRIVATE_PASSWORD` |
| `lod image <照片> <目标>` | 摆正照片、缩小尺寸、去掉含拍摄地点的元数据，存入 `courses/public/` |
| `lod skill` | 把 skill 复制进数据仓库，供云端会话使用 |

## 开发

```bash
npm install
npm test                 # 单元测试，不调用 AI
npm run check            # 检查示例课程
npm run build            # 生成带 Git 历史的示例数据仓库并构建网页（.cache/fixture-data）
npm run browser:install  # 安装 chrome-headless-shell（测试时不出现浏览器窗口）
npm run test:local       # 构建后用无头浏览器测试网页
```

测试只使用 `test/fixtures/` 中的示例数据。`scripts/screenshots.mjs` 重新生成本文中的截图。每次推送时 CI 运行全部测试。

本项目遵循的设计约定：

- **读者不需要 localhost。** 阅读的始终是一个文件或一个网址，而不是开发服务器。
- **不使用浏览器自带外观的组件。** 菜单、提示、图片查看器与状态按钮均为自行实现，支持键盘操作，并在窄屏下测试。
- **界面用语正式、书面。** 组件中没有写死的文字，各语言的文案逐项对应。

## 现状

处于早期阶段，作者每天使用。学习进度目前保存在浏览器中，可在「学习概况」页导出与导入；多设备同步在计划中。

尚未选定开源许可证，因此默认保留所有权利。
