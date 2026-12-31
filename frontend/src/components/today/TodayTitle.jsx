import { t } from '../../lib/i18n.js'

// Joined names up to this long read as one title; beyond it each routine gets its own line, so
// nothing needed to understand what is being started is ever cut off.
const JOIN_MAX = 22

/** What today is, in a title and one line. */
export default function TodayTitle({ names, done, detail }) {
  const joined = names.join(' + ')
  const stacked = names.length > 1 && joined.length > JOIN_MAX
  const say = (s, last) => (done && last ? t('{0}, done', s) : s)
  return <div className="td-head">
    <h1 className={'td-title' + (joined.length > JOIN_MAX ? ' long' : '')}>
      {stacked ? names.map((n, i) => <span key={i}>{(i ? '+ ' : '') + say(n, i === names.length - 1)}</span>) : say(joined, true)}
    </h1>
    {detail && <p className="td-detail">{detail}</p>}
  </div>
}
