// Interface text: English. Keys mirror zh.js one to one (checked by test/i18n.test.mjs).
// Sentence case, plain and formal. Sentences with parameters are functions; those with links inside return an array of text and elements (see Rich in app/i18n.js).
import { BRAND } from '../brand.js'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const two = (n) => String(n).padStart(2, '0')
/** 1 section, 2 sections */
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`
const md = (day) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1].slice(0, 3)}`
const ymd = (day) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`
const points = (n) => count(n, 'knowledge point')
const lower = (s) => s[0].toLowerCase() + s.slice(1)

export default {
  htmlLang: 'en',
  langName: 'English',
  ...BRAND.en,

  /* Punctuation and formats */
  gap: '\u2002', // between a number and its title
  comma: ', ',
  semicolon: '; ',
  period: '.',
  listSep: ', ',
  md,
  ymd,
  dateTime: (d) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`,
  weekday: (day) => WEEK[new Date(`${day}T12:00:00`).getDay()],
  chapter: (n) => `Chapter ${n}`,
  chapterTitle: (n, title) => `Chapter ${n}: ${title}`,
  book: (title) => title,

  /* Shared */
  close: 'Close',
  retry: 'Retry',
  today: 'Today',
  toc: 'Contents',

  nav: {
    label: 'Site',
    courses: 'Courses',
    progress: 'Overview',
    footprint: 'Journey',
    search: 'Search',
    settings: 'Reading settings',
    toLight: 'Switch to light theme',
    toDark: 'Switch to dark theme',
    missing: 'Page not found',
  },

  status: {
    learning: 'Learning',
    learned: 'Learned',
    shelved: 'Set aside',
    none: 'Not marked',
    mark: 'Set status',
    clear: 'Clear status',
    of: (num) => `Learning status of ${num}`,
    ofIs: (num, s) => `Learning status of ${num}: ${s}`,
  },

  level: {
    known: 'Already known',
    learned: 'Learned',
    written: 'Written',
    none: 'Not written',
    parts: (t) => [`${count(t.learnedSections, 'section')} learned`, `${t.written} / ${t.total} written`],
    chapterTip: (n, title, t) => `Chapter ${n}: ${title} (${t.written} / ${t.total} sections written)`,
    sectionTip: (n, title, state) => `${n} ${title} (${lower(state)})`,
    legendLearned: 'Learned or already known',
    legendWritten: 'Written, not yet learned',
    legendNone: 'Not written',
  },

  gallery: {
    summary: (courses, written) => ` ${count(courses, 'course')}, ${count(written, 'section')} written.`,
    empty: 'No courses yet. After you ask your first question in Claude Code, its course will appear here.',
    updated: (date) => `Updated ${date}`,
  },

  course: {
    basis: (s) => `Outline based on ${s}`,
    abstract: 'Abstract',
    otherSources: 'Other sources',
    progress: 'Progress',
    contents: 'Contents',
    written: (n, total) => `${n} / ${total} written`,
    sidebar: 'Course contents',
    fold: (n) => `Collapse chapter ${n}`,
    unfold: (n) => `Expand chapter ${n}`,
  },

  section: {
    failed: 'This section could not be loaded.',
    loading: 'Loading this section...',
    refs: 'References',
    asked: 'Questions asked',
    pager: 'Previous and next section',
    prev: 'Previous',
    next: 'Next',
    outline: 'On this page',
    toTop: 'Back to top',
    knownSince: (date) => `Marked as already known on ${date}. This section does not need to be written.`,
    knownHint: 'To review it, ask the AI in Claude Code to write this section. You can then mark each knowledge point as learned.',
    stub: 'This section has not been written.',
    stubHint: 'Ask a question about it in Claude Code and the text will be written here. If you already know this material, select "Already known" and it will not be written.',
    // The action of a question record (questions[].action)
    actions: { added: 'Added', revised: 'Revised', written: 'Written' },
  },

  missing: {
    text: 'This page does not exist. It may have been moved or deleted.',
    toCourse: (title) => `Return to the contents of ${title}`,
    toAll: 'Return to all courses',
  },

  lock: {
    unlockTitle: 'Unlock private content',
    openTitle: 'Private content unlocked',
    tag: 'Private',
    intro: 'Part of this site is encrypted. Enter the password to read it.',
    password: 'Password',
    show: 'Show password',
    hide: 'Hide password',
    remember: 'Remember on this device',
    rememberOff: 'You will need the password again after closing this tab.',
    rememberOn: 'Unlocks automatically next time. Do not use this on a shared device.',
    unlock: 'Unlock',
    checking: 'Checking...',
    opening: 'Unlocking private content...',
    errors: {
      empty: 'Enter the password.',
      wrong: 'Incorrect password. Try again. Passwords are case-sensitive.',
      unsupported: 'This browser cannot decrypt the content. Update it, and open the site at an address that starts with https://.',
    },
    openRemembered: 'Remembered on this device. It unlocks automatically next time.',
    openSession: 'Unlocked in this tab only. You will need the password again after closing it.',
    lockNote: 'After locking, the password is needed again. Your learning record is not affected.',
    lock: 'Lock again',
    failed: 'The private content could not be loaded. Check your connection and retry.',
    gallery: 'Some content is encrypted and appears once unlocked.',
    galleryEmpty: 'No public courses. The content of this site is encrypted and appears once unlocked.',
    missing: 'This page may be part of the encrypted content. Unlock it to check.',
  },

  toast: {
    learned: (num, text) => `Learned: ${num} ${text}`,
    today: (n) => `${points(n)} learned today.`,
    sectionDone: (n) => `All ${n} knowledge points in this section are learned. `,
  },

  continue: {
    label: 'Continue',
    done: 'Every written knowledge point is learned or set aside',
    doneHint: 'Ask a new question in Claude Code and new knowledge points will appear here. ',
    learning: (title) => `Most recently marked as learning in ${title}. `,
    next: (title) => `Next knowledge point not yet learned in ${title}. `,
  },

  progress: {
    sub: 'Today\'s results, open questions and progress in each course.',
    stats: 'Statistics',
    statToday: 'Points learned today',
    statLearned: 'Points learned in total',
    statLearning: 'Points in progress',
    openQuestions: 'Open questions',
    all: (n) => `All ${n}`,
    daily: 'Knowledge points learned per day, last 30 days',
    chartSum: (total, max) => `${total} in total, at most ${max} in one day`,
    chartLabel: (days, total) => `Knowledge points learned per day over the last ${days} days, ${total} in total`,
    chartDay: (day, n) => `${md(day)}: ${n}`,
    learning: 'Learning',
    learningEmpty: 'Nothing is marked as learning. Set the status beside a knowledge point to "Learning" and it will be listed here.',
    perCourse: 'Progress by course',
    shelved: 'Set aside',
    backup: 'Back up learning records',
    backupHint:
      'Learning records are kept in this browser and are not shared with other browsers or devices. Export a backup before you change browsers or clear browsing data. Importing merges with the existing records and does not overwrite them.',
    export: 'Export',
    import: 'Import',
    imported: (n) => `Learning records imported and merged. ${points(n)} now ${n === 1 ? 'has' : 'have'} a status.`,
    importFailed: (reason) => `Import failed: ${reason}`,
    errors: {
      json: () => 'the file is not a valid learning record (malformed JSON).',
      format: () => 'the file is not a valid learning record.',
      status: (key) => `the status of "${key}" is not valid.`,
    },
    file: 'learning-records',
  },

  footprint: {
    since: (t) =>
      `Since ${md(t.since)}: ${count(t.courses, 'course')} and ${count(t.sections, 'section')} explored, ${count(t.written, 'section')} written, ${points(t.learned)} learned${t.known > 0 ? `, and ${count(t.known, 'section')} already known` : ''}.`,
    empty: 'Nothing recorded yet. After you ask your first question in Claude Code, what is added, written and learned will be recorded here.',
    map: 'Learning map',
    pickDate: 'Date shown',
    play: 'Replay',
    pause: 'Pause replay',
    state: (courses, s) => `${count(courses, 'course')} and ${count(s.seen, 'section')} explored; ${s.written} written; ${s.learned} learned or already known`,
    legendNone: 'Added, not yet written',
    legendWritten: 'Written',
    legendLearned: 'Learned or already known',
    journal: 'Learning journal',
    openDetail: (label) => `Show details: ${lower(label)}`,
    closeDetail: (label) => `Hide details: ${lower(label)}`,
    kinds: { question: 'Question', goal: 'Learning goal', bulk: 'Batch' },
    added: 'Added',
    written: 'Written',
    learned: 'Learned',
    newCourses: 'New courses',
    sections: (n) => count(n, 'section'),
    addedMany: (courses, sections) => `${count(courses, 'new course')}, ${count(sections, 'section')}`,
    addedFew: (courses, names, sections) => [`${count(courses, 'new course')}: `, names, ` (${count(sections, 'section')})`],
    addedTo: (names, sections) => [`${count(sections, 'section')} added to `, names],
    addedToMany: (courses, sections) => `${count(sections, 'section')} added to ${count(courses, 'existing course')}`,
    writtenSum: (n, by) => {
      const parts = [
        by.question > 0 && ['prompted by questions', by.question],
        by.goal > 0 && ['for learning goals', by.goal],
        by.bulk > 0 && ['in batches', by.bulk],
      ].filter(Boolean)
      if (parts.length === 1) return `${count(n, 'section')} written ${parts[0][0]}`
      return `${count(n, 'section')} written: ${parts.map(([l, c]) => `${c} ${l}`).join(', ')}`
    },
    askedSum: (n) => `${count(n, 'question')} asked`,
    askedToday: 'Questions asked that day',
    learnedSum: (n) => `${points(n)} learned`,
    knownSum: (n) => `${count(n, 'section')} marked as already known`,
    resolvedSum: (n) => `${count(n, 'question')} resolved`,
    resolvedToday: 'Questions resolved',
    goal: 'Learning goal',
    bulk: 'Batch',
    bulkCourses: (n, names) => [`${count(n, 'course')} added in one batch: `, names],
  },

  question: {
    tracks: 'Question tracker',
    tracksEmpty: 'No questions recorded. After you ask a specific question in Claude Code, the sections it led to and your progress through them will be listed here.',
    tracksSum: (open, shelved, done) =>
      `${open} open${shelved > 0 ? `, ${shelved} set aside` : ''}, ${done} resolved. Sections are listed in reading order. A question that spans several sections also has a combined answer, listed first. A question counts as resolved once all its knowledge points are learned.`,
    state: { open: 'Not started', learning: 'Learning', resolved: 'Resolved', shelved: 'Set aside' },
    status: 'Status of the question',
    statusIs: (s) => `Status of the question: ${s}`,
    byProgress: 'Determine from progress',
    roles: { summary: 'Combined answer', prerequisite: 'Prerequisite', answer: 'Answer' },
    learnedOf: (n, total) => `${n}/${total} learned`,
    follows: 'Follow-up questions and corrections',
    follow: 'Follow-up',
    correction: 'Correction',
    corrected: 'Corrected in ',
    answered: 'Answered in ',
    asked: (day) => `asked ${md(day)}`,
    daysOpen: (n) => `${count(n, 'day')} ago`,
    resolvedManually: (day) => `marked as resolved ${md(day)}`,
    resolvedByLearning: (day) => `all learned ${md(day)}`,
    pointsLearned: (n, total) => `${n}/${total} knowledge points learned`,
    path: 'Sections this question led to, in reading order',
    shelvedGroup: 'Questions set aside',
    doneGroup: 'Resolved questions',
    count: (n) => String(n),
    summary: 'Combined answer',
    askedOn: (day) => `Asked on ${ymd(day)}`,
    failed: 'This page could not be loaded.',
    loading: 'Loading this page...',
    pathTitle: 'Learning path',
    pathNote: 'The parts of this answer are explained in the sections below. Read them in order. ',
    pathState: (state, learned, total) =>
      `This question is ${{ open: 'not started', learning: 'being learned', resolved: 'resolved', shelved: 'set aside' }[state]}${total > 0 ? `, with ${learned}/${total} knowledge points learned` : ''}.`,
    pathLabel: 'Sections that make up this answer, in reading order',
    pathEmpty: 'No sections are linked to this question.',
  },

  clamp: { open: 'Show full text', close: 'Show less' },

  revisions: {
    title: 'Revision history',
    unread: 'Unread revisions',
    intro: 'Choose an earlier version to mark what has changed since then.',
    versions: 'Version to compare with',
    off: 'Do not mark changes',
    offNote: 'Show the current version only',
    since: (added, modified, deleted) =>
      'Since then: ' +
      [
        ['added', added],
        ['changed', modified],
        ['deleted', deleted],
      ]
        .filter((c) => c[1] > 0)
        .map(([l, n]) => `${n} ${l}`)
        .join(', '),
    lastRead: 'Last read',
    showOld: 'Also show the text before each change',
    added: 'Added',
    modified: 'Changed',
    removed: 'Deleted, or text before a change',
    markRead: 'Mark as read',
    notice: (n, marked) => `${count(n, 'change')} in this section since you last read it${marked ? ', marked in the text' : ''}.`,
    view: 'View revision history',
    deletedNote: 'Deleted text',
    oldNote: 'Text before the change',
  },

  search: {
    placeholder: 'Search titles and text in all courses',
    partial: (loaded, total) => `Loading course text (${loaded} / ${total}). Matches in titles and headings are shown; matches in the text will follow.`,
    failedText: (courses, questions) =>
      `The text of ${[courses > 0 && count(courses, 'course'), questions && 'the answer pages'].filter(Boolean).join(' and ')} could not be loaded. Only titles and headings are searched there.`,
    loading: 'Loading the search index...',
    failed: 'The search index could not be loaded.',
    hint: 'Enter keywords to search titles and text in all courses.',
    pending: 'No matches in titles or headings. Searching the text...',
    none: 'No results.',
    stub: 'Not written',
    course: 'Course',
    crumb: (course, n, chapter, section) => `${course} › ${n} ${chapter} › ${section}`,
    keyMove: 'Move',
    keyOpen: 'Open',
    keyClose: 'Close',
  },

  share: {
    button: 'Share and export',
    section: 'Share this section',
    course: 'Share this course',
    copy: 'Copy link',
    copyOnline: 'Online address that others can open',
    copyPrivate: 'Online address; others need the password to read it',
    copyLocal: 'Address of this page',
    copied: 'Link copied',
    copyFailed: 'The link could not be copied',
    markdown: 'Export as Markdown',
    markdownSection: 'This section and its references',
    markdownCourse: 'All written sections, in order',
    print: 'Print or export as PDF',
    printNote: 'Choose "Save as PDF" in the print dialog',
  },

  viewer: {
    label: 'View image',
    fit: 'Fit to window',
    actual: 'Actual size',
    closeTip: 'Close (Esc)',
    prev: 'Previous image',
    prevTip: 'Previous image (←)',
    next: 'Next image',
    nextTip: 'Next image (→)',
  },

  // Operations written into the text at build time, see localizeDoc in app/i18n.js
  doc: {
    openTab: () => 'Open in a new tab',
    zoom: (alt) => (alt ? `View larger: ${alt}` : 'View larger image'),
  },

  settings: {
    title: 'Reading settings',
    reset: 'Restore defaults',
    foot: 'Settings are kept in this browser.',
    lang: 'Interface language',
    langAuto: 'Automatic',
    theme: 'Appearance',
    themes: { auto: 'System', light: 'Light', dark: 'Dark' },
    size: 'Text size',
    sizes: { 16: 'Small', 17: 'Medium', 18: 'Large', 20: 'Largest' },
    font: 'Text typeface',
    fonts: { course: 'Set by course', hei: 'Source Han Sans', song: 'Source Han Serif', kai: 'LXGW WenKai', cmu: 'Computer Modern' },
    fontNotes: { course: 'Each course has its own', hei: 'Sans serif, clearest on screen', song: 'Serif, close to a printed book', kai: 'Handwritten style', cmu: 'LaTeX default' },
    courseFont: (name) => `${name} in this course`,
    scheme: 'Colours',
    schemes: { course: 'Set by course', green: 'Dark green', indigo: 'Indigo and amber', mono: 'Black and white' },
  },
}
