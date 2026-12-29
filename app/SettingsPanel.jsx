import { useEffect, useRef } from 'react'
import { SCHEMES, FONTS, SIZES, THEMES, DEFAULTS } from './settings.js'
import { IconButton, IconClose, IconReset } from './icons.jsx'

function Group({ legend, name, options, value, onChange, tiles = false, courseNote, courseColor }) {
  return (
    <fieldset className="lod-set-group">
      <legend>{legend}</legend>
      <div className={`lod-set-list${tiles ? ' is-tiles' : ''}`}>
        {options.map((o) => {
          const note = o.value === 'course' && courseNote ? courseNote : o.note
          const swatch = o.value === 'course' && courseColor ? [courseColor] : o.swatch
          return (
            <label key={o.value} className="lod-set-option">
              <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
              <span className="lod-set-label">{o.label}</span>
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

function Segmented({ legend, name, options, value, onChange }) {
  return (
    <fieldset className="lod-set-group">
      <legend>{legend}</legend>
      <div className="lod-seg" role="radiogroup" aria-label={legend}>
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** 阅读设置：按使用频率排列，常改的外观、字号在前，正文字体、配色在后 */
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
  const fontName = course && FONTS.find((f) => f.value === course.font)?.label
  const isDefault = Object.keys(DEFAULTS).every((k) => settings[k] === DEFAULTS[k])
  return (
    <div className="lod-settings" ref={ref} role="dialog" aria-label="阅读设置">
      <div className="lod-set-head">
        <span>阅读设置</span>
        <IconButton icon={IconReset} label="恢复默认设置" className="lod-set-reset" disabled={isDefault} onClick={() => update(DEFAULTS)} />
        <IconButton icon={IconClose} label="关闭" className="lod-set-close" onClick={onClose} />
      </div>
      <div className="lod-set-body">
        <Segmented legend="外观" name="theme" options={THEMES} value={settings.theme} onChange={(v) => update({ theme: v })} />
        <Segmented legend="字号" name="size" options={SIZES} value={settings.size} onChange={(v) => update({ size: v })} />
        <Group
          legend="正文字体"
          name="font"
          options={FONTS}
          value={settings.font}
          onChange={(v) => update({ font: v })}
          courseNote={fontName ? `本课程为${fontName}` : ''}
        />
        <Group legend="配色" name="scheme" tiles options={SCHEMES} value={settings.scheme} onChange={(v) => update({ scheme: v })} courseColor={course?.color} />
        <p className="lod-set-foot">设置保存在当前浏览器中。</p>
      </div>
    </div>
  )
}
