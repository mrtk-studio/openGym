import Icon from '../Icon.jsx'

// One set as a line (Cards): its name, its numbers and a check once it is done. A tap opens it.
// `say` is the whole line for a screen reader; `marks` are the small signs beside the name.
export default function SetLine({ title, value, say, done, marks, onOpen }) {
  return <button type="button" className={'wk-line' + (done ? ' done' : '')} aria-label={say} onClick={onOpen}>
    <span className="wk-line-t">{title}{marks}</span>
    <span className="wk-line-v">{value}</span>
    <span className="wk-line-c">{done && <Icon name="check" />}</span>
  </button>
}
