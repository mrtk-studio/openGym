// "Last time" (or the best set) and the sets it was made of, on one line under the numbers. The head
// is the reference line's own button — the switch between last time and best set, with its text and
// accessible name — drawn as a caption; the sets are the same ones it lists, the one that matches
// the set you are on standing out. Nothing here reads history: the caller passes the labels.
//
//   head   the reference-line button node            rows    the set labels, in order
//   at     index of the set you are on, or -1        single  the sets read as one line (cardio)
const spaced = label => label.replace(/(\S)×(\S)/g, '$1 × $2')

export default function WorkoutLastTime({ head, rows, at = -1, single, dirOf }) {
  if (!head) return null
  return <div className="m1-lt">
    {head}
    {rows.length > 0 && (single
      ? <div className="m1-lt-one" aria-hidden="true"><bdi dir={dirOf(rows[0])}>{spaced(rows.join(', '))}</bdi></div>
      : <ol className="m1-lt-rows" aria-hidden="true">
        {rows.map((l, i) => <li key={i} className={i === at ? 'now' : undefined}><bdi dir={dirOf(l)}>{spaced(l)}</bdi></li>)}
      </ol>)}
  </div>
}
