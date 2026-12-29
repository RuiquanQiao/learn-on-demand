import { useEffect, useRef } from 'react'
import { SCHEMES, FONTS, SIZES, THEMES, LANGS, DEFAULTS } from './settings.js'
import { ui, LOCALES } from './i18n.js'
import { IconButton, IconClose, IconReset } from './icons.jsx'

function Group({ legend, name, options, labels, notes = {}, value, onChange, tiles = false, courseNote, courseColor }) {
  return (
    <fieldset className="lod-set-group">
      <legend>{legend}</legend>
      <div className={`lod-set-list${tiles ? ' is-tiles' : ''}`}>
        {options.map((o) => {
          const note = o.value === 'course' && courseNote ? courseNote : notes[o.value]
          const swatch = o.value === 'course' && courseColor ? [courseColor] : o.swatch
          return (
            <label key={o.value} className="lod-set-option">
              <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
              <span className="lod-set-label">{labels[o.value]}</span>
              {note && <span className="lod-set-note">{note}</span>}
              {swatch && (
                <span className="lod-set-swatch" aria-hidden="true">
                  {swatch.map((c) => (
                    <i key={c} style={{ '--c': c }} />
                  ))}
                </span>
              )}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

function Segmented({ legend, name, options, labels, value, onChange }) {
  return (
    <fieldset className="lod-set-group">
      <legend>{legend}</legend>
      <div className="lod-seg" role="radiogroup" aria-label={legend}>
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{labels[o.value]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** 阅读设置：按使用频率排列，常改的外观、字号在前，正文字体、配色在后，界面语言通常只设一次，排在最后 */
export default function SettingsPanel({ settings, update, course, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const onDoc = (e) => ref.current && !ref.current.contains(e.target) && !e.target.closest('.lod-set-btn') && onClose()
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      onClose()
      document.querySelector('.lod-set-btn')?.focus()
    }
    document.addEventListener('click', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  const t = ui.settings
  const fontName = course && t.fonts[course.font]
  // 各种语言以其自身的文字列出，看不懂当前界面的读者也能认出
  const langs = { auto: t.langAuto, ...Object.fromEntries(Object.entries(LOCALES).map(([k, l]) => [k, l.langName])) }
  const isDefault = Object.keys(DEFAULTS).every((k) => settings[k] === DEFAULTS[k])
  return (
    <div className="lod-settings" ref={ref} role="dialog" aria-label={t.title}>
      <div className="lod-set-head">
        <span>{t.title}</span>
        <IconButton icon={IconReset} label={t.reset} className="lod-set-reset" disabled={isDefault} onClick={() => update(DEFAULTS)} />
        <IconButton icon={IconClose} label={ui.close} className="lod-set-close" onClick={onClose} />
      </div>
      <div className="lod-set-body">
        <Segmented legend={t.theme} name="theme" options={THEMES} labels={t.themes} value={settings.theme} onChange={(v) => update({ theme: v })} />
        <Segmented legend={t.size} name="size" options={SIZES} labels={t.sizes} value={settings.size} onChange={(v) => update({ size: v })} />
        <Group
          legend={t.font}
          name="font"
          options={FONTS}
          labels={t.fonts}
          notes={t.fontNotes}
          value={settings.font}
          onChange={(v) => update({ font: v })}
          courseNote={fontName ? t.courseFont(fontName) : ''}
        />
        <Group legend={t.scheme} name="scheme" tiles options={SCHEMES} labels={t.schemes} value={settings.scheme} onChange={(v) => update({ scheme: v })} courseColor={course?.color} />
        <Segmented legend={t.lang} name="lang" options={LANGS} labels={langs} value={settings.lang} onChange={(v) => update({ lang: v })} />
        <p className="lod-set-foot">{t.foot}</p>
      </div>
    </div>
  )
}
