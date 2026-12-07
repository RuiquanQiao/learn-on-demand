// 命令行：lod init 新建的学习数据目录可以直接 npm install、构建与发布
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

function tmpDir() {
  const base = path.resolve('.cache', 'test-tmp')
  fs.mkdirSync(base, { recursive: true })
  return fs.mkdtempSync(path.join(base, 'c-'))
}

test('lod init 生成课程目录、配置、读者画像、package.json、发布网页的工作流与 skill 副本；不覆盖已有文件', () => {
  const dir = path.join(tmpDir(), 'My Learning')
  const home = tmpDir() // 全局配置写到临时目录，不动本机真实配置
  const env = { ...process.env, USERPROFILE: home, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), LOD_GLOBAL_CONFIG: path.join(home, 'config.json') }
  const run = () => execFileSync(process.execPath, ['bin/lod.mjs', 'init', dir, '--site', 'https://example.github.io/learning'], { encoding: 'utf8', env })
  const out = run()
  assert.match(out, /已新建学习数据目录/)
  assert.match(out, /Settings → Pages/)
  for (const f of ['courses', 'lod.config.json', 'profile.md', '.gitignore', 'package.json', '.github/workflows/pages.yml', '.claude/skills/learn-on-demand/SKILL.md'])
    assert.ok(fs.existsSync(path.join(dir, f)), `缺少 ${f}`)
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  assert.equal(pkg.name, 'my-learning')
  assert.equal(pkg.scripts.postinstall, 'lod skill')
  assert.equal(pkg.dependencies['learn-on-demand'], 'github:RuiquanQiao/learn-on-demand')
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'lod.config.json'), 'utf8')).site, 'https://example.github.io/learning')
  const wf = fs.readFileSync(path.join(dir, '.github/workflows/pages.yml'), 'utf8')
  assert.match(wf, /fetch-depth: 0/)
  assert.match(wf, /npx lod build/)

  // 再次运行：已有文件不覆盖
  fs.writeFileSync(path.join(dir, 'profile.md'), '我的画像')
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"keep"}')
  assert.match(run(), /已登记学习数据目录/)
  assert.equal(fs.readFileSync(path.join(dir, 'profile.md'), 'utf8'), '我的画像')
  assert.equal(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'), '{"name":"keep"}')
})
