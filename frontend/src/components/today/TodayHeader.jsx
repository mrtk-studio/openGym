import Icon from '../Icon.jsx'
import { t } from '../../lib/i18n.js'

// The top of Today: the date, Settings and, signed in, your initial, which opens the account page.
// Props only: the connection dot, the names and the navigation come from Home, as does `deco`, the
// season's ornament if there is one.
export default function TodayHeader({ dateLabel, initial, trouble, onSettings, onAccount, deco }) {
  return <div className="hdr today-hdr">
    {deco}
    <p className="today-date">{dateLabel}</p>
    <div className="today-hdr-acts">
      <button className="iconbtn" data-tour="settings-gear" onClick={onSettings} aria-label={trouble ? t('Settings') + ', ' + t('Connection problem') : t('Settings')}>
        <Icon name="slider" />{trouble && <span className="tab-dot" aria-hidden="true" />}
      </button>
      {initial && <button className="iconbtn today-me" onClick={onAccount} aria-label={t('Account')}>{initial}</button>}
    </div>
  </div>
}
