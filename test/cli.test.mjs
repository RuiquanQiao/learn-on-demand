// 命令行：lod init 新建的学习数据目录可以直接 npm install、构建与发布
import './zh.mjs'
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

test('lod check：数据目录中的 skill 副本过期或缺失时给出提醒，检查仍算通过；lod skill 更新后提醒消失', () => {
  const dir = tmpDir()
  fs.mkdirSync(path.join(dir, 'courses'))
  fs.writeFileSync(path.join(dir, 'lod.config.json'), '{}')
  const check = () => execFileSync(process.execPath, ['bin/lod.mjs', 'check', '--data', dir], { encoding: 'utf8' })
  const copy = path.join(dir, '.claude', 'skills', 'learn-on-demand', 'SKILL.md')

  // 没有 package.json：不是用 npm 安装本工具的数据仓库，缺少副本不提醒
  assert.doesNotMatch(check(), /skill 副本/)

  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"x"}')
  assert.match(check(), /提醒：数据目录中没有 skill 副本[\s\S]*npx lod skill/)

  execFileSync(process.execPath, ['bin/lod.mjs', 'skill', '--data', dir])
  assert.doesNotMatch(check(), /skill 副本/)

  fs.writeFileSync(copy, fs.readFileSync(copy, 'utf8') + '\n旧版规则\n')
  const out = check() // 退出码为 0，否则 execFileSync 会抛出
  assert.match(out, /提醒：数据目录中的 skill 副本与已安装的 learn-on-demand 不一致/)
  assert.match(out, /通过：/)
})

test('lod init --lang en：配置记下语言，画像与输出均为英文；不合格式的语言报错', () => {
  const home = tmpDir()
  const { LOD_LANG, ...rest } = process.env
  const env = { ...rest, USERPROFILE: home, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), LOD_GLOBAL_CONFIG: path.join(home, 'config.json') }
  const dir = path.join(home, 'book')
  const init = (lang, d) => execFileSync(process.execPath, ['bin/lod.mjs', 'init', d, '--lang', lang], { encoding: 'utf8', env, stdio: 'pipe' })
  const out = init('en', dir)
  assert.match(out, /Learning data directory created/)
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'lod.config.json'), 'utf8')).lang, 'en')
  for (const f of ['profile.md', 'package.json', '.github/workflows/pages.yml']) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /[一-龥]/, f)
  assert.doesNotMatch(out, /[一-龥]/)
  assert.throws(() => init('english!', path.join(home, 'x')))
})
