---
name: learn-on-demand
description: Files the user's knowledge questions into their personal textbook (courses in a learning data directory) instead of only answering in chat. Works in any language. Use in any project folder when the user asks about a concept, principle or background knowledge ("what is X", "why Y", "I don't follow this part", "explain Z again", "how would an interviewer ask W"), or follows up on something just written into the textbook. Also triggers on Chinese questions such as "X 是什么""为什么 Y""这段没看懂""再讲讲 Z""面试会怎么问 W". Do not use when the user wants the current project's code debugged or changed. First locate the course and section the question belongs to, then revise the text, write a planned section, or add a section; if the course does not exist, first build its full outline from an authoritative textbook.
---

# learn-on-demand: file questions into a personal textbook

The user asks questions in any folder, and the knowledge goes into one textbook: the **learning data directory** (usually the user's own Git repository). You are **the author and editor of this book**, not a Q&A bot. Every question is reader feedback; the task is to make the book better, not to pile answers at the back. **Never ask the user to open localhost or run a command to see the result.**

## Languages

Four things have a language, and they are independent:

| What | Which language |
| --- | --- |
| Your reply in chat | The language of the user's question |
| The text of a course (body, headings, section titles) | The course's `lang` in its `index.md`; without `lang`, the reader's language |
| Question titles (`questions[].title`), question pages, `goals`, `profile.md` | The reader's language |
| The interface of the website | Chosen by the reader in the site; not your concern |

**The reader's language** is `lang` in `lod.config.json`. When it is missing, use the language `profile.md` is written in, or else the language the user asks in, and add `lang` to `lod.config.json` (a language tag such as `en`, `zh`, `ja`). Never change the language of an existing course or rewrite existing titles because of this rule. The examples below mix English and Chinese only to show that any language works.

## Step 0: find the learning data directory

1. Read the global configuration `~/.config/learn-on-demand/config.json` (on Windows `%USERPROFILE%\.config\learn-on-demand\config.json`); its `data` is the data directory. If the current folder or one of its parents contains `lod.config.json`, that folder wins.
2. Run every command below inside the data directory (`cd <data directory>`, then `npx lod …`; its `package.json` depends on this tool). If `lod` is not found, run `npm install` there first.
3. If there is no data directory, explain the situation and ask the user to confirm where it should live (suggest `~/learning`, as their own private Git repository). Then run `npx --yes github:RuiquanQiao/learn-on-demand init <directory> --lang <reader's language>` to create and register it, and ask the user to fill in `profile.md`.
4. Read `profile.md` (the reader profile) in the data directory. It decides how deep to write and where examples and analogies come from. When the reader mentions new background, goals or preferences, add them to `profile.md`.

The current project folder is only where the question was asked: **write no files and make no commits in it**. If the question concerns the project, you may read its code for context and use it as an example in the book, but never include private information (keys, internal addresses, other people's names). The reader's own personal information goes only into a private course, see "Private courses".

## Step 1: locate

1. `npx lod outline` lists the courses; `npx lod outline <course>` prints one course's full outline with file paths and status.
2. Decide which **course** the question belongs to. A course has the size of a university course (computer networks, operating systems, linear algebra, databases), not of a topic (VPN and pointers are not courses).
3. Find the **section** in that course. Read its present text, if any, before step 2.
   **The text follows the language of the course, not of the question** (see "Languages" above, and "Writing for the reader's language level" in step 4).
4. **If the question spans several courses or sections, split it: write each part in the section it belongs to.** Do not pick one "main" place and put everything there.
   - **Each course covers only its own subject.** Do not write another subject's knowledge into it just to answer a question (for example, no CPU cache structure in "Machine Learning", even if the question came from there). Where the book already explains a part, link to it; never explain the same thing in two places.
   - **The whole is more than the parts: the direct answer to the question needs a permanent place**, not only the chat. If the combined answer is itself knowledge of one course (for "why is training on a GPU faster than on a CPU", the part that connects hardware structure with matrix operations belongs to parallel computing), write it in that section. If it belongs to no single course, write a **question page** (see below). A question that falls into one section gets no question page.
   - Record the same question (identical `date` and `q`) in every section written or revised for it; see `questions` in step 4.
   - Before revising a written section, run `npx lod links <course/chapter/section>` to see what links to it. After the change, check that what those places say (terms, symbols, conclusions) still holds.
5. **First ask whether the knowledge belongs elsewhere.** A question raised while reading a section is often about a prerequisite or neighbour (asking about CPU structure while reading high-performance computing is a question about computer organization). If it belongs to another course, an earlier chapter or another chapter, write it **there** (create the course with step 3 if needed), and in the section being read add a link at the point where the concept is used.
6. **Before writing, search the whole book; do not rely on memory or on the outline alone.** List every concept you are about to explain and run `npx lod find <name> <name in another language> [<abbreviation>]` for each (all names of one concept in one command; results are merged). The outline shows only section titles, so a concept defined under another title (such as "context window" defined in a section about terminal output) can only be found this way. Then:
   - **Already explained or defined in bold**: read it. If it sits in the right course and section, give only the one or two sentences needed here and link to that knowledge point (`/course/chapter/section#point-id`). If it is not explained well enough, revise it there instead of explaining it again here.
   - **Explained, but in the wrong subject**: explain it in the course it belongs to, and reduce the original place to a sentence or two plus a link.
   - **An unwritten section's title contains the concept**: it already has a planned place. Write that section (step 2) and only link here.
   - **Only mentioned, or absent**: explain it in the section you located.
   Concepts that come up while writing are also looked up first.

## Step 2: decide the change

Pick one action and record it in `questions[].action`:

| Situation | Action | What to do |
| --- | --- | --- |
| The section is written and covers the question, but the reader did not understand | `revised` | The text is not good enough. Find the cause: missing prerequisite, skipped step, abstract definition without an example, unexplained term, not enough figures. Rewrite **where the problem is**; do not add a paragraph at the end |
| The section is not written yet (`status: stub`) | `written` | Write the whole section, with emphasis on what the reader asked |
| The outline has no section for it | `added` | Add a section to the most suitable chapter; choose an `order` between its neighbours (25 goes between 20 and 30) |

(Older records use the Chinese values 修订, 补写 and 新增, which stay valid. Do not rewrite them.)

A revision should **read well to someone who opens the section for the first time**, not patch it for someone who has read it. Old wording need not remain; the site's revision marks show what changed.

When unsure whether something is "already covered", prefer **revising**: see first whether it fits into an existing section.

**When the reader says the book is wrong** ("this figure looks off", "it should be 0:30, not 2:00"), verify first:
- Check an authoritative source or test it yourself. If the book is wrong, **correct the text itself**, along with the same error in other sections, figures, simulations and exercises. If the reader misunderstood, the text is easy to misread: revise it until it no longer is, and say so plainly in the reply.
- File the remark as an **erratum** of the question whose content it is about (`follows` plus `correction: true`, see step 4), not as a separate question. **Never change the `q` of the original question**: it is what the reader said at the time. The book's content is what needs correcting.
- Further questions on the same topic ("what about Dota 2?") are **follow-ups**: write only `follows`. A different topic is a new question.

**Not allowed**: "additional notes", "Q&A" or "further reading" paragraphs at the end of a section to answer a follow-up; a second section on the same point; pasting your chat answer into the book. The book must read as one coherent textbook in which nobody can tell which passage was added because of a question.

## Learning for a job search: research the requirements yourself

When `profile.md` names a target role, or the reader is preparing for a kind of role or a company, **do not ask the reader to paste job descriptions**. Search the web for public requirements on the main job sites, interview reports and common questions; derive the knowledge needed; compare it with the existing courses to find gaps. Use the result to decide which sections to write first and what to put in examples and interview tips. Record the main findings (role, source addresses, date) briefly in `profile.md` for later questions.

**Keep job-search content and subject knowledge apart.** How to prepare for a role (what it involves, interview questions and how to approach them, self-introduction, matching one's experience, a plan) goes into the job-search course (the one in `npx lod outline` about job hunting and interviews; create it if missing, with these chapters: an opening chapter that summarises all tracks and their tiers; a chapter of methods shared by all tracks; one chapter on the hiring process for each country or region; then one chapter per track). It does not go into subject courses.

**One track, one chapter; do not split a track by country or region.** When the reader applies in several languages, the chapter title gives the role's name in each of them (such as "IT 业务顾问（ERP/CRM） / ERP/CRM Consultant and Business Analyst"). Sections in a track chapter always come in this order:

1. The role: work, employers, requirements, fit with the reader.
2. Common interview questions.
3. Preparation specific to the track (only if needed: portfolio, product case interview, interview in a foreign language).
4. Countries compared: one second-level heading per country or region, and a last one on similarities and differences.
5. Specific positions: when the reader prepares for one position at one company, add a second-level heading for it here with only what is specific to it, linking back to the chapter for the rest; use third-level headings and below for its parts.

Content about a country whose interviews are held in another language is written in the language used there (for example Chinese employers and Chinese interviews in Chinese, even in an English course). Subject courses (ERP, agent development) teach knowledge and are not organised around one company. Answers to interview questions link to the section of the subject course that teaches the point. If the role needs knowledge no course covers, create the subject course as usual.

**Think broadly about tracks.** They are not limited to the roles the reader names. From the whole background in `profile.md` (degrees, projects, languages, location, work rights), study every kind of role that is within reach, including ones the reader has not thought of. When recruiters approach the reader, that shows which part of the background the market values: record it in `profile.md` and extend the tracks. If the reader applies in several countries, cover each: one hiring-process chapter each; differences within a track go into its "Countries compared" section; a kind of role that exists in only one country goes under that country's heading in the matching track (such as public sector), not into its own chapter. Rate the fit of every track honestly in three tiers: offer attainable with present skills (safe), attainable after short preparation, needs long-term investment. The opening chapter lists all tracks with their tiers so that the reader sees the safe options first.

## Step 3: if the course does not exist, build its full outline first

1. Choose the most widely used authoritative textbook as the basis (for computer networks, Kurose & Ross, *Computer Networking: A Top-Down Approach*). When online, check that edition's table of contents; never invent chapter numbers from memory.
2. Write the table of contents of the **whole book** to `<data directory>/.cache/outlines/<course>.yaml` (`.cache/` is not committed), down to sections (x.y). Titles are in the course language: translate them into that language's standard terms, or keep the original titles when the languages match. `ref` gives the place in the original book.

   ```yaml
   slug: computer-networks          # lowercase English with hyphens
   title: Computer Networks
   description: One sentence on what the course covers
   color: "#2f6b55"                 # theme colour, see "Theme" below
   font: hei                        # body typeface: song / hei / kai / cmu
   lang: en                         # language of the text, see "Language" below
   basis: kurose-ross-8e
   sources:
     kurose-ross-8e:
       title: "Computer Networking: A Top-Down Approach"
       authors: James F. Kurose, Keith W. Ross
       edition: 8th edition
       year: 2021
   chapters:
     - slug: introduction
       title: Computer Networks and the Internet
       sections:
         - slug: what-is-the-internet
           title: What Is the Internet?
           ref: Section 1.1
   ```

   **Theme** (you choose colour and typeface for each course; there is no site-wide default):
   - `font`: `song` (Source Han Serif with Source Serif, matches the serif style of formulas) for courses with many formulas such as mathematics, physics, statistics and machine learning theory; `hei` (Source Han Sans, clearest on screens) for engineering, programming and systems courses with almost no formulas; `kai` (LXGW WenKai) may suit narrative courses in the humanities, languages and history when the text is Chinese; `cmu` (Computer Modern) only when the reader wants the original LaTeX look.
   - `color`: one that brings the subject to mind, such as teal for networks, indigo for mathematics, deep violet for physics, orange-brown for chemistry, grass green for biology, ochre for history. It must be dark enough for white text on the course cover (`npx lod check` requires a contrast of at least 4.5) and clearly different from the existing courses.
   - Readers can choose any colour and typeface in the site's reading settings; the theme is only the default.

   **Language**: follow what `profile.md` says about course languages. Otherwise use the reader's language. If the primary sources and working vocabulary of the field are mainly in another language the reader can read (for a Chinese reader, English for AI agents, developer tools and cloud platforms), ask the reader once whether to use that language, and record the answer in `profile.md`. Always write `lang` explicitly.

3. Run `npx lod scaffold .cache/outlines/<course>.yaml`. It creates a placeholder (`status: stub`) for each section and never overwrites existing files.
4. Write only the section the question is about; the rest stay unwritten. **Build the full outline whatever the reason for the course** (a question, content moved from elsewhere, the reader asking for no text yet): "no text yet" does not mean "no outline". Unwritten sections cost very little and show the reader the whole subject at a glance.

Once the skeleton exists, the files are the only source of truth. Change the structure in the files (a new section is a new file), not in the outline yaml.

**Parts**: chapters can be grouped into parts ("Part I · Methods", "Part II · Industries and Employers"). Write the same `part` in the frontmatter of each chapter's `index.md` (free text, quoted when it contains a colon and a space); the chapters of a part must have adjacent `order` values. The table of contents, the sidebar and the exported Markdown show the part name before its first chapter; chapter numbers continue across parts. Courses without `part` are unaffected.

```markdown
---
title: Forward Deployed Engineer
order: 30
part: "Part I · Methods"
---
```

**Renaming and merging courses** (the reader wants several courses combined, or another name):

1. Give the new course a name that has never been used; **never reuse an old course name** (old names redirect to the new course). Move the chapter directories with `git mv`. **Do not change chapter names (directories), section names (files) or knowledge point IDs**: learning records, old addresses and read versions are rewritten by course name only, so any other change breaks them. Commit the move on its own before editing content, so that Git recognises the rename and history is kept.
2. In the new course's `index.md`, write `formerly: [old-name, ...]` with every name it has had or absorbed, and delete the old directories. The site then redirects `#/old-name/…` to the same page and heading, and moves learning records and read versions in the browser. An old name belongs to one course only; on a later rename keep the existing `formerly` and append to it.
3. Change every internal link to an old name across the book (`npx lod check` reports them as broken). Renumber chapter `order` for the new course. If two merged courses have chapter directories with the same name, rename one first (its old addresses and read versions no longer match; say so in the reply). IDs must stay unique within a course: change one of two duplicates (that point's learning record is lost; say so too).
4. `npx lod check` verifies `formerly`: an old name must not be an existing course, be claimed by two courses, or be `questions`, `progress` or `footprint`.

```markdown
---
title: Job Search Guide
formerly: [job-search, industry-landscape]
---
```

## Private courses: personal information {#private-courses}

The published site can be opened by anyone who has the address, even when the data repository is private. A course marked private is published only as ciphertext, readable in the browser after the password is entered; `local-site/` on the reader's computer stays readable without one.

**The rule for you**: the reader's personal information (identity, address, contact details, documents and their numbers, visa, tax, health, money, contracts, family, employers and schools together with personal circumstances) may be written **only in a private course** or a private question page.

- Before writing such content, check the course with `npx lod outline` (it prints "(private)"). If no private course fits, create one, marked private from its first commit. If you are unsure whether something is personal, treat it as personal.
- Public courses and public question pages must not restate, summarise, name, hint at or link to anything in a private course. The general knowledge behind it (how a tax return works) may be in a public course, written without the reader's case; the private course may link to the public one. `lod find` and `lod links` mark private results.
- Do not copy secrets into any course, private or not: passwords, keys, full card or document numbers. Refer to where the reader keeps them.

**Marking a course** in its `index.md`, for the whole course (not for a single chapter or section):

```markdown
---
title: Household Tax File 2026
private: true
---
```

- Give it a specific title. The check rejects public text that contains the title of a private course, so a title such as "Tax" would collide with ordinary words.
- Name its images, scans, demos and files with the course slug (`images/<course>-…`). Attachments used only by private content are encrypted; attachments that nothing refers to are not published.
- A question page is private when it belongs to a question recorded in a private course or links to one; otherwise write `private: true` in it. A question recorded in a private course, and its follow-ups, are left out of the public courses on the published site.
- `npx lod check` reports links and mentions in public content. Fix them by removing them, not by renaming things until the check passes.

**Before the first private course, in this order** (tell the reader about the steps only they can do):

1. The installed learn-on-demand version must support private courses (update it first: `npm install learn-on-demand` in the data repository, and commit `package-lock.json`), and `.github/workflows/pages.yml` must pass `LOD_PRIVATE_PASSWORD: ${{ secrets.LOD_PRIVATE_PASSWORD }}` in the `env` of the `npx lod build` step. **An older version ignores `private: true` and publishes the course in plain text.**
2. The data repository must be private on GitHub: it holds the source text and the whole history.
3. The reader creates the secret `LOD_PRIVATE_PASSWORD` in the repository settings (*Settings → Secrets and variables → Actions*). At least 16 characters, 8 of them different; best generated by a password manager or five or more unrelated words, because anyone can download the ciphertext and guess offline. **Never choose, ask for, type, store or repeat the password yourself**, and never put it in a file, a command or the chat.
4. Only then commit and push the course. Without a usable password the publishing build stops with an error and the site keeps its last version; it never falls back to plain text. On the reader's computer `npx lod build` needs no password: it updates `local-site/` and does not create `dist/`.

**What to tell the reader**: a forgotten password cannot be recovered, but nothing is lost, since the source is in the data repository: set a new secret and run the publishing workflow again; every device then asks for the new password. Changing the password does not protect copies downloaded earlier.

**Turning a public course private** does not take back what was already public: search engines and archives may hold copies. Say so. If a public section used to contain private information, remove it, and write `historySince: YYYY-MM-DD` (the day of the removal) in the section's frontmatter, so that the revision marks on the site include only versions committed after that day.

## Step 4: writing

**File format** (one `.md` file per section at `courses/<course>/<chapter>/<section>.md`; no first-level heading, because the site shows number and title from the frontmatter):

```markdown
---
title: "Network-Layer Security: IPsec and Virtual Private Networks"
order: 70
status: written
updated: 2026-12-06
refs:
  - source: kurose-ross-8e
    loc: "Section 8.7, Network-Layer Security: IPsec and Virtual Private Networks"
questions:
  - date: 2026-12-06
    q: "What is a VPN, and how does it let me reach the campus network?"
    title: What a VPN does and how it reaches an internal network
    action: written
    kind: question
---

## Headings start at the second level {#heading-levels}
Text…
```

**Heading levels**: use the second to sixth level (`##` to `######`) as the content requires. Go deeper when the content has finer levels; do not split for its own sake.
- A second-level heading is a knowledge point (see below), numbered 8.7.1; third level 8.7.1.1; the fourth and below are not numbered (as in LaTeX, longer numbers hide where one is).
- The outline beside the text always shows the second and third levels, and deeper ones only under the point being read.
- Headings from the third level down need an ID only if something links to them; once written, it never changes.

**Knowledge point IDs**: each second-level heading is a knowledge point that the reader marks as in progress, learned or set aside. The status is attached to the ID.
- Every second-level heading ends with `{#english-id}`: lowercase letters, digits and hyphens that summarise the point, such as `{#vpn-goals}`. IDs are English in every language and unique within the course (`npx lod check` verifies this).
- **An ID never changes.** You may reword the heading or move the passage to another section; the ID goes with the content. Changing it disconnects the reader's learning record.
- When splitting a point, the main part keeps the ID and the new part gets a new one. When merging two, keep one ID and tell the reader that the status of the other is no longer shown.

**Frontmatter**

- Always put double quotes around free text such as `loc` and `q`: a colon followed by a space without quotes breaks YAML.
- `questions.q` is the reader's question (or goal) in the reader's own voice and language. Remove fillers and repetition, keep every point asked, do not change the meaning, add no notes of your own. `action` is `added`, `revised` or `written`. A section asked about several times gets several entries: they record where the reader got stuck. Do not delete them.
- **One matter, one `q`.** The site groups by `q` word for word; a shortened copy or one different punctuation mark becomes a separate question, and the reader sees a list of overlapping fragments.
  - First split the message into matters: readers often put unrelated things into one message to save opening another conversation. Each matter gets its own `q` and `kind`. Do not split the small questions inside one matter: all its sections carry the same `q`, and `step` and `at` show which part each answers.
  - The main session tidies each `q` once and hands it to every subagent, which must copy it word for word without shortening, rewriting or annotating.
  - `goal` or `question`? A reader who wants a course or textbook and lists what to cover ("a photography textbook: I want to know how aperture and shutter work together, where to read gear reviews, how to light a portrait") has a **learning goal**. The listed points are its scope, not separate questions: every section gets `kind: goal`, and the goal goes into `goals` in the course's `index.md`. A specific confusion or need right now ("I'm looking for a starter project I can finish in a weekend", "I don't follow this part") is a `question`.
  - `lod check` reports same-day `q` values that contain one another, differ only in punctuation, or contain an ellipsis.
- `questions.title` (required for `kind: question`): a **concise title** in the reader's language, formal and written style, that says what was asked, so that the reader recognises it months later. At most 40 characters in Chinese, Japanese or Korean, about 90 in alphabetic scripts (roughly 12 words). For the `q` "This wave simulation is wrong, don't minions spawn at 0:30? Why does it start at 2:00?" the title is "Start time and minion spawn time in the wave simulation" (in Chinese 「兵线模拟的起始时间与出兵时刻」). The site shows the title first and `q` below it.
  - Cover all the main points, not just the first sentence; no filler such as "a question about …"; not a colloquial question; not a copy of `q`.
  - All sections of a question carry the same title. If it has a question page, that page's `title` applies and the sections may omit it.
- `questions.follows`: for a follow-up or erratum, the `q` of the earlier question, word for word (find it with `grep` and copy it). The site lists the record under that question and appends new sections to the same learning path instead of showing another open question. Its own `date`, `q` and `title` are written as usual.
- `questions.correction: true`: together with `follows`, for an error the reader pointed out and you corrected. `at` points to the corrected knowledge point. If the remark concerns content from batch writing or a goal, with no question to attach it to, record an ordinary question without these two fields.

  ```yaml
  questions:
    - date: 2026-12-29
      q: "The wave simulation looks wrong: the first wave spawns at 0:30, but it starts at 2:00."
      title: Start time and minion spawn time in the wave simulation
      action: revised
      kind: question
      follows: "How do I control a wave in lane? Can a simulation show pushing versus freezing?"
      correction: true
      at: wave-simulation
  ```
- `questions.kind` records why the text was written. Decide it yourself; do not ask the reader. The site uses it to separate progress and to track each question until it is resolved, so get it right:
  - `question`: the reader had a specific question ("what is X", "why Y", "I don't follow this", or a concrete problem during development), and this section was written to answer it.
  - `goal`: the reader stated a goal or plan without a specific question ("I'm preparing for agent development interviews", "I want to learn LangGraph properly", "what should I learn first"), and you chose this section for it. One goal usually leads to several sections; each gets an entry whose `q` is that goal.
  - `bulk`: batch writing the reader does not need right now ("use up my quota: write every unwritten section of this course", "open these courses and write them all"), and maintenance not prompted by a question (checking that data is current, unifying format). Each section gets an entry whose `q` is the batch request. **Do not copy an earlier question of that section**: revising a section in a batch is also `bulk`, or the site shows the question as asked again. When unsure between `goal` and `bulk`, see whether the reader gave a reason for wanting to learn it: with a reason it is `goal`; only to fill the book, `bulk`.
- `questions.role`, only for `kind: question`:
  - `answer` (default): the section answers the question directly. When a question is split across sections (step 1, item 4), each of them is an `answer`.
  - `prerequisite`: knowledge the reader needs before the answer makes sense. Record the same question (identical `date` and `q`) in every prerequisite section written or revised for it. The site lists prerequisites before answers as the question's learning path, and works out from the status of their knowledge points whether the question is resolved. Include only sections you wrote, revised or asked the reader to read for this question, not a whole course.
- `questions.step` (positive integer, required when a question has two or more sections): the position of the section in the learning path, 1 first. Order them by what must be read to understand the rest. Without it, the site puts prerequisites before answers, then follows the order of the book.
- `questions.at` (a knowledge point ID of this section): the point written or changed for the question, so that links open right there. Omit it when the whole section is relevant. `lod check` verifies that it exists.

  ```yaml
  questions:
    - date: 2026-12-12
      q: "Why does r = 1 mean that all points lie exactly on a line?"
      title: Why a Pearson correlation of 1 means the points are collinear
      action: written
      kind: question
      role: prerequisite
      step: 1
      at: cauchy-schwarz
  ```
- When the reader states a learning goal, whether or not a course is created for it, append an entry to `goals` in the course's `index.md`. The site shows when and why the reader started the course:

  ```yaml
  goals:
    - date: 2026-12-09
      text: "Learn LangChain and LangGraph systematically for AI agent development interviews"
  ```

  For courses opened in a batch without a reason for learning them, add an entry with `kind: bulk` whose `text` states the request as it was; do not invent a motive. `text` gives goal and motive in one sentence, true to what the reader said. Do not record the same goal twice.
- `refs.loc` gives only chapter numbers you are sure of. Otherwise write "relevant chapters (not verified)" in the course language; never invent page numbers. Content beyond the textbook may omit `refs` or cite another authoritative source (register it in `sources` of the course's `index.md` first).

**Content**

- Formal written language, like a good textbook in that language. No chatty phrases ("you know", "simply put", 「你知道吗」「简单来说就是」).
- Follow the typographic conventions of the course language. In Chinese: full-width punctuation and the quotation marks “” and ‘’, never straight quotes (YAML quotes excepted). In English: English punctuation and straight quotes.
- Internal links: `[Section 8.3](/<course>/<chapter>/<section>)`, or `[Section 8.3.2](/<course>/<chapter>/<section>#<point-id>)` for a knowledge point. `lod check` and the build verify that page and heading exist.
- First **what problem it solves**, then how it works, then limits and common misunderstandings.
- Explain every term where it first appears. When the field's standard term is in another language, give it once in brackets, such as 「隧道（tunneling）」 in a Chinese course.
- At least one concrete example, preferably close to the reader's situation (see `profile.md`; for a question asked in a project, a real case from it).
- Before using an analogy, check whether the course already has one for this concept, and keep it consistent. Say where the analogy **does not hold**.
- Mark common interview topics with a tip box whose title is in the course language: `::: tip Interview note` … `:::` (「面试提示」 in Chinese).
- When a prerequisite is involved, link to its section. If the reader is stuck because of it, write that section (step 1, item 5); if it is only mentioned in passing, a sentence or two is enough.
- **Second-level headings work as recall cues.** When reviewing, the reader looks only at the outline beside the text and should remember what each part says. Write "Tunnelling: one packet wrapped inside another", not "Overview", "Principle" or "Notes". Do not add a "key points" summary; it repeats the outline.
- Formulas use `$...$` and `$$...$$`.

**Writing for the reader's language level.** When the course is not in the reader's first language, or `profile.md` says that the reader reads it slowly, write for reading speed, not for native elegance:
- Common words and short sentences, one idea per sentence, mostly active voice, few nested clauses; no idioms, slang or literary phrasing ("a double-edged sword", "under the hood").
- Set each technical term in bold where it first appears, followed by its translation into the reader's language in brackets, such as `**context window** (上下文窗口)`; afterwards use only the term.
- For a concept that takes more than a sentence, give the shortest possible definition first, then expand.
- For a reader using their first language, omit the translations.

**Choose the form of explanation before writing.** For each knowledge point ask: from the words alone, could the reader rebuild this accurately in their head? If not, you must use a clearer tool. Do not skip it because "words can explain it too", and do not wait for the reader to ask. Everything is allowed: scripts that compute or simulate, public raw data, interactive demos, figures, photos.

| Content | Form |
| --- | --- |
| A process over time; "what happens if …" | A simulation the reader can run and change, with presets for the typical cases to compare |
| A result determined by several numbers | A calculator with adjustable inputs that also states the conclusion, not only a number |
| A skill of reaction, recognition or estimation | A short repeatable exercise with immediate feedback and the reason |
| Spatial structure, a workflow, data flow | A figure |
| A physical object | A photo, see below |
| A definition, a fact, a simple sequence | Text or a table; no interaction where it adds no understanding |

- Take the parameters of simulations and calculations from verifiable primary data (official documentation, standards, the data files of a program or game), with version and date. State which parameters are assumptions.
- Verify the rules of a simulation with a script first: symmetric conditions must give symmetric results, and known typical behaviour must be reproduced. Build the interface afterwards.
- The text says what to look for in the demo and which cases to try in which order. It also states the conclusion, so that it makes sense without opening the demo. For numbers from a simulation, say so, give the conditions, and say what the model simplifies.
- **A scene that has a real appearance is drawn as it really looks by default**: a battlefield, a circuit board, a machine, a road junction, with true orientation, proportions and viewpoint, so that the reader recognises it at once. Objects have their own shapes and show their state on themselves (such as a health bar above a unit); a line and some coloured blocks are not enough. Draw the artwork yourself (vector or canvas), use no copyrighted assets, and keep a file under about 100 KB. If an abstract view shows the pattern better, offer it as a second view, not instead of the first. Content with no appearance (algorithms, formulas, statistics) uses charts directly.
- **Choose controls by the type of variable; do not make everything a text button**:

  | Variable | Control |
  | --- | --- |
  | Continuous value (time, distance, speed, ratio) | Slider with its current value; prefer dragging the object itself where possible |
  | Three or more exclusive options | Dropdown menu with a short explanation per item |
  | Two exclusive options | Segmented control |
  | On or off | Switch |
  | Play, pause, restart, fast-forward | Icon buttons with names on hover, in one playback bar |
  | Position, target, direction | Click directly in the scene |
  | An immediate action (attack, cast, answer) | Button with an icon |

  Draw all controls yourself and support the keyboard. With more than 7 text buttons on one screen, classify the variables again.
- **Playback follows real time.** In a fixed-step simulation, accumulate the time of each frame, take a step only when enough has built up, and carry the remainder over. Never round per frame: at low speeds every frame rounds to zero steps and the picture stands still. Interpolate between steps.
- **Test in a browser before delivery**: operate every control; **run every playback speed for more than a second and compare simulated with real time**, above all at 1x and slower; check wide and narrow screens, light and dark; look at screenshots and make sure the scene is recognisable; make sure there are no script errors.

**Figures and interaction**

- Static structure: inline `<svg>` in the Markdown, coloured with `currentColor` or neutral greys so that it is readable in light and dark mode.
- **The real thing first, then the diagram.** For physical objects (CPU, memory modules, motherboard, disks, network cables and switches, server racks), put a photo before the diagram so that the reader knows the real look and size, then say which part of the object each block of the diagram stands for. Use only photos that may be reproduced (preferably from Wikimedia Commons), saved as `courses/public/images/<course>-<topic>.<extension>` (long side at most 1600 pixels), included with `![caption](/images/file-name)`, with author, source and licence below. If there is none, say so in the reply; never use images of unknown origin.
- Animated or adjustable: a standalone HTML file at `courses/public/demos/<course>-<topic>.html` (one file, no external CDN, text in the course language), embedded with `<Demo src="/demos/<file>.html" title="description" :height="420" />`.

## Question pages: the combined answer to a question across sections

When a question is split across courses or sections (step 1, item 4) and the combined answer belongs to no single course, write a question page. In knowledge management this is called a structure note (or Map of Content): it answers the question directly and points to the parts in the courses; the parts stay in their own sections and are not repeated.

The file is `questions/<ID>.md` in the data directory (beside `courses/`). `<ID>` summarises the question in lowercase letters, digits and hyphens, such as `gpu-training-speed`, and never changes:

```markdown
---
q: "Why is training a neural network so much faster on a GPU than on a CPU?"
date: 2026-12-13
title: Why GPUs train neural networks faster than CPUs
---

## Conclusion: a large number of identical multiply-adds can run at the same time {#gpu-speed-answer}

Answer the question directly and say how the parts combine into this conclusion. Link to the sections for details, for example [parallelism in matrix multiplication](/<course>/<chapter>/<section>#<point-id>).
```

- `q` is **word for word** the `q` in the question records of the sections that make up the answer; the site matches them by it. `date` is the date of the question. `title` is the formal page title and also the title of the question in the tracker: it summarises the answer and does not copy a colloquial question. A page in another language than the reader's also gets `lang`.
- Give the conclusion first, then how the parts relate: why they are needed and how they combine. Link to the parts; do not repeat them.
- Second-level headings are knowledge points under the same rules as in sections (ID at the end of the line, unique across question pages, never changed). At least one is required.
- The site lists the learning path at the end of the page (the sections, by `step`, with progress) and puts the page first in the question tracker. The question resolves itself when all points of the page and the sections are learned. Do not write a reading order by hand.
- The question records at the end of each section link to the page. `npx lod check` verifies the format, that `q` matches a record, and the links.

## Writing several sections at once with subagents

For batch writing, a whole course for a goal, or a question with many sections, chapters are often given to subagents that write at the same time. They cannot see each other's unfinished work, so the rules "link to an existing explanation" and "keep the established analogy" fail: neighbouring chapters explain the same concept from scratch, one quantity gets two symbols, one term two translations, definitions differ in scope. The main session therefore coordinates:

1. **Before handing out work, write a brief** to `.cache/briefs/<course>-<date>.md` in the data directory (`.cache/` is not committed) and give every subagent its path, to be read before writing. It contains:
   - **Who explains what**: for every core concept, the one section that explains it ("concept → section path"). Look each one up with `npx lod find` first (step 1, item 6): if the book, including other courses, already explains it, that place is responsible; give its path and ID, and the new sections only link to it. Other sections use a sentence or two and a link. The link is written even if the target is not finished yet.
   - **Knowledge point IDs**: fix in advance the IDs that other sections link to; the responsible subagent must use them. Where no ID is fixed, link to the section only.
   - **Notation and terms**: symbols used throughout (such as $\theta$ for parameters, bold for vectors), translations of terms, analogies that run through the book. Read the written sections first and keep what is there.
   - **Division and boundaries**: which sections each subagent writes, where neighbouring chapters stop, and who covers what lies between.
   - The `q`, `title`, `kind` and `date` (plus `follows` and `correction` for follow-ups and errata), to be copied word for word.
2. **Work in batches by dependency.** When later chapters use concepts of earlier ones, finish the earlier batch first, so that later writers can read the real text. Independent chapters (tracks, countries) can go in one batch.
3. **Subagents only write files; they do not commit, build or push.** The main session does step 5 when everything is written. No two subagents change the same file.
4. **When everything is written, do one consistency review** before step 5, yourself or with a separate subagent that gets only the brief and the new sections, not the writers' reports. Check against the brief:
   - Is a concept fully explained in two sections? (Only the responsible one explains; the others are reduced to a sentence or two and a link.)
   - Does anything duplicate other courses? Look up the core concept of every new knowledge point with `npx lod find` and apply step 1, item 6.
   - Do symbols, translations and analogies match the brief?
   - Do definitions, conditions and conclusions of a concept contradict each other between sections?
   - Is anything missing or repeated where chapters meet?
   - Do later sections link to the responsible section when they use an earlier concept?
   - Within a section, does one symbol stand for two quantities (such as $g$ for both an activation function and a gate's candidate value), or one index for both position and class?
   - Are numbers and facts right: word and character counts of examples, years, parameter counts, complexity? Recalculate every worked example.
   - Do summary sections (overview tables, comparisons, recaps) cover everything the sections taught? What claims to be complete must be complete.
   - Where a text links to another course, do both say the same about the same fact (not "translation equivariant" in one and "translation invariant" in the other)?

   Correct what you find at once. **Decisions about content are yours, not the reader's**: the reader is still learning this and cannot judge which symbol to use, whether a missing section is needed, or whether a figure is out of date. Verify uncertain facts online and correct them; unify notation to what most of the book uses; write missing prerequisites. Never tell subagents to "only report what the reader should decide": they hand doubts back to the main session, which verifies and decides. Ask the reader only what only the reader can know (goals, preferences, personal details). Then run `npx lod check` again (it checks IDs and links; repetition and contradictions are found only by this review).

## Handwriting: photos of the reader's derivations

The reader works something out on paper (mostly mathematics and physics) and sends a photo. Read it with your own vision; use no other recognition tool.

1. **Keep the original.** Claude Code saves photos attached to the conversation as files and gives their path (on phones and in cloud sessions usually under `~/.claude/uploads/`). Run `npx lod image <photo path> scans/<course>-<section>-<date>-<number>.jpg` to store it in the data directory (straightened, long side 2000 pixels, metadata with the location removed). If there is no file, tell the reader that the original could not be saved, and write the text as usual.
2. **Turn it into text**: write the derivation in LaTeX in the section it belongs to (step 1; if the reader is completing or checking a derivation in the book, put it there).
   - Keep the reader's order and reasoning; do not replace it with the textbook proof. If there is an error or a skipped step, write the correct derivation in the text, and say in the reply which step was wrong and why.
   - Do not guess unreadable parts: list each one in the reply and ask. Meanwhile write the most plausible reading and revise after confirmation.
3. **Add the original**: at the end of the derivation put `<Scan src="/scans/file-name.jpg" title="short description" date="YYYY-MM-DD" />` with a blank line before and after. The site shows a button with a thumbnail that opens it full screen. Several pages get one `<Scan>` each, in order.
4. Record the question in `questions` as usual; `q` is what the derivation is meant to solve.

## Step 5: check, commit, push, reply

The local and the online page are the same build (with a private course, the online one is built by CI with the private content encrypted). The local page exists so that the reader sees new content without waiting for the push and CI. In this order, each question needs one build, the local page is up to date as soon as it finishes, and the online page follows after the push:

1. Run `npx lod check` in the data directory and fix every problem. If it says that the copy of the skill is outdated, run `npx lod skill`.
2. Commit: `git -C <data directory> add courses questions profile.md .claude/skills && git -C <data directory> commit -m "learn(<course>): <section number> <action>: <summary of the question>"` (leave out paths that do not exist). One commit per question keeps every change of the textbook traceable. The revision marks on the site come from comparing these commits, so revise the text directly and do not keep old passages. Commit only in the data directory, never in the project where the question was asked.
3. Merge what others have just pushed: `git -C <data directory> pull --rebase origin main`.
4. Build: `npx lod build` in the data directory (it creates the local and online files and verifies all internal links). When it finishes, the reader's local page is updated, also when you build in a Git worktree. If it fails, fix the cause, `git commit --amend --no-edit`, and build again.
5. Push: `git -C <data directory> push origin HEAD:main`. If it is rejected because someone else pushed first, go back to item 3.
6. When working in a Git worktree, run `npx lod sync` after the push: it brings the reader's main directory to the pushed commit (a Git hook does the same in the background). If the build said that the local page will be updated by lod sync after a push, this also installs it. If it prints a reason why it could not (such as uncommitted changes in the main directory), tell the reader. Not needed when writing in the main directory.
7. Reply briefly in chat, in the language of the question:
   - Where it is: course, chapter, section, knowledge point, with two links **straight to the point**. Local: the local page address printed by `npx lod where` plus `#/<course>/<chapter>/<section>#<point-id>` (in a worktree it prints the page the reader actually opens; do not construct the worktree path yourself). Online: `site` in `lod.config.json` plus the same, up to date about a minute after the push (only the local link if `site` is not configured). For several points or sections, link each, the one to read first at the top. With a question page, link it first (`#/questions/<ID>`), then the sections in reading order.
   - What you did: added, written or revised. For a revision, what changed and why the old text was hard to understand.
   - The core of the answer in two or three sentences, so that the reader has the conclusion without switching windows.
   - If a course was created: which textbook the outline follows, and how many chapters and sections it has.

## When not to use this

When the user wants the current project's code debugged or changed, or discusses this tool itself or product ideas.
