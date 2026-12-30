import { useState } from 'react'
import { t } from '../../lib/i18n.js'
import Icon from '../Icon.jsx'
import Media from '../Media.jsx'
import { isCustomEx } from '../../lib/exercises.js'
import { mediaOf } from '../../lib/media-refs.js'

// An exercise's animation in Cards: large enough to follow, and it gives way on a short screen before
// the action does. A catalogue animation has a round pause button on it, and a tap on the picture opens
// the exercise's details. Your own photo or clip sits whole in a strip with Expand and Minimize, because a long clip
// needs its own controls; whether it is open is this card's business and is not remembered. The
// Animations setting (Full / Small / Off) is the preference, and Small and Off never come through here.
export default function WorkoutMediaPeek({ ex, onOpen }) {
  const [open, setOpen] = useState(false)
  // A link and nothing else is already a one-line card: no strip to expand.
  if (isCustomEx(ex) && !mediaOf(ex)) return <Media ex={ex} />
  if (!isCustomEx(ex)) return <div className="m1-media"><Media ex={ex} player onOpen={onOpen} /></div>
  return <div className={'m1-media own' + (open ? ' open' : '')}>
    <Media ex={ex} />
    <button type="button" className="giftoggle" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      <Icon name={open ? 'minimize' : 'expand'} />{open ? t('Minimize') : t('Expand')}
    </button>
  </div>
}
