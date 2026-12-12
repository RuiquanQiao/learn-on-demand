import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sectionMarkdown, courseMarkdown, demote, safeFileName, onlineUrl, SITE_URL, setSite } from '../lib/export.mjs'

setSite('https://example.github.io/learning')
import { buildContent } from '../lib/content.mjs'

const META = { route: 'net/sec/vpn', number: '8.7', title: '虚拟专用网', courseTitle: '计算机网络', chapterNumber: 8, chapterTitle: '安全' }

test('导出本节：标题与出处、小标题编号、去掉固定 ID、链接改为线上网址、提示框改为引用块、附参考教材', () => {
  const body = [
    '## 要解决的问题 {#vpn-goals}',
    '',
    '见[第 4.3 节](/net/ip)与[下文](#tunneling)，图见[此处](/demos/a.html)。',
    '',
    '<Demo src="/demos/t.html" title="演示：隧道" :height="470" />',
    '',
    '### 细节 {#detail}',
    '',
    '```',
    '## 代码块中的内容不改 {#keep}',
    '[x](/raw)',
    '```',
    '',
    '## 隧道 {#tunneling}',
    '',
    '::: tip 面试提示',
    '- 第一条',
    '',
    '- 第二条',
    ':::',
  ].join('\n')
  const md = sectionMarkdown(body, { ...META, refs: ['谢希仁. 计算机网络. 第 8 版.'] })
  assert.ok(md.startsWith('# 8.7　虚拟专用网\n\n> 《计算机网络》第 8 章　安全。在线阅读：' + SITE_URL + '#/net/sec/vpn\n'))
  assert.match(md, /^## 8\.7\.1　要解决的问题$/m)
  assert.match(md, /^## 8\.7\.2　隧道$/m)
  assert.match(md, /^### 8\.7\.1\.1　细节$/m)
  assert.match(md, /\[第 4\.3 节\]\(https:\/\/example\.github\.io\/learning\/#\/net\/ip\)/)
  assert.ok(md.includes(`[下文](${onlineUrl('net/sec/vpn', 'tunneling')})`))
  assert.ok(md.includes(`[此处](${SITE_URL}demos/a.html)`))
  assert.ok(md.includes(`[演示：隧道（交互演示，在浏览器中打开）](${SITE_URL}demos/t.html)`))
  assert.ok(md.includes('## 代码块中的内容不改 {#keep}\n[x](/raw)'), '代码块原样保留')
  assert.match(md, /> \*\*面试提示\*\*\n>\n> - 第一条\n>\n> - 第二条/)
  assert.doesNotMatch(md, /:::|\{#vpn-goals\}|<Demo/)
  assert.ok(md.trimEnd().endsWith('## 参考教材\n\n1. 谢希仁. 计算机网络. 第 8 版.'))
})

test('整门课程：标题整体降级，未编写的节只列标题；文件名去掉非法字符', () => {
  const course = {
    slug: 'net',
    title: '计算机网络',
    description: '简介',
    chapters: [{ slug: 'sec', number: 8, title: '安全', sections: [{ slug: 'vpn', number: '8.7', title: '虚拟专用网', status: 'written' }, { slug: 'tls', number: '8.6', title: 'TLS', status: 'stub' }] }],
  }
  const md = courseMarkdown(course, () => sectionMarkdown('## 甲 {#a}\n\n正文', META))
  assert.match(md, /^# 计算机网络$/m)
  assert.match(md, /^## 第 8 章　安全$/m)
  assert.match(md, /^### 8\.7　虚拟专用网$/m)
  assert.match(md, /^#### 8\.7\.1　甲$/m)
  assert.match(md, /^### 8\.6　TLS\n\n（本节尚未编写。）$/m)
  assert.equal(demote('# a\n```\n# b\n```\n###### c'), '## a\n```\n# b\n```\n###### c')
  assert.equal(safeFileName('8.7 网络层安全: IPsec/VPN?'), '8.7 网络层安全 IPsec VPN')
})

test('构建产物：已编写的节附带可导出的 Markdown，未编写的节没有', () => {
  const { pages } = buildContent('test/fixtures/data/courses', { history: () => [] })
  const md = pages['computer-networks/security/ipsec-vpn'].md
  assert.match(md, /^# 8\.7　/)
  assert.doesNotMatch(md, /\]\(\/|\{#[a-z]/, '不应残留站内路径或固定 ID')
  assert.equal(pages['computer-networks/security/tls'].md, null)
})
