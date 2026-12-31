import { t } from '../../lib/i18n.js'
import Icon from '../Icon.jsx'

// The open set (Cards): the only one with controls. Everything here is handed in by the exercise
// block and is the row's own (the numbers, the effort, plates, bands, drops), so it holds no
// workout state; what completes the set is the button at the foot of the screen (WorkoutDock).
//
//   fields    [{ key, unit, control }]   the big number with minus and plus, and the word under it
//   lastTime  what it is held against    effort   { label, onOpen }
//   onMenu    the set's own menu         onUndo   a finished set only: back to not done
export default function SetPanel({ title, say, lastTime, fields = [], effort, children, onMenu, menuSay, onUndo, guard, innerRef }) {
  return <div ref={innerRef} className="wk-panel" role="group" aria-label={say || title} tabIndex={-1} data-tour="set" onClickCapture={guard}>
    <div className="wk-panel-h">
      <span className="wk-panel-t">{title}</span>
      {lastTime}
      <button type="button" className="wk-panel-m" aria-label={menuSay} title={t('More')} onClick={onMenu}><Icon name="more" /></button>
    </div>
    {fields.length > 0 && <div className={'wk-fields n' + fields.length}>
      {fields.map(f => <div key={f.key} className={'wk-field ' + f.key}>{f.control}<span className="wk-unit" aria-hidden="true">{f.unit}</span></div>)}
    </div>}
    {children}
    {effort && <button type="button" className="wk-quiet" onClick={effort.onOpen}>{effort.label}</button>}
    {onUndo && <button type="button" className="wk-quiet" onClick={onUndo}>{t('Mark as not done')}</button>}
  </div>
}
