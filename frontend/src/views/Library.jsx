import { useDeferredValue, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { EXDB, BODYPARTS, allExercises, byCategory, searchExercises, similarExercises } from '../lib/exercises.js'
import { MUSCLE_NAME } from '../lib/muscles.js'
import { activeProfile, exAvailable } from '../lib/equipment.js'
import { bestWeightFor } from '../lib/history.js'
import { fmtNum, exCount } from '../lib/format.js'
import { t, tn, exerciseNameFor, exerciseNameClass } from '../lib/i18n.js'
import { Thumb } from '../components/Media.jsx'
import { useUI } from '../store/useUI.js'
import ScreenHeader from '../components/ScreenHeader.jsx'
import FilterSheet from '../components/library/FilterSheet.jsx'
import { useM1Canvas } from '../lib/use-m1-canvas.js'
import { exerciseDetailSheet, addToRoutineSheet, customExSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import ExerciseViewToggle from '../components/ExerciseViewToggle.jsx'
import { Button } from '../components/ui.jsx'
import { tappable, useRevealActiveChip } from '../lib/use-sheet-keyboard.js'
import { useAutoMore } from '../lib/use-auto-more.js'
import { isFav, sortFavouritesFirst, sortYoursFirst, usageOf } from '../lib/favourites.js'

// The chip that shows your favourites sits in the row of body parts, so it needs a value no body part has.
const FAV = 'favourites'
// The body parts people look for first, then the rest.
const FIRST = ['chest', 'back', 'shoulders', 'upper arms', 'upper legs', 'waist']
const PARTS = [...FIRST.filter(b => BODYPARTS.includes(b)), ...BODYPARTS.filter(b => !FIRST.includes(b))]
// "Create your own" comes after this many results: in sight without scrolling to the end of 5,000.
const OWN_AT = 6

export default function Library() {
  const nav = useNavigate()
  useM1Canvas()
  const S = useStore(s => s.S)
  const [q, setQ] = useState('')
  const [bp, setBp] = useState('')
  const [eq, setEq] = useState([])                // any number of equipments, from the filter sheet
  const [cat, setCat] = useState('')
  const [showAll, setShowAll] = useState(false)   // ignore the active equipment profile for this session
  const [shown, setShown] = useState(40)
  const bpStrip = useRef(null)
  const moreRef = useAutoMore(() => setShown(s => s + 40))
  const profile = activeProfile(S)
  // Your own exercises, counted the way the list below shows them (allExercises puts every
  // custom entry in front of the catalogue; deleting one removes it from customEx outright).
  const ownCount = (S.customEx || []).filter(c => c && c.id).length
  const inBp = e => !bp || (bp === FAV ? isFav(S, e.id) : e.bp === bp)
  const inPart = searchExercises(allExercises(S).filter(inBp), q)
  // Kind of exercise (strength, stretching, cardio...), the same fallback as equipment below: a
  // choice the search or body part has narrowed away is ignored for now, never a dead end.
  const { on: catOn, list: base } = byCategory(inPart, cat)
  const available = e => !profile || showAll || exAvailable(S, e)
  const eqFiltered = base.filter(available)
  // Drop the equipment filter if the search narrowed it away, so you never hit a dead end.
  const present = new Set(eqFiltered.map(e => e.eq))
  const eqOn = eq.filter(x => present.has(x))
  // Favourites float to the top of whatever the filters left (issue #6), the rest keeps its order;
  // while searching, and on the open list, the exercises you have logged or planned follow right
  // after them: the page starts with what you train, not with the first names of the alphabet.
  const narrowedList = eqOn.length ? eqFiltered.filter(e => eqOn.includes(e.eq)) : eqFiltered
  const yours = !!q.trim() || !bp
  const usage = useMemo(() => (yours ? usageOf(S) : null), [yours, S.routines, S.workouts])
  const f = usage ? sortYoursFirst(narrowedList, S, usage) : sortFavouritesFirst(narrowedList, S)
  useRevealActiveChip(bpStrip, bp)
  // A live count at the end of the search field while a search or filter narrows the list
  // (idea and first version: GitLab !31) — how many are left, before scrolling to find out.
  const filters = eqOn.length + (catOn ? 1 : 0)
  const narrowed = !!(q.trim() || bp || filters)
  // Close but not exact (a typo too many, most of the words, a similar name), under the results
  // once they are all on screen, so a search almost never ends on "No match".
  // Worked out a beat behind the typing (useDeferredValue): the list itself never waits for it.
  const qLate = useDeferredValue(q)
  const similar = q.trim() && qLate === q && f.length <= shown
    ? similarExercises(allExercises(S).filter(e => inBp(e) && available(e)), q, f, f.length ? 12 : 30)
    : []
  const cards = S.exerciseView === 'cards'
  const row = e => {
    const best = cards ? 0 : bestWeightFor(S, e.id)
    const name = exerciseNameFor(e)
    return <div key={e.id} className="item" {...tappable(() => exerciseDetailSheet(e))}>
      <Thumb ex={e} />
      <div className="grow"><div className={`tt ${exerciseNameClass(e)}`}>{isFav(S, e.id) && <Icon name="starFill" className="fav-star" />}{name}</div><div className="ss capitalize">{[MUSCLE_NAME[e.tg] || e.tg || e.bp, e.eq].filter(Boolean).map(x => t(x)).join(', ')}</div></div>
      {best > 0 && <span className="tag acc">{fmtNum(best)}</span>}
      <button type="button" className="iconbtn ex-add" aria-label={t('Add {0}', name)} title={t('Add to routine')} onClick={ev => { ev.stopPropagation(); addToRoutineSheet(e) }}><Icon name="plus" /></button>
    </div>
  }
  const own = <div key="own" className="item ex-new" {...tappable(() => customExSheet(null, ex => exerciseDetailSheet(ex), q.trim()))}>
    <div className="thumb thumb-x"><Icon name="plus" /></div>
    <div className="grow"><div className="tt">{t('Create your own')}</div><div className="ss">{t('With your own photo or video')}</div></div><Icon name="chevronRight" className="chev" />
  </div>
  const results = f.slice(0, shown).map(row)
  const openFilters = () => useUI.getState().openSheet(close => <FilterSheet list={inPart} available={available} cat={catOn} eq={eqOn}
    onApply={(c, e) => { setCat(c); setEq(e); setShown(40) }} close={close} />)

  return <div className="m1v lib">
    <ScreenHeader title={t('Exercises')} className="lib-hdr" sub={ownCount
      ? tn('{1} animated exercises + 1 of your own', '{1} animated exercises + {0} of your own', ownCount, fmtNum(EXDB.length))
      : t('{0} with animations', fmtNum(EXDB.length))}>
      <button className="iconbtn" onClick={() => nav('/muscles')} aria-label={t('By muscle')} title={t('By muscle')}><Icon name="figureStrength" /></button>
      <ExerciseViewToggle />
    </ScreenHeader>
    <div className="search-row"><div className={'search' + (narrowed ? ' has-count' : '') + (q ? ' has-clear' : '')}><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
      <input className="input" placeholder={t('Search exercises')} value={q} onChange={e => { setQ(e.target.value); setShown(40) }} />
      {narrowed && <span className="search-count" role="status" aria-label={exCount(f.length)}>{fmtNum(f.length)}</span>}
      {q && <button className="clear" onClick={() => { setQ(''); setShown(40) }} aria-label={t('Clear')}><Icon name="xmark" /></button>}</div>
      <button className="iconbtn lib-filter" onClick={openFilters} aria-label={filters ? t('Filters') + ', ' + fmtNum(filters) : t('Filters')} title={t('Filters')}>
        <Icon name="slider" />{filters > 0 && <span className="lib-filter-n" aria-hidden="true">{fmtNum(filters)}</span>}</button></div>
    {/* Changing body part keeps the filters (issue #71): the fallbacks above drop one only for the
        current view if the new body part has nothing under it, without forgetting the choice.
        "All" clears the equipment, since it spans every body part. */}
    <div className="chips" ref={bpStrip}>
      <button className={'chip nocap' + (!bp ? ' on' : '')} onClick={() => { setBp(''); setEq([]); setShown(40) }}>{t('All')}</button>
      <button className={'chip nocap' + (bp === FAV ? ' on' : '')} onClick={() => { setBp(FAV); setShown(40) }}>{t('Favourites')}</button>
      {PARTS.map(b => <button key={b} className={'chip' + (bp === b ? ' on' : '')} onClick={() => { setBp(b); setShown(40) }}>{t(b)}</button>)}
    </div>
    {profile && <div className="lib-profile">
      <span>{showAll ? t('Showing all equipment') : t('Showing what you have in "{0}"', profile.name)}</span>
      <button onClick={() => setShowAll(v => !v)}>{showAll ? t('Filter by "{0}"', profile.name) : t('Show all equipment')}</button>
    </div>}
    <div className={'list' + (cards ? ' ex-grid' : '')}>
      {results.slice(0, OWN_AT)}
      {f.length === 0 && !similar.length && <div className="empty">{bp === FAV && !q.trim() ? t('Tap the star on an exercise to keep it here.') : t('No match')}</div>}
      {own}
      {results.slice(OWN_AT)}
      {similar.length > 0 && <h4 className="sec similar-label">{f.length ? t('Similar exercises') : t('No exact match. These come close:')}</h4>}
      {similar.map(row)}
    </div>
    {f.length > shown && <Button ref={moreRef} onClick={() => setShown(s => s + 40)}>{t('Show more')}</Button>}
  </div>
}
