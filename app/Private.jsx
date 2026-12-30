// 私密内容的界面：顶栏的锁形按钮、解锁与重新锁定的对话框、课程上的「私密」标记。解密与保存见 app/private.js。
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import content from './content.js'
import { unlock, lock } from './private.js'
import { lockScroll } from './Popover.jsx'
import { IconButton, IconClose, IconLock, IconUnlock, IconEye, IconEyeOff } from './icons.jsx'
import { ui } from './i18n.js'

/** 线上版本含私密内容时才有；本地网页与没有私密课程的网站为 undefined */
export const sealed = content.sealed
/** 有内容尚未解锁 */
export const isLocked = !!sealed && !sealed.open

/* ---------- 对话框的开关：顶栏、首页、未找到页面共用一个对话框 ---------- */
let open = !!sealed?.failed // 已有密钥但加载失败时，直接说明原因
const listeners = new Set()
const setOpen = (v) => {
  open = v
  listeners.forEach((f) => f())
}
const useOpen = () => useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), () => open)

export function LockButton() {
  const shown = useOpen()
  if (!sealed) return null
  return <IconButton icon={isLocked ? IconLock : IconUnlock} label={isLocked ? ui.lock.unlockTitle : ui.lock.openTitle} className="lod-lock-btn" aria-haspopup="dialog" aria-expanded={shown} onClick={() => setOpen(true)} />
}

/** 页面中的解锁入口：一句说明与一个按钮 */
export function LockedNotice({ text }) {
  if (!isLocked) return null
  return (
    <div className="lod-locked">
      <span className="lod-locked-text">
        <IconLock size="text" />
        <span>{text}</span>
      </span>
      <button type="button" className="lod-btn" onClick={() => setOpen(true)}>
        {ui.lock.unlock}
      </button>
    </div>
  )
}

/** 私密课程的标记，解锁后与本地网页中显示 */
export function PrivateTag() {
  return (
    <span className="lod-private-tag">
      <IconLock size="mark" />
      {ui.lock.tag}
    </span>
  )
}

export function LockDialog() {
  return useOpen() ? <Dialog /> : null
}

function Dialog() {
  const ref = useRef(null)
  const opener = useRef(document.activeElement)
  const close = () => {
    setOpen(false)
    // 打开它的按钮可能已不在页面中，此时焦点回到顶栏的锁形按钮
    const el = opener.current
    ;(el?.isConnected && el !== document.body ? el : document.querySelector('.lod-lock-btn'))?.focus()
  }
  useEffect(() => {
    ;(ref.current.querySelector('input') || ref.current.querySelector('.lod-btn')).focus()
    return lockScroll()
  }, [])
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'Tab') {
      // 焦点留在对话框内
      const all = [...ref.current.querySelectorAll('button, input')].filter((x) => !x.disabled)
      const i = all.indexOf(document.activeElement)
      if (e.shiftKey && i <= 0) (e.preventDefault(), all.at(-1).focus())
      else if (!e.shiftKey && i === all.length - 1) (e.preventDefault(), all[0].focus())
    }
    e.stopPropagation() // 对话框打开时，全站快捷键（/、Ctrl K）不起作用
  }
  const title = sealed.open ? ui.lock.openTitle : ui.lock.unlockTitle
  return (
    <div className="lod-lock" onKeyDown={onKeyDown}>
      <div className="lod-search-mask" onClick={close} />
      <div className="lod-lock-panel" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="lod-panel-head lod-lock-head">
          <span>{title}</span>
          <IconButton icon={IconClose} label={ui.close} onClick={close} />
        </div>
        {sealed.open ? <Unlocked /> : sealed.failed ? <Failed /> : <Form />}
      </div>
    </div>
  )
}

function Form() {
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [remember, setRemember] = useState(false)
  const [state, setState] = useState('idle') // idle、busy，或 unlock 返回的失败原因
  const input = useRef(null)
  const busy = state === 'busy' || state === 'ok'
  const error = ui.lock.errors[state]
  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setState('busy')
    const result = await unlock(password, remember)
    setState(result)
    if (result !== 'ok') input.current?.focus()
    if (result === 'wrong') input.current?.select()
  }
  return (
    <form className="lod-lock-body" noValidate onSubmit={submit}>
      <p>{ui.lock.intro}</p>
      <label className="lod-lock-label" htmlFor="lod-lock-input">
        {ui.lock.password}
      </label>
      <div className={`lod-lock-field${error ? ' is-error' : ''}`}>
        <input
          id="lod-lock-input"
          ref={input}
          type={visible ? 'text' : 'password'}
          autoComplete="current-password"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={password}
          readOnly={busy}
          aria-invalid={!!error}
          aria-describedby="lod-lock-msg"
          onChange={(e) => {
            setPassword(e.target.value)
            if (!busy) setState('idle')
          }}
        />
        <IconButton icon={visible ? IconEyeOff : IconEye} label={visible ? ui.lock.hide : ui.lock.show} onClick={() => setVisible(!visible)} />
      </div>
      <p id="lod-lock-msg" className="lod-lock-msg" role="alert">
        {error}
      </p>
      <button type="button" role="checkbox" className="lod-known-btn lod-lock-remember" aria-checked={remember} disabled={busy} onClick={() => setRemember(!remember)}
        onKeyDown={(e) => {
          // 与表单中的复选框一致：空格切换，回车提交
          if (e.key !== 'Enter') return
          e.preventDefault()
          e.currentTarget.form.requestSubmit()
        }}
      >
        <span className="lod-known-mark" aria-hidden="true" />
        {ui.lock.remember}
      </button>
      <p className="lod-lock-note">{remember ? ui.lock.rememberOn : ui.lock.rememberOff}</p>
      <div className="lod-lock-actions">
        <button type="submit" className="lod-btn is-primary" aria-disabled={busy}>
          {busy ? ui.lock.checking : ui.lock.unlock}
        </button>
      </div>
    </form>
  )
}

function Unlocked() {
  return (
    <div className="lod-lock-body">
      <p>{sealed.remembered ? ui.lock.openRemembered : ui.lock.openSession}</p>
      <p className="lod-lock-note">{ui.lock.lockNote}</p>
      <div className="lod-lock-actions">
        <button type="button" className="lod-btn is-primary" onClick={lock}>
          {ui.lock.lock}
        </button>
      </div>
    </div>
  )
}

function Failed() {
  return (
    <div className="lod-lock-body">
      <p role="alert">{ui.lock.failed}</p>
      <div className="lod-lock-actions">
        <button type="button" className="lod-btn is-primary" onClick={() => location.reload()}>
          {ui.retry}
        </button>
      </div>
    </div>
  )
}
