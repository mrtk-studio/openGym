import { fmtNum, fmtDate } from '../../lib/format.js'

// The last sessions as bars, the newest in progress blue. Loads sit close together, so the bars
// show the spread between them, not their share of the load.   points  [{ d, y }]
export default function ProgressBars({ points }) {
  const ys = points.map(p => p.y), lo = Math.min(...ys), hi = Math.max(...ys)
  const height = y => (hi > lo ? 45 + ((y - lo) / (hi - lo)) * 55 : 100)
  return <span className="m1-pg-bars" aria-hidden="true">
    {points.map((p, i) => <span key={i} title={fmtDate(p.d, true)}><em>{fmtNum(p.y)}</em><i style={{ height: height(p.y) + '%' }} /></span>)}
  </span>
}
