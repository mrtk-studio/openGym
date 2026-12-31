// The small pieces of the Goals screens.
import { useId, useState } from 'react'
import { goals } from '../../lib/goals/live.ts'
import { partDone, progressOf, statusOf } from '../../lib/goals/rules.js'
import { t } from '../../lib/i18n.js'
import { useUI } from '../../store/useUI.js'
import { progressText, statusText } from './words.ts'
import './goals.css'

export const Pill = ({ tone = '', className = '', ...rest }) => <button type="button" className={`fd-pill ${tone} ${className}`} {...rest} />

/** Decoration for the number beside it. */
export const ProgressLine = ({ part }) => <span className="gx-bar" aria-hidden="true"><i style={{ width: part * 100 + '%' }} /></span>

/** One goal in a list: its name and distance, then its status and a plain bar. */
export function GoalLine({ goal: { id, doc }, today, onOpen }) {
  const status = statusText(statusOf(doc, today), doc.unit)
  return <button type="button" className="gx-line" onClick={() => onOpen(id)}>
    <span className="gx-line-t"><span>{doc.name}</span><span className="fd-num">{progressText(progressOf(doc), doc.kind, doc.unit)}</span></span>
    <span className="gx-line-b"><ProgressLine part={partDone(doc)} />{status && <span className="fd-num">{status}</span>}</span>
  </button>
}

export function DateField({ label, value, onChange, min, max, error }) {
  const id = useId()
  return <div className="fd-field">
    <label htmlFor={id}>{label}</label>
    <div className="fd-input"><input id={id} type="date" value={value} min={min} max={max} onChange={e => onChange(e.target.value)}
      aria-invalid={error ? true : undefined} aria-describedby={error ? id + '-e' : undefined} /></div>
    {error && <p id={id + '-e'} className="fd-err">{error}</p>}
  </div>
}
export function NoteField({ label, value, onChange }) {
  const id = useId()
  return <div className="fd-field">
    <label htmlFor={id}>{label}</label>
    <div className="fd-input"><textarea id={id} rows={2} maxLength={2000} value={value} onChange={e => onChange(e.target.value)} /></div>
  </div>
}

/** Sends one change at a time. `failed` is why the last one was not saved, until the next try. */
export function useSaver() {
  const [state, set] = useState({ busy: false, failed: null })
  const save = async (cmd, then) => {
    if (state.busy) return null
    set({ busy: true, failed: null })
    const sent = await goals.send(cmd)
    const saved = sent === 'ok' || sent === 'before'
    set({ busy: false, failed: saved ? null : sent })
    if (sent === 'before') useUI.getState().toast(t('Your first try was saved after all. You can change it in the goal.'), { ms: 5000 })
    if (saved) then?.(sent)
    return sent
  }
  return { ...state, save, clear: () => set({ busy: false, failed: null }) }
}
export const failText = failed => ({
  offline: t('Not saved, the server did not answer. What you entered is still here.'),
  changed: t('Not saved: somebody changed this meanwhile. This is how it stands now.'),
  refused: t('Not saved: this is no longer possible. The goal may have changed.')
})[failed] ?? null

/** Said beside the button, so a failed save is seen where it was pressed. */
export function SaveButton({ saver, disabled = false, onClick, message, children }) {
  const text = message ?? failText(saver.failed)
  return <div className="gx-save">
    <div role="alert">{text && <p className="gx-said">{text}</p>}</div>
    <button type={onClick ? 'button' : 'submit'} className="fd-main" disabled={disabled || saver.busy} onClick={onClick}>
      {saver.failed === 'offline' ? t('Try again') : children}
    </button>
  </div>
}
