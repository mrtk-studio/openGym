// What the food diary and the goals are entered with: fields, choices, round buttons, Undo. They draw
// what they are given. Their styles (fd-) are in food/food.css.
import { useId } from 'react'
import { t } from '../lib/i18n.js'
import { useUI } from '../store/useUI.js'
import Icon from './Icon.jsx'
import './food/food.css'

export function undoToast(msg, undo) {
  // The keyboard would hide it, and there is nothing left to type.
  document.activeElement?.blur?.()
  useUI.getState().toast(msg, { action: t('Undo'), onAction: undo })
}

export function Field({ label, value, onChange, suffix, inputMode = 'text', error, ...rest }) {
  const id = useId()
  return <div className="fd-field">
    <label htmlFor={id}>{label}</label>
    <div className="fd-input">
      <input id={id} value={value} onChange={e => onChange(e.target.value)} inputMode={inputMode} autoComplete="off"
        aria-invalid={error ? true : undefined} aria-describedby={error ? id + '-e' : undefined} {...rest} />
      {suffix && <span>{suffix}</span>}
    </div>
    {error && <p id={id + '-e'} className="fd-err">{error}</p>}
  </div>
}

/** A short set of choices, one picked. */
export function Pills({ label, options, value, onChange }) {
  return <div role="group" aria-label={label} className="fd-field">
    <p aria-hidden="true">{label}</p>
    <div className="fd-pills">
      {options.map(o => <button key={o.id} type="button" className={'fd-pill' + (o.id === value ? ' on' : '')} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  </div>
}

export const RoundButton = ({ icon, label, className = '', ...rest }) =>
  <button type="button" className={'fd-round ' + className} aria-label={label} {...rest}><Icon name={icon} /></button>
