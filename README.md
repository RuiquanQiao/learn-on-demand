<div align="center">

<img src="docs/brand/icon.svg" alt="" width="72">

# Learn on Demand

**Learned in fragments, kept as a system.**

**Ask questions anywhere. Your AI agent turns the answers into a personal textbook that keeps getting better.**

[![CI](https://github.com/RuiquanQiao/learn-on-demand/actions/workflows/ci.yml/badge.svg)](https://github.com/RuiquanQiao/learn-on-demand/actions/workflows/ci.yml)
![Agent Skill](https://img.shields.io/badge/Agent%20Skill-Claude%20Code%20%7C%20skills%20CLI-3b3b8f)
![Languages](https://img.shields.io/badge/interface-English%20%7C%20%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-d0402a)
![Offline](https://img.shields.io/badge/reader-single%20HTML%20file%2C%20works%20offline-2f6b55)

English · [简体中文](README.zh-CN.md)

<img src="docs/images/section.png" alt="A section page: numbered headings, a learning-status button beside each knowledge point, and the section outline on the right" width="880">

</div>

## Why

Answers in a chat window disappear into the scrollback. Textbooks stay, but they never adapt to what you didn't understand.

Learn on Demand is an [Agent Skill](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview) plus a reader website. When you ask a conceptual question, in any project folder, the agent acts as **the author and editor of your own textbook** instead of a chatbot:

- It finds which **course** and **section** the question belongs to. New courses start from the full outline of an authoritative textbook, such as Kurose & Ross for computer networks.
- If the section already covers it and you still didn't get it, the agent **rewrites that passage** so a first-time reader would understand. It does not append a Q&A at the bottom.
- If the question is really about a prerequisite, the agent writes the prerequisite section and links to it.
- If you point out a mistake in the book, the agent verifies it, **corrects the text itself**, and files your remark as an erratum under the question it belongs to.
- It commits every change to *your* Git repository. The reader website shows what changed since you last read, in VS Code style.

The book is written for one reader: you. A reader profile records your background and how you like things explained. That personalisation is the whole point.

## Languages

- **You can ask, and have your book written, in any language.** `lang` in `lod.config.json` records your language. The agent uses it for new courses, question titles and your profile. A single course can use another language (`lang` in its `index.md`), for example an English course for a reader whose first language is Chinese.
- **The reader interface is available in English and Simplified Chinese.** It follows your browser and can be changed in the reading settings. The `lod` command line follows your data repository or your system.
- To add an interface language, copy `app/locales/en.js`, translate it, and add it to `app/i18n.js`. A test reports every missing entry.

## Features

| | |
| --- | --- |
| <img src="docs/images/gallery.png" alt="Course wall" width="420"> | **Course wall.** Each course is a book cover with its whole outline as a small map. Bright cells are learned, mid cells are written, dim cells are not written yet. A *Continue* card always points to the next thing to read. |
| <img src="docs/images/revisions.png" alt="Revision marks" width="420"> | **Revision marks.** Earlier versions are read from Git history. Additions get a green bar, modifications a hatched bar, and deletions are shown in red in place. You can compare against the version you last read. |
| <img src="docs/images/progress.png" alt="Learning overview" width="420"> | **Knowledge points and progress.** Every second-level heading is a knowledge point with a stable ID. Mark it *learning*, *learned* or *set aside*. The overview page shows today, the last 30 days and per-course progress. |
| <img src="docs/images/mobile-dark.png" alt="Phone, dark mode" width="200"> | **Phones, dark mode, reading settings.** The layout works on narrow screens. You can switch colour schemes, typefaces (Source Han Sans/Serif, LXGW WenKai, Computer Modern) and font size. Settings are kept in the browser. |

Also:

- **Double-click to open, works offline.** The site builds to one HTML file; course text, the search index and fonts load on demand, so the first load is only the course list. The copy you double-click on your computer and the copy published online are byte-for-byte the same (unless you have private courses).
- **Private courses.** Mark a course `private: true` and the published site contains only ciphertext for it, readable after you enter the password. See [Private courses](#private-courses).
- **LaTeX-style typesetting.** Numbered headings, dotted-leader tables of contents, booktabs tables and MathJax formulas.
- **Figures that teach.** Inline SVG diagrams, interactive demos (`<Demo>`), photos of the real thing with credits, and scans of your **handwritten derivations** (`<Scan>`). The scans open in a full-screen viewer.
- **Share and export.** Copy a link to any knowledge point, export a section or a whole course as Markdown, or print to PDF.
- **Search** the titles and text of every course (press `/`).

## How it works

```mermaid
flowchart LR
  Q["You ask a question<br/>(any project folder,<br/>or Claude Code on your phone)"] --> S["learn-on-demand skill<br/>finds course and section"]
  S --> A{"What is needed?"}
  A -->|"covered but unclear"| R["Revise the passage"]
  A -->|"section not written"| F["Write the section"]
  A -->|"not in the outline"| N["Add a section<br/>(or a new course from<br/>a textbook outline)"]
  R & F & N --> C["lod check, lod build<br/>git commit and push"]
  C --> P["GitHub Actions<br/>builds and publishes<br/>to GitHub Pages"]
  C --> L["local-site/index.html<br/>(double-click to read)"]
```

The product and your learning data are kept apart:

- **This repository** holds the tool: the skill, the reader website (`app/`, Vite + React), the build and checks (`lib/`, `scripts/`), and the `lod` command line (`bin/lod.mjs`).
- **Your data repository** holds only your courses, `profile.md` and `lod.config.json`. It depends on this package to build the website.

## Quick start

**1. Install the skill**, once per machine:

```bash
npx skills add RuiquanQiao/learn-on-demand -g
```

You can also use the Claude Code plugin marketplace:

```text
/plugin marketplace add RuiquanQiao/learn-on-demand
/plugin install learn-on-demand@learn-on-demand
```

**2. Create your data repository:**

```bash
npx --yes github:RuiquanQiao/learn-on-demand init ~/learning --site https://<your-name>.github.io/learning/ --lang en
cd ~/learning && npm install
```

`init` creates `courses/`, `lod.config.json`, a `profile.md` template, `package.json`, a GitHub Pages workflow, and a copy of the skill for cloud sessions. It also registers the folder as your default, so questions asked from any folder end up here.

**3. Describe yourself** in `profile.md`: your background, your goals, and how you like things explained.

**4. Publish (optional).** Push the folder to GitHub, then in the repository open *Settings → Pages* and set *Source* to *GitHub Actions*.
- GitHub Pages for a **private** repository needs GitHub Pro, Team or Enterprise. Pro is free for students through the GitHub Student Developer Pack.
- The **published site is public** to anyone who has the URL, even when the repository is private. `profile.md` is not published. For personal content, use a [private course](#private-courses).

**5. Ask.** In any project, ask your agent a conceptual question, for example *"What is a VPN, and how does it let me reach the campus network from home?"* The agent replies with a short answer and links straight to the knowledge point it wrote or revised. Read it by double-clicking `local-site/index.html`, or online about a minute after the push.

## Your data repository

```text
learning/
├─ lod.config.json          # { "site": "https://<you>.github.io/learning/", "lang": "en" }
├─ profile.md               # reader profile: how deep, which analogies
├─ courses/
│  ├─ computer-networks/
│  │  ├─ index.md           # title, theme colour, typeface, language, sources
│  │  └─ security/
│  │     ├─ index.md
│  │     └─ ipsec-vpn.md    # one file per section
│  └─ public/               # images/, scans/, demos/
├─ .github/workflows/pages.yml
└─ local-site/index.html    # built, double-click to read (git-ignored)
```

A section is plain Markdown with a little extra syntax:

```markdown
## Tunnelling: one packet inside another {#tunneling}

Each second-level heading is a knowledge point. The ID after it never changes,
so your progress survives renames and moves.

![A CPU die](/images/cpu-die.jpg "Author, CC BY-SA 4.0, Wikimedia Commons")

<Demo src="/demos/computer-networks-vpn-tunnel.html" title="What each hop can see" :height="420" />

<Scan src="/scans/linear-algebra-eigen-2026-12-08-1.jpg" title="My derivation" date="2026-12-08" />

::: tip Interview note
AH vs ESP: ESP also encrypts.
:::
```

## Private courses

The published site is open to anyone who has the URL. Content that should not be, such as notes about your own tax return, goes into a private course:

1. Update the tool in your data repository first (`npm install learn-on-demand`, then commit `package-lock.json`). Older versions ignore the mark and publish the course in plain text.
2. In `.github/workflows/pages.yml`, pass the password to the build step (new data repositories already do):

   ```yaml
   - run: npx lod build
     env:
       LOD_PRIVATE_PASSWORD: ${{ secrets.LOD_PRIVATE_PASSWORD }}
   ```

3. On GitHub, open *Settings → Secrets and variables → Actions* and create the secret `LOD_PRIVATE_PASSWORD`: at least 16 characters, ideally from a password manager. Anyone can download the ciphertext and try passwords offline, so length matters.
4. Add `private: true` to the frontmatter of the course's `index.md`, commit and push.

What it does:

- Titles, contents, text, search index, revision marks, questions, file names, attachments and even the characters in the font files are kept out of the public files. The rest is encrypted with AES-256-GCM; the key is derived from the password with PBKDF2-SHA-256 (1,000,000 iterations, a new salt for each build).
- Without a password, or with one that is too short, the publishing build **stops with an error**. It never publishes in plain text. It also stops when public content links to or names a private course.
- On the site, the lock button in the top bar opens the password dialog. The unlock lasts until the tab is closed, or longer with *Remember on this device*. *Lock again* locks all open tabs.
- `local-site/` on your computer stays readable without a password.

What it does not do:

- **A forgotten password cannot be recovered.** Nothing is lost, because the source is in your repository: set a new secret and run the workflow again.
- The data repository holds the plain text, so it must be private. The build refuses to publish private courses from a public repository.
- The number and size of the encrypted files are visible, and so is the fact that there is private content.
- Making a public course private does not take back copies made while it was public. If a public section used to contain private information, add `historySince: YYYY-MM-DD` to its frontmatter to publish only revisions made after that day.
- Learning progress is kept in the browser and stays there after locking. It contains course names and knowledge-point IDs, not text.

## Command line

Run inside your data repository with `npx lod <command>`, or anywhere with `--data <dir>`.

| Command | What it does |
| --- | --- |
| `lod init [dir] [--site <url>] [--lang <tag>]` | Create or register a data repository and make it the default |
| `lod where` | Show the data directory, the local page and the online URL |
| `lod outline [course]` | List courses, or print one course's full outline |
| `lod scaffold <outline.yaml>` | Create a course skeleton from an outline, without overwriting anything |
| `lod find <name> [<alias> ...]` | Find where the book explains, defines or mentions a concept |
| `lod links <section>` | List the sections that link to a section |
| `lod check` | Check frontmatter, knowledge-point IDs, references, links and referenced files |
| `lod build` | Build `dist/` (for publishing) and `local-site/` (for double-clicking). With private courses, `dist/` needs `LOD_PRIVATE_PASSWORD` |
| `lod image <photo> <target>` | Straighten, resize and strip location metadata from a photo, then save it under `courses/public/` |
| `lod skill` | Copy the skill into the data repository so cloud sessions can use it |

## Development

```bash
npm install
npm test                 # unit tests, no AI calls
npm run check            # check the example courses
npm run build            # build the example site with Git history into .cache/fixture-data
npm run browser:install  # install chrome-headless-shell (no visible browser windows)
npm run test:local       # build, then test the site in a headless browser
```

Tests use only the example data in `test/fixtures/`. `scripts/screenshots.mjs` regenerates the images in this README. CI runs every test on each push.

Design rules this project follows:

- **No localhost for readers.** What you read is a file or a URL, never a dev server.
- **No browser-native widgets.** Menus, tooltips, the image viewer and status controls are custom, keyboard accessible, and tested at narrow widths.
- **Formal, written interface text.** No text is hard-coded in components; every language file has the same entries.

## Status

Early and used daily by its author. Learning progress is stored in the browser for now; you can export and import it from the overview page. Sync across devices is planned.

No license has been chosen yet, so all rights are reserved by default.
