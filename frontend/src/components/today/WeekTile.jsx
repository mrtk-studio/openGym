import { t } from '../../lib/i18n.js'
import { fmtNum } from '../../lib/format.js'
import { tappable } from '../../lib/use-sheet-keyboard.js'
import Icon from '../Icon.jsx'

// The week as a row of dates: a check is trained, the red ring is today, a dashed ring is planned.
// Under it this week's workouts against the plan (Home's weekTally); with nothing planned there is
// no denominator, so it is the count alone. The arrows browse other weeks, a day opens its sheet.
//
//   done, planned   this week's tally
//   days     [{ key, letter, label, today, state }]   state: done | noted | ovr | plan | ''
//   range    the shown week's dates once it is not this one
//   note     a line under it, once the week's plan is done
//   children stands in for the dates when a queue or a rotation runs the week
export default function WeekTile({ done, planned, days, range, onDay, onPrev, onNext, note, children }) {
  const [before, after] = (planned > 0 || done !== 1 ? t('{0} workouts this week', '\u0000') : t('{0} workout this week', '\u0000')).split('\u0000')
  const top = <div className="m1-week-top">
      <p>{range || <>{before}<b className="m1-metric">{planned > 0 ? t('{0} of {1}', fmtNum(done), fmtNum(planned)) : fmtNum(done)}</b>{after}</>}</p>
      {!children && <span className="m1-week-nav">
        <button type="button" onClick={onPrev} aria-label={t('Previous week')}><Icon name="chevronLeft" /></button>
        <button type="button" onClick={onNext} aria-label={t('Next week')}><Icon name="chevronRight" /></button>
      </span>}
    </div>
  return <section className="td-week">
    {children || <div className="week">
      {days.map(d => <div key={d.key} className={'wday' + (d.today ? ' today' : '')} aria-label={d.label} aria-current={d.today ? 'date' : undefined} {...tappable(() => onDay(d.key))}>
        <div className="lbl">{d.letter}</div>
        <div className={'td-day' + (d.state ? ' ' + d.state : '')}>{d.state === 'done' ? <Icon name="check" /> : Number(d.key.slice(8))}</div>
      </div>)}
    </div>}
    {top}
    {note && <p className="m1-week-note">{note}</p>}
  </section>
}
