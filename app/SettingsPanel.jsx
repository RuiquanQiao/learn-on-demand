import { useEffect, useRef } from 'react'
import { SCHEMES, FONTS, SIZES, THEMES } from './settings.js'

function Group({ legend, name, options, value, onChange, hint }) {
  return (
    <fieldset className="lod-set-group">
      <legend>{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className="lod-set-option">
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
          <span>
            <span className="lod-set-label">
              {o.label}
              {o.value === 'course' && hint ? `（${hint}）` : ''}
            </span>
            {o.note && <span className="lod-set-note">{o.note}</span>}
          </span>
        </label>
      ))}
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

export default function SettingsPanel({ settings, update, course, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const onDoc = (e) => ref.current && !ref.current.contains(e.target) && !e.target.closest('.lod-set-btn') && onClose()
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('click', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  const fontName = course && FONTS.find((f) => f.value === course.font)?.label
  return (
    <div className="lod-settings" ref={ref} role="dialog" aria-label="阅读设置">
      <div className="lod-set-head">
        <span>阅读设置</span>
        <button type="button" className="lod-set-close" onClick={onClose}>
          关闭
        </button>
      </div>
      <Group legend="配色" name="scheme" options={SCHEMES} value={settings.scheme} onChange={(v) => update({ scheme: v })} />
      <Group
        legend="正文字体"
        name="font"
        options={FONTS}
        value={settings.font}
        onChange={(v) => update({ font: v })}
        hint={fontName ? `本课程为${fontName}` : ''}
      />
      <Segmented legend="字号" name="size" options={SIZES} value={settings.size} onChange={(v) => update({ size: v })} />
      <Segmented legend="外观" name="theme" options={THEMES} value={settings.theme} onChange={(v) => update({ theme: v })} />
      <p className="lod-set-foot">设置保存在当前浏览器中。</p>
    </div>
  )
}
