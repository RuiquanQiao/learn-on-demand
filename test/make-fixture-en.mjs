// 用法：node test/make-fixture-en.mjs
// 生成一个英文读者的示例学习数据目录 .cache/fixture-en（lang: en），带两个版本的 Git 历史，
// 用于英文 README 的截图与英文数据目录的测试。大纲由中文示例课程的 refs（原书英文节名）得出，正文在 test/fixtures/en/。
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { loadCourse } from '../lib/courses.mjs'
import { scaffold } from '../lib/scaffold.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const FIXTURE_EN = path.join(root, '.cache', 'fixture-en')

// 各章在原书（Kurose & Ross，第 8 版）中的英文章名
const CHAPTERS = {
  introduction: 'Computer Networks and the Internet',
  'application-layer': 'Application Layer',
  'transport-layer': 'Transport Layer',
  'network-layer-data-plane': 'The Network Layer: Data Plane',
  'network-layer-control-plane': 'The Network Layer: Control Plane',
  'link-layer': 'The Link Layer and LANs',
  'wireless-mobile': 'Wireless and Mobile Networks',
  security: 'Security in Computer Networks',
}

export function makeFixtureEn(dir = FIXTURE_EN) {
  fs.rmSync(dir, { recursive: true, force: true })
  const courses = path.join(dir, 'courses')
  fs.mkdirSync(courses, { recursive: true })
  fs.writeFileSync(path.join(dir, 'lod.config.json'), JSON.stringify({ site: 'https://example.github.io/learning/', lang: 'en' }, null, 2) + '\n')
  const zh = loadCourse(path.join(root, 'test', 'fixtures', 'data', 'courses'), 'computer-networks')
  scaffold(
    {
      slug: 'computer-networks',
      title: 'Computer Networks',
      description: 'The Internet from the top down: applications, transport, the network and link layers, wireless networks and security.',
      color: '#2f6b55',
      font: 'hei',
      lang: 'en',
      basis: 'kurose-ross-8e',
      sources: { 'kurose-ross-8e': { title: 'Computer Networking: A Top-Down Approach', authors: 'James F. Kurose, Keith W. Ross', edition: '8th edition', year: 2021 } },
      chapters: zh.chapters.map((c) => ({
        slug: c.slug,
        title: CHAPTERS[c.slug],
        sections: c.sections.map((s) => {
          const [, num, title] = /^第 ([\d.]+) 节 (.+)$/.exec(s.refs[0].loc)
          return { slug: s.slug, title, ref: `Section ${num}` }
        }),
      })),
    },
    courses,
  )
  const git = (day, ...args) =>
    execFileSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args], {
      cwd: dir,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, GIT_AUTHOR_DATE: day, GIT_COMMITTER_DATE: day },
    })
  git('', 'init', '-q', '-b', 'main')
  const commit = (day) => {
    git(day, 'add', '-A')
    git(day, 'commit', '-q', '-m', 'learn')
  }
  commit('2026-12-05T10:00:00Z')
  const target = path.join(courses, 'computer-networks', 'security', 'ipsec-vpn.md')
  for (const [file, day] of [['ipsec-vpn.v1.md', '2026-12-06T10:00:00Z'], ['ipsec-vpn.md', '2026-12-09T10:00:00Z']]) {
    fs.copyFileSync(path.join(root, 'test', 'fixtures', 'en', file), target)
    commit(day)
  }
  return dir
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(makeFixtureEn())
