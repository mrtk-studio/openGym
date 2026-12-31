import { t } from '../../lib/i18n.js'
import '../today/today.css'
import './workout-list.css'
import { REST_MAX } from '../../lib/duration.js'
import Icon from '../Icon.jsx'

const clock = sec => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')

// The foot of the workout (Cards): the one thing to press, or the rest in its place. Fixed there, so
// it is under the thumb wherever the page is scrolled. Presentation only: views/Workout.jsx decides
// what shows (lib/workout-dock.ts) and hands in the handlers.
//
//   button  { label, icon, onClick, quietly }     rest   the running rest timer, or null
//   ready   the rest has run out: said aloud, the button is back on screen
export default function WorkoutDock({ button, rest, ready, guard, onAdjust, onAdd, onResume, onSkip }) {
  return <div className="wk-dock" onClickCapture={guard}>
    <span className="vh" role="status">{ready ? t('Ready') : ''}</span>
    {rest ? <section className="wk-rest" data-tour="rest" aria-label={t('Rest timer')}>
      <button type="button" className="wk-rest-t" onClick={onAdjust} aria-label={clock(rest.left) + '. ' + t('Change the time left')}>
        <span>{rest.kind === 'switch' ? t('Switch sides') : rest.paused ? t('Paused') : t('Rest')}</span>
        <b>{clock(rest.left)}</b>
      </button>
      {rest.paused
        ? <button type="button" className="wk-rest-b" onClick={onResume}>{t('Resume')}</button>
        : <button type="button" className="wk-rest-b" disabled={rest.left >= REST_MAX} onClick={onAdd}
          aria-label={t('More time') + ', ' + t('{0} seconds', 30)}>{t('+{0} s', 30)}</button>}
      <button type="button" className="wk-rest-b skip" onClick={onSkip}>{t('Skip')}</button>
    </section> : button && <button type="button" className="td-main" data-tour="tick" data-dock={button.kind} onClick={button.onClick}>
      <span>{button.label}</span><Icon name={button.icon} />
    </button>}
  </div>
}
