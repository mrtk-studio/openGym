// The top of Plan, Progress and Exercises: a quiet title with one line under it, round buttons at
// the end; `deco` is the season's ornament. The same look as Today's (components/today/TodayHeader.jsx).
export default function ScreenHeader({ title, sub, deco, children, className = '' }) {
  return <div className={'hdr today-hdr ' + className}>
    {deco}
    <div><h1>{title}</h1>{sub && <div className="sub today-date">{sub}</div>}</div>
    <div className="hdr-actions today-hdr-acts">{children}</div>
  </div>
}
