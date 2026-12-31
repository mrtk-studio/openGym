import { useLayoutEffect, useRef, useState } from 'react'
import { t } from '../../lib/i18n.js'
import Icon from '../Icon.jsx'
import Media from '../Media.jsx'
import { isCustomEx } from '../../lib/exercises.js'
import { mediaOf } from '../../lib/media-refs.js'

// An exercise's animation in Cards: large enough to follow, and it gives way on a short screen before
// the set does. A catalogue animation has a round pause button on it, and a tap on the picture opens
// the exercise's details. Your own photo or clip sits whole in a strip with Expand and Minimize, because a long clip
// needs its own controls; whether it is open is this card's business and is not remembered. The
// Animations setting (Full / Small / Off) is the preference, and Small and Off never come through here.
// What the header, the name and the open set need, in px, so the set is on screen without scrolling.
// The picture gets what is left over the button at the foot (index.css .m1-media.fit). Measured to the
// top of the list and not to the open set, or the picture would change size with every set done.
const OPEN_SET = 240
function useRoomForSet(ref, id) {
  const [rest, setRest] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current, list = el?.parentElement?.querySelector('.wk-sets')
    if (!list) return
    const measure = () => {
      const m = el.getBoundingClientRect(), a = list.getBoundingClientRect()
      if (a.height > 0) setRest(Math.round(m.top + window.scrollY + a.top - m.bottom) + OPEN_SET)
    }
    measure()
    document.fonts?.ready?.then(measure)
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [id])
  return rest > 0 ? { className: ' fit', style: { '--m1-rest': rest + 'px' } } : { className: '' }
}

export default function WorkoutMediaPeek({ ex, onOpen }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const fit = useRoomForSet(ref, ex.id)
  // A link and nothing else is already a one-line card: no strip to expand.
  if (isCustomEx(ex) && !mediaOf(ex)) return <Media ex={ex} />
  if (!isCustomEx(ex)) return <div ref={ref} className={'m1-media' + fit.className} style={fit.style}><Media ex={ex} player onOpen={onOpen} /></div>
  return <div className={'m1-media own' + (open ? ' open' : '')}>
    <Media ex={ex} />
    <button type="button" className="giftoggle" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      <Icon name={open ? 'minimize' : 'expand'} />{open ? t('Minimize') : t('Expand')}
    </button>
  </div>
}
