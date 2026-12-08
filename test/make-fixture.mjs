// 用法：node test/make-fixture.mjs
// 用 test/fixtures/data 生成一个带 Git 历史的示例学习数据目录 .cache/fixture-data，供网页测试使用：
// 先提交 test/fixtures/history 中的两个以往版本，再提交当前版本，网页上即有修订记录可测。
// 产品仓库不含任何真实的学习数据，测试只用这份示例数据。
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const FIXTURE = path.join(root, '.cache', 'fixture-data')
const src = path.join(root, 'test', 'fixtures')
const REVISED = 'courses/computer-networks/security/ipsec-vpn.md'
const LATER_REL = 'courses/computer-networks/link-layer'

export function makeFixture() {
  fs.rmSync(FIXTURE, { recursive: true, force: true })
  fs.mkdirSync(FIXTURE, { recursive: true })
  fs.cpSync(path.join(src, 'data'), FIXTURE, { recursive: true })
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args], {
      cwd: FIXTURE,
      stdio: ['ignore', 'ignore', 'pipe'],
    })
  git('init', '-q', '-b', 'main')
  const LATER = path.join(src, 'data', LATER_REL)
  fs.rmSync(path.join(FIXTURE, LATER_REL), { recursive: true, force: true })
  const current = fs.readFileSync(path.join(FIXTURE, REVISED))
  const days = ['2026-12-01T10:00:00Z', '2026-12-02T10:00:00Z', '2026-12-03T10:00:00Z']
  const versions = [fs.readFileSync(path.join(src, 'history', 'ipsec-vpn.v1.md')), fs.readFileSync(path.join(src, 'history', 'ipsec-vpn.v2.md')), current]
  versions.forEach((text, i) => {
    fs.writeFileSync(path.join(FIXTURE, REVISED), text)
    git('add', '-A')
    process.env.GIT_AUTHOR_DATE = process.env.GIT_COMMITTER_DATE = days[i]
    git('commit', '-q', '-m', `version ${i + 1}`)
  })
  // 学习足迹：链路层一章在第 4 天才新增（先从第 1–3 天的提交中拿掉，再单独提交）
  fs.cpSync(LATER, path.join(FIXTURE, LATER_REL), { recursive: true })
  git('add', '-A')
  process.env.GIT_AUTHOR_DATE = process.env.GIT_COMMITTER_DATE = '2026-12-04T10:00:00Z'
  git('commit', '-q', '-m', 'add link layer')
  delete process.env.GIT_AUTHOR_DATE
  delete process.env.GIT_COMMITTER_DATE
  return FIXTURE
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  makeFixture()
  console.log(`示例学习数据目录：${FIXTURE}`)
}
