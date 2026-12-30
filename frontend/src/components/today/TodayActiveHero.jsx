import Icon from '../Icon.jsx'
import Elapsed from '../Elapsed.jsx'
import { t } from '../../lib/i18n.js'
import ExerciseStrip from './ExerciseStrip.jsx'

// Beyond this many exercises one segment each gets too thin to read; the bar goes continuous.
const SEGMENTS_MAX = 12

const sizeOf = name => (name.length > 24 ? 'sm' : name.length > 14 ? 'md' : 'lg')

// Today while a session is open (views/Home.jsx, lib/today-active.js). Three presentations:
//   live      the running session — name and clock, where you are, and its exercises as pictures
//   editing   a saved workout open in the editor      } not live: no clock, no progress language,
//   backfill  a past workout being logged             } a quiet card that takes you back to it
// Presentation only. The clock is the same <Elapsed> the workout header and the tab bar show;
// Resume is Home's onPress, which goes to /workout.
//
//   name       the open session's own name (never today's schedule: another workout may be running)
//   start      its start time (live)     progress   activeProgress()     current   currentPosition()
//   exercises  its exercises, in order   onOpenExercise(ex)   a picture was tapped
export default function TodayActiveHero({ mode, name, start, progress, current, exercises, onResume, onOpenExercise }) {
  if (mode === 'editing' || mode === 'backfill') {
    return <section className="m1-hero quiet" aria-label={name}>
      <div className="m1-hero-top"><h2 className={'m1-hero-title ' + sizeOf(name)}>{name}</h2></div>
      <div className="m1-hero-meta"><span className="m1-kicker">{mode === 'editing' ? t('Editing a saved workout') : t('Log a past workout')}</span></div>
      <button className="m1-hero-cta" onClick={onResume}>
        <Icon name={mode === 'editing' ? 'pencil' : 'play'} /><span>{mode === 'editing' ? t('Edit workout') : t('Resume')}</span>
      </button>
    </section>
  }

  const { done, total, fractions } = progress
  const segmented = total > 0 && total <= SEGMENTS_MAX
  const overall = progress.sets.total ? Math.round((progress.sets.done / progress.sets.total) * 100) : 0
  const set = current?.set
  const at = current && t('Exercise {0} of {1}', current.index + 1, total)
  const where = !current ? null
    : set && !set.warmup ? t('Exercise {0} of {1}, set {2} of {3}', current.index + 1, total, set.no, set.of)
      : set ? at + ' · ' + t('Warm-up') : current.allDone ? at + ' · ' + t('All sets done') : at

  return <section className="m1-hero m1-active" aria-label={t('Workout in progress')}>
    <div className="m1-hero-top">
      <h2 className={'m1-hero-title ' + sizeOf(name)}>{name}</h2>
      {start > 0 && <span className="m1-hero-side m1-clock"><Elapsed start={start} /></span>}
    </div>
    {where && <div className="m1-hero-meta"><span className="m1-now-set">{where}</span></div>}
    {total > 0 && <div className="m1-seg" role="img" aria-label={t('{0} / {1} exercises', done, total)}>
      {segmented
        ? fractions.map((f, i) => <i key={i} className={i === current?.index ? 'now' : undefined}><b style={{ width: Math.round(f * 100) + '%' }} /></i>)
        : <i><b style={{ width: overall + '%' }} /></i>}
    </div>}
    <ExerciseStrip exercises={exercises} current={current?.index} onOpen={onOpenExercise} />
    <button className="m1-hero-cta" onClick={onResume}><Icon name="play" /><span>{t('Resume workout')}</span></button>
  </section>
}
