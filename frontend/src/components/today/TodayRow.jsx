import Icon from '../Icon.jsx'

/** One fact on one line of Today. It is a button only when there is somewhere to go. */
export default function TodayRow({ label, value, sub, onClick }) {
  const body = <>
    <span className="td-row-l">{label}</span>
    {(value || sub || onClick) && <span className="td-row-v">
      <span>{value}{sub && <small>{sub}</small>}</span>
      {onClick && <Icon name="chevronRight" className="chev" />}
    </span>}
  </>
  return onClick ? <button type="button" className={value || sub ? 'td-row' : 'td-row td-bare'} onClick={onClick}>{body}</button> : <div className="td-row">{body}</div>
}
