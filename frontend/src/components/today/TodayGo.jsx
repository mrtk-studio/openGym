import Icon from '../Icon.jsx'

// Today's one main button, always in reach above the tab bar (components/today/today.css). While a
// rest runs it stands above the timer, so neither covers the other.
export default function TodayGo({ label, icon, onClick }) {
  return <div className="today-go"><div>
    <button type="button" className="td-main" data-today-go onClick={onClick}><span>{label}</span><Icon name={icon} /></button>
  </div></div>
}
