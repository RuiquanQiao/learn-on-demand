import { useEffect, useMemo, useRef, useState } from 'react'
import { search, snippet } from '../lib/search-index.mjs'
import { href } from './route.js'
import { IconSearch } from './icons.jsx'
import { mergeSearch } from '../lib/split.mjs'
import { useSearchData, requestSearch } from './content.js'

const NONE = []
const keyOf = (r) => r.page.r + '#' + r.sec.a

/** 正文无法加载时的提示：问题页不属于课程，单独说明 */
function failedText(keys) {
  const courses = keys.filter((k) => k !== 'questions').length
  const parts = [courses > 0 && `${courses} 门课程`, keys.includes('questions') && '问题页'].filter(Boolean).join('与')
  return `${parts}的正文无法加载，这些内容暂只搜索标题与小标题。`
}

export default function Search({ onClose }) {
  // 打开搜索时同时加载标题索引与各课程的正文（见 app/content.js）：标题索引先到，先按标题与小标题给出结果，
  // 各课程的正文到达后陆续并入；全部到齐后与完整索引的搜索结果相同
  const sd = useSearchData()
  const index = useMemo(() => (sd.titleData ? mergeSearch(sd.titleData, (c) => sd.text[c]) : NONE), [sd.version]) // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState('')
  // 记住所选结果本身而不是序号：正文陆续到达、结果增加时，所选的仍是同一条
  const [selKey, setSelKey] = useState(null)
  const input = useRef(null)
  const list = useRef(null)
  const results = useMemo(() => search(index, q), [index, q])
  const sel = Math.max(0, selKey == null ? 0 : results.findIndex((r) => keyOf(r) === selKey))
  const setSel = (i) => setSelKey(results[i] ? keyOf(results[i]) : null)
  const pending = sd.total - sd.loaded - sd.failed

  useEffect(() => {
    input.current?.focus()
    document.documentElement.classList.add('lod-noscroll')
    return () => document.documentElement.classList.remove('lod-noscroll')
  }, [])
  useEffect(() => setSelKey(null), [q])
  useEffect(() => {
    list.current?.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const go = (r) => {
    onClose()
    location.hash = href(r.page.r, r.sec.a).slice(1)
  }
  const onKey = (e) => {
    if (e.key === 'ArrowDown' && results.length) {
      e.preventDefault()
      setSel((sel + 1) % results.length)
    } else if (e.key === 'ArrowUp' && results.length) {
      e.preventDefault()
      setSel((sel - 1 + results.length) % results.length)
    } else if (e.key === 'Enter' && results[sel]) {
      e.preventDefault()
      go(results[sel])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  return (
    <div className="lod-search" role="dialog" aria-modal="true" aria-label="搜索">
      <div className="lod-search-mask" onClick={onClose} />
      <div className="lod-search-panel">
        <div className="lod-search-bar">
          <IconSearch />
          <input
            ref={input}
            className="lod-search-input"
            type="text"
            placeholder="搜索全部课程的标题与正文"
            aria-label="搜索全部课程的标题与正文"
            autoComplete="off"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
          />
          <button type="button" className="lod-search-close" onClick={onClose}>
            关闭
          </button>
        </div>
        {sd.titles === 'ready' && pending > 0 && (
          <div className="lod-search-status" role="status">
            <span className="lod-search-progress" style={{ width: `${(100 * sd.loaded) / sd.total}%` }} aria-hidden="true" />
            <span>
              正在加载正文（已加载 {sd.loaded} / {sd.total}），已显示标题与小标题中的结果，正文中的结果将陆续补充。
            </span>
          </div>
        )}
        {sd.titles === 'ready' && pending === 0 && sd.failed > 0 && (
          <div className="lod-search-status is-failed" role="status">
            <span>{failedText(sd.failedOf)}</span>
            <button type="button" className="lod-btn" onClick={requestSearch}>
              重试
            </button>
          </div>
        )}
        <div className="lod-search-list" role="listbox" ref={list}>
          {sd.titles === 'loading' && <p className="lod-search-empty">正在加载搜索索引……</p>}
          {sd.titles === 'failed' && (
            <div className="lod-search-empty lod-load-failed">
              <p>无法加载搜索索引。</p>
              <button type="button" className="lod-btn" onClick={requestSearch}>
                重试
              </button>
            </div>
          )}
          {sd.titles === 'ready' && !q.trim() && <p className="lod-search-empty">输入关键词，搜索全部课程的标题与正文。</p>}
          {sd.titles === 'ready' && q.trim() && !results.length && (
            <p className="lod-search-empty">{pending > 0 ? '标题与小标题中暂无结果，正在搜索正文……' : '无相关结果。'}</p>
          )}
          {results.map((r, i) => (
            <a
              key={keyOf(r)}
              className={`lod-search-item${i === sel ? ' is-selected' : ''}`}
              href={href(r.page.r, r.sec.a)}
              role="option"
              aria-selected={i === sel}
              onMouseMove={() => i !== sel && setSel(i)}
              onClick={(e) => {
                e.preventDefault()
                go(r)
              }}
            >
              <span className="lod-search-path">
                {r.page.c}
                {r.page.stub ? '　未编写' : ''}
              </span>
              <span className="lod-search-title">
                {r.page.t}
                {r.sec.h && (
                  <>
                    <span className="lod-search-sep"> › </span>
                    {r.sec.h}
                  </>
                )}
              </span>
              {r.sec.x && (
                <span className="lod-search-snippet">
                  {snippet(r.sec.x, q).map((p, j) => (p.hit ? <mark key={j}>{p.text}</mark> : <span key={j}>{p.text}</span>))}
                </span>
              )}
            </a>
          ))}
        </div>
        <div className="lod-search-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> 切换
          </span>
          <span>
            <kbd>Enter</kbd> 打开
          </span>
          <span>
            <kbd>Esc</kbd> 关闭
          </span>
        </div>
      </div>
    </div>
  )
}
