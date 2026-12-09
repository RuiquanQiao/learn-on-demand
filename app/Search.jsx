import { useEffect, useMemo, useRef, useState } from 'react'
import { search, snippet } from '../lib/search-index.mjs'
import { href } from './route.js'
import { IconSearch } from './icons.jsx'
import { useLazy } from './content.js'

const NONE = []

export default function Search({ onClose }) {
  // 搜索索引在第一次打开搜索时加载（见 app/content.js）
  const lazy = useLazy('search')
  const index = lazy.data || NONE
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const input = useRef(null)
  const list = useRef(null)
  const results = useMemo(() => search(index, q), [index, q])

  useEffect(() => {
    input.current?.focus()
    document.documentElement.classList.add('lod-noscroll')
    return () => document.documentElement.classList.remove('lod-noscroll')
  }, [])
  useEffect(() => setSel(0), [q])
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
        <div className="lod-search-list" role="listbox" ref={list}>
          {lazy.state === 'loading' && <p className="lod-search-empty">正在加载搜索索引……</p>}
          {lazy.state === 'failed' && (
            <div className="lod-search-empty lod-load-failed">
              <p>无法加载搜索索引。</p>
              <button type="button" className="lod-btn" onClick={lazy.retry}>
                重试
              </button>
            </div>
          )}
          {lazy.state === 'ready' && !q.trim() && <p className="lod-search-empty">输入关键词，搜索全部课程的标题与正文。</p>}
          {lazy.state === 'ready' && q.trim() && !results.length && <p className="lod-search-empty">无相关结果。</p>}
          {results.map((r, i) => (
            <a
              key={r.page.r + '#' + r.sec.a}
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
