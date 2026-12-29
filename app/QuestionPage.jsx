// 问题页（综合解答）：一个提问涉及几门课程或几节时，直接回答这个提问，并按学习顺序列出组成解答的各节。
// 正文与节一样渲染，二级小标题是知识点（记录键 questions:<ID>）；学习路径由各节的提问记录得出（lib/footprint.mjs 的 questionTracks）。
import { useMemo, useRef } from 'react'
import content from 'virtual:lod-content'
import { href } from './route.js'
import { useProgress } from './progress-store.js'
import { KnowledgePoints } from './Progress.jsx'
import { QuestionPath } from './Footprint.jsx'
import { questionTracks } from '../lib/footprint.mjs'
import { dayKey } from '../lib/progress.mjs'

const md = (day) => `${Number(day.slice(0, 4))} 年 ${Number(day.slice(5, 7))} 月 ${Number(day.slice(8))} 日`
const STATE = { open: '尚未开始', learning: '学习中', resolved: '已解决', shelved: '暂时搁置' }

function Head({ question }) {
  return (
    <>
      <p className="lod-crumb">
        <a href={href('footprint')}>学习足迹</a>
        <span aria-hidden="true">›</span>
        <span>综合解答</span>
      </p>
      <h1 className="lod-sec-title">{question.title}</h1>
      <figure className="lod-qpage-ask">
        <blockquote className="lod-qtext">{question.q}</blockquote>
        <figcaption>{md(question.date)}的提问</figcaption>
      </figure>
    </>
  )
}

export function QuestionLoading({ question, failed, retry }) {
  return (
    <article className="lod-page lod-section lod-qpage">
      <Head question={question} />
      {failed ? (
        <div className="lod-load-failed" role="alert">
          <p>无法加载此页内容。</p>
          <button type="button" className="lod-btn" onClick={retry}>
            重试
          </button>
        </div>
      ) : (
        <p className="lod-loading" role="status">
          正在加载此页内容……
        </p>
      )}
    </article>
  )
}

export function QuestionPage({ question, html }) {
  const docRef = useRef(null)
  const progress = useProgress()
  const today = dayKey(new Date())
  const track = useMemo(
    () => questionTracks(content.courses, progress, today, content.questions).find((t) => t.places.some((p) => p.route === question.route)),
    [progress, today, question.route],
  )
  const parts = track ? track.places.filter((p) => p.role !== 'summary') : []
  return (
    <article className="lod-page lod-section lod-qpage">
      <Head question={question} />
      <div className="lod-doc" ref={docRef} dangerouslySetInnerHTML={{ __html: html }} />
      <KnowledgePoints route={question.route} section={question} docRef={docRef} html={html} />
      <footer className="lod-sec-foot">
        <section aria-labelledby="lod-qpage-path">
          <h2 id="lod-qpage-path">学习路径</h2>
          {parts.length > 0 ? (
            <>
              <p className="lod-qpage-note">
                组成本解答的各部分分别在以下各节中讲解，按顺序阅读即可。
                {track && `此提问${STATE[track.status]}${track.total > 0 ? `，已学会 ${track.learned}/${track.total} 个知识点` : ''}。`}
              </p>
              <QuestionPath places={parts} label="组成本解答的各节，按学习顺序排列" />
            </>
          ) : (
            <p className="lod-qpage-note">暂无与此提问对应的节。</p>
          )}
        </section>
      </footer>
    </article>
  )
}
