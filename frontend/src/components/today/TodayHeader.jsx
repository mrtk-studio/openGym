import Icon from '../Icon.jsx'
import { t } from '../../lib/i18n.js'

// The top of Today: the greeting with the date under it, Settings on the right and, signed in, your
// initial, which opens the account page. Props only — the connection dot, the names and the
// navigation come from Home.
export default function TodayHeader({ title, dateLabel, initial, trouble, onSettings, onAccount }) {
  return <div className="hdr today-hdr">
    <div>
      <h1>{title}</h1>
      <div className="today-date">{dateLabel}</div>
    </div>
    <div className="today-hdr-acts">
      <button className="iconbtn" onClick={onSettings} aria-label={trouble ? t('Settings') + ', ' + t('Connection problem') : t('Settings')}>
        <Icon name="slider" />{trouble && <span className="tab-dot" aria-hidden="true" />}
      </button>
      {initial && <button className="iconbtn today-me" onClick={onAccount} aria-label={t('Account')}>{initial}</button>}
    </div>
  </div>
}
