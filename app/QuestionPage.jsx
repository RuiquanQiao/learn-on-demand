// 问题页（综合解答）：一个提问涉及几门课程或几节时，直接回答这个提问，并按学习顺序列出组成解答的各节。
// 正文与节一样渲染，二级小标题是知识点（记录键 questions:<ID>）；学习路径由各节的提问记录得出（lib/footprint.mjs 的 questionTracks）。
import { useMemo, useRef } from 'react'
import content from 'virtual:lod-content'
import { href } from './route.js'
import { ui, locale, localizeDoc } from './i18n.js'
import { htmlLang } from '../lib/lang.mjs'
import { useProgress } from './progress-store.js'
import { KnowledgePoints } from './Progress.jsx'
import { QuestionPath } from './Footprint.jsx'
import { questionTracks } from '../lib/footprint.mjs'
import { PrivateTag } from './Private.jsx'
import { dayKey } from '../lib/progress.mjs'

function Head({ question }) {
  return (
    <>
      <p className="lod-crumb">
        <a href={href('footprint')}>{ui.nav.footprint}</a>
        <span aria-hidden="true">›</span>
        <span>{ui.question.summary}</span>
        {question.private && <PrivateTag />}
      </p>
      <h1 className="lod-sec-title" lang={htmlLang(question.lang)}>{question.title}</h1>
      <figure className="lod-qpage-ask">
        <blockquote className="lod-qtext">{question.q}</blockquote>
        <figcaption>{ui.question.askedOn(question.date)}</figcaption>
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
          <p>{ui.question.failed}</p>
          <button type="button" className="lod-btn" onClick={retry}>
            {ui.retry}
          </button>
        </div>
      ) : (
        <p className="lod-loading" role="status">
          {ui.question.loading}
        </p>
      )}
    </article>
  )
}

export function QuestionPage({ question, html: raw }) {
  const html = useMemo(() => localizeDoc(raw), [raw, locale]) // eslint-disable-line react-hooks/exhaustive-deps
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
      <div className="lod-doc" lang={htmlLang(question.lang)} ref={docRef} dangerouslySetInnerHTML={{ __html: html }} />
      <KnowledgePoints route={question.route} section={question} docRef={docRef} html={html} />
      <footer className="lod-sec-foot">
        <section aria-labelledby="lod-qpage-path">
          <h2 id="lod-qpage-path">{ui.question.pathTitle}</h2>
          {parts.length > 0 ? (
            <>
              <p className="lod-qpage-note">
                {ui.question.pathNote}
                {track && ui.question.pathState(track.status, track.learned, track.total)}
              </p>
              <QuestionPath places={parts} label={ui.question.pathLabel} />
            </>
          ) : (
            <p className="lod-qpage-note">{ui.question.pathEmpty}</p>
          )}
        </section>
      </footer>
    </article>
  )
}
