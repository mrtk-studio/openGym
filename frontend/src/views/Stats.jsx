import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { EXIDX, exOr, matchExercise, betterWeight, isAssisted } from '../lib/exercises.js'
import { lastBW, streakWeeks, setLabel, modeOf, effortOf, entriesForExercise, metricEntriesForExercise, metricModeForEntry, bestWeightForEntry, completedRepsOf, workoutDay, workoutAt } from '../lib/history.js'
import { fmtNum, fmtDate, fmtVol, todayISO, isoOf, weekKey, weekStartOf, exerciseNameText, MONTHS_LONG } from '../lib/format.js'
import { speedUnitOf, speedLabel, toSpeed } from '../lib/speed.js'
import { t, tn, exerciseNameFor, exerciseNameClass, getLang } from '../lib/i18n.js'
import { bwSheet, goalSheet, calendarSheet, dayOverrideSheet, workoutDetailSheet, exerciseHistorySheet, WorkoutRow, weighInsSheet } from '../sheets.jsx'
import LineChart from '../components/LineChart.jsx'
import Heatmap from '../components/Heatmap.jsx'
import Icon from '../components/Icon.jsx'
import BodyMap, { BodyMapLegend } from '../components/BodyMap.jsx'
import { loadOfWeeklyPlan, loadOfWorkouts, muscleBalanceWindow, rankOf, MUSCLES, MUSCLE_NAME, musclesOf } from '../lib/muscles.js'
import { fatigueOf, strengthOf, STRENGTH_FLOOR, LB_TO_KG } from '../lib/recovery.js'
import { strengthExerciseRowsForMuscle } from '../lib/strength-exercises.js'
import { fatigueStateOf } from '../lib/recovery-view.js'
import { e1rmSeries, best1RM, formulaOf } from '../lib/onerm.js'
import { currentDbLoad, workoutAs } from '../lib/dumbbells.js'
import { maxRepsSeries } from '../lib/pyramid.js'
import { perSetSessions, perSetLines, dropOffSet } from '../lib/per-set.js'
import {
  hasEffort, hasEstimableEffort, displayScale, scaleName, toScale, avgRir, effortSummary, effortWeeks,
  effortHistogram, isHardSet, HARD_RIR, MIN_RATED
} from '../lib/effort.js'
import { anchorsByWorkout, resolveSetRir } from '../lib/recovery.js'
import { Button, Row, Segmented, SelectRow, openSelect } from '../components/ui.jsx'
import ScreenHeader from '../components/ScreenHeader.jsx'
import StatTile from '../components/progress/StatTile.jsx'
import ProgressBars from '../components/progress/ProgressBars.jsx'
import { Thumb } from '../components/Media.jsx'
import { useM1Canvas } from '../lib/use-m1-canvas.js'
import { POINTS_MAX } from '../lib/today-progress.js'
import { tappable } from '../lib/use-sheet-keyboard.js'
import { isWarmupRow } from '../lib/workout-model.js'

// Set 1 to 5 on the per-set chart — system colours, so each line keeps its hue in dark mode.
const SET_COLORS = ['var(--blue)', 'var(--green)', 'var(--orange)', 'var(--purple)', 'var(--pink)']

// The date range buttons under Body weight, and since issue #511 under Exercise progress too.
// In days, 0 = everything; a function because the labels follow the current language.
const rangeOptions = () => [{ value: 30, label: '1M' }, { value: 90, label: '3M' }, { value: 365, label: '1Y' }, { value: 0, label: t('All') }]
// Where a range starts, in ms. Worked out once per pick rather than from each render's clock, so
// the memoised chart arrays below keep their identity (LineChart drops its hover on a new one).
const rangeStart = days => (days ? Date.now() - days * 86400000 : 0)

// Which muscles the training in a window actually hit — and, the point of the card,
// which ones it keeps missing. Shading is relative within the window (lib/muscles.js).
function latestMuscleTraining(workouts) {
  const latest = {}
  for (const workout of workouts || []) {
    const timestamp = workoutAt(workout)
    if (!Number.isFinite(timestamp)) continue
    for (const entry of workout.entries || []) {
      if (!(entry.sets || []).some(set => set?.done === true && !isWarmupRow(set))) continue
      const exercise = EXIDX[entry.id] || entry.exercise || entry
      for (const slug of Object.keys(musclesOf(exercise))) {
        if (latest[slug] == null || timestamp > latest[slug]) latest[slug] = timestamp
      }
    }
  }
  return latest
}

export const FATIGUE_LEVELS = [
  { at: 0, level: 0 },
  { at: 0.15, level: 1 },
  { at: 0.25, level: 2 },
  { at: 0.4, level: 3 },
  { at: 0.55, level: 4, exclusive: true },
]

export const STRENGTH_LEVELS = [
  { at: STRENGTH_FLOOR, level: 0 },
  { at: 0.625, level: 1 },
  { at: 0.75, level: 2 },
  { at: 0.875, level: 3 },
  { at: 1, level: 4 },
]

function useNow() {
  const [, setTick] = useState(0)
  useEffect(() => {
    const iv = setInterval(() => setTick(tick => tick + 1), 60000)
    return () => clearInterval(iv)
  }, [])
  return Date.now()
}

/**
 * Return the whole weeks since a completed muscle-training timestamp.
 *
 * @param {number} now Current render-time timestamp in milliseconds.
 * @param {number} lastTrained Timestamp of the latest completed training event.
 * @returns {number} Non-negative whole weeks, including zero for ages under seven days.
 */
export function weeksSinceTraining(now, lastTrained) {
  return Math.max(0, Math.floor((now - lastTrained) / 86400000 / 7))
}

function FatigueLegend() {
  return <div className="hm-legend hm-fatigue" aria-label={t('Fatigue')}>
    <span>{t('Fatigued')}</span><div className="hm-c l4" />
    <span>{t('Recovering')}</span><div className="hm-c l2" />
    <span>{t('Ready')}</span><div className="hm-c l0" />
  </div>
}

function StrengthLegend() {
  return <div className="hm-legend hm-strength" aria-label={t('Strength')}>
    <span>1 <span className="dim">{t('full')}</span></span><div className="hm-c l4" /><div className="hm-c l3" /><div className="hm-c l2" />
    <div className="hm-c l1" /><div className="hm-c l0" /><span>{fmtNum(STRENGTH_FLOOR)} <span className="dim">{t('floor')}</span></span>
  </div>
}

function fatigueLabel(value) {
  const state = fatigueStateOf(value)
  return t(state === 'ready' ? 'Ready' : state === 'recovering' ? 'Recovering' : 'Fatigued')
}

// The user's own last registered bodyweight, in kg: the body-mass part of a bodyweight
// exercise's load for fatigue and for estimated effort, so both read the same set the same way.
function profileBodyweightKg(S) {
  const entries = S.bodyweight || []
  if (!entries.length) return null
  const last = entries.slice().sort((a, b) => String(a.d).localeCompare(String(b.d))).at(-1)
  if (!last || !(last.w > 0)) return null
  return S.unit === 'lb' ? last.w * LB_TO_KG : last.w
}

function MuscleBalance({ S }) {
  const [view, setView] = useState('balance')
  const [win, setWin] = useState(7)
  const [weekOffset, setWeekOffset] = useState(0)
  const [hard, setHard] = useState(false)
  const [sel, setSel] = useState(null)
  const [expanded, setExpanded] = useState(false)   // every muscle, and the ones that got nothing
  const [periodOpen, setPeriodOpen] = useState(false)
  const now = useNow()
  const lang = getLang()
  const workouts = S.workouts
  const bodyweightKg = useMemo(() => profileBodyweightKg(S), [S.bodyweight, S.unit])
  const fatigue = useMemo(() => fatigueOf(workouts, now, { bodyweightKg, unit: S.unit }), [workouts, now, bodyweightKg, S.unit])
  const strength = useMemo(() => strengthOf(workouts, now, { bodyweightKg, unit: S.unit }), [workouts, now, bodyweightKg, S.unit])
  const muscleExercises = useMemo(() => (sel ? strengthExerciseRowsForMuscle(S, now, sel) : []), [S, now, sel, lang])
  const lastTrained = useMemo(() => latestMuscleTraining(workouts), [workouts])
  const strengthHint = slug => {
    if (lastTrained[slug] == null) return t('not trained')
    const weeks = weeksSinceTraining(now, lastTrained[slug])
    return t('Weeks since training: {0}', weeks)
  }
  const toggleSel = m => setSel(s => (s === m ? null : m))
  const ws = weekStartOf(S)
  const currentWeek = weekKey(todayISO(), ws)
  const selectedWeekDate = new Date(currentWeek + 'T12:00:00')
  selectedWeekDate.setDate(selectedWeekDate.getDate() + weekOffset * 7)
  const selectedWeek = isoOf(selectedWeekDate)
  const weekly = win === 7
  const inWin = weekly
    ? S.workouts.filter(workout => workoutDay(workout) && weekKey(workoutDay(workout), ws) === selectedWeek)
    : muscleBalanceWindow(S.workouts, win, now, todayISO(), ws)
  // Counting only the sets taken near failure turns the map from "where did the volume go"
  // into "where did the stimulus go" — a muscle can lead on sets and still never be trained
  // hard. Offered only when the window holds ratings at all, since with none the hard map
  // would just be empty and read as "you trained nothing".
  const rated = inWin.some(w => w.entries.some(e => e.sets.some(s => s.done && isHardSet(s))))
  const on = !weekly && hard && rated
  const load = loadOfWorkouts(inWin, on ? isHardSet : null)
  const planned = weekly && weekOffset === 0 ? loadOfWeeklyPlan(S) : {}
  const comparisonMuscles = MUSCLES
    .filter(muscle => (planned[muscle] || 0) > 0 || (load[muscle] || 0) > 0)
    .sort((a, b) => (load[b] || 0) - (load[a] || 0) || (planned[b] || 0) - (planned[a] || 0) || MUSCLES.indexOf(a) - MUSCLES.indexOf(b))
  const volWin = S.workouts.filter(w => workoutAt(w) > now - 90 * 86400000)
  const vol90 = loadOfWorkouts(volWin, null)
  const { worked, missed } = rankOf(load)
  const { worked: strengthOrder } = rankOf(strength)
  const detrained = strengthOrder.filter(slug => strength[slug] < 1)
  const top = worked.slice(0, 4)
  const completedMuscles = expanded ? worked : top
  const max = worked.length ? load[worked[0]] : 0
  const sets = m => fmtNum(Math.round((load[m] || 0) * 10) / 10)
  const visibleComparisonMuscles = sel ? [sel] : expanded ? comparisonMuscles : comparisonMuscles.slice(0, 4)
  const comparisonRows = visibleComparisonMuscles.map(muscle => {
    const completed = Math.round((load[muscle] || 0) * 10) / 10
    const target = Math.round((planned[muscle] || 0) * 10) / 10
    const fill = target > 0 ? Math.round(Math.min(completed / target, 1) * 100) : completed > 0 ? 100 : 0
    const completedSets = t('{0} sets', fmtNum(completed))
    const plannedSets = t('{0} sets', fmtNum(target))
    return <div className="mrow" data-muscle-volume={muscle} key={muscle}>
      <span className="nm">{sel === muscle ? <b>{t(MUSCLE_NAME[muscle])}</b> : t(MUSCLE_NAME[muscle])}</span>
      <span className="bar"><i style={{ width: fill + '%' }} /></span>
      <span className="v" style={{ textAlign: 'end' }}
        aria-label={`${t('Completed')} ${completedSets} · ${t('Planned')} ${plannedSets}`}>
        {target > 0 ? t('{0} sets', t('{0} of {1}', fmtNum(completed), fmtNum(target))) : completedSets}
      </span>
    </div>
  })
  const summary = <>
    {expanded && missed.length > 0 && <>
      <h4 className="sec" style={{ marginTop: 12 }}>{on ? t('No hard sets in this period') : t('Not trained in this period')}</h4>
      <div className="mchips">{missed.map(m => <span key={m} className="mchip miss">{t(MUSCLE_NAME[m])}</span>)}</div>
    </>}
    {!missed.length && worked.length > 0 &&
      <div className="muted small" style={{ marginTop: 10 }}>{on
        ? t('Every muscle group got at least one hard set in this period.')
        : t('Every muscle group got some work in this period.')}</div>}
  </>
  // The rest of the list behind one row, which also names what is still missing.
  const names = missed.slice(0, 2).map(m => t(MUSCLE_NAME[m])).map(n => (getLang() === 'en' ? n.toLowerCase() : n))
  const allRow = rowCount => !sel && (rowCount > 4 || missed.length > 0) && <button type="button" className="m1-tile m1-allrow weekly-volume-toggle" aria-expanded={expanded}
    onClick={() => setExpanded(v => !v)}>
    <span>{expanded ? t('Show less') : t('All muscles')}</span>
    {!expanded && names.length > 0 && <em>{t('Not yet: {0}', names.join(', ') + (missed.length > 2 ? '…' : ''))}</em>}
    <Icon name="chevronDown" />
  </button>
  const completedRows = <>
    {sel && <div className="mrow" data-muscle-volume={sel} style={{ borderTop: 'var(--hair) solid var(--sep)', marginTop: 4, paddingTop: 10 }}>
      <span className="nm"><b>{t(MUSCLE_NAME[sel])}</b></span>
      <span className="v">{sets(sel) ? t('{0} sets', sets(sel)) : on ? t('no hard sets') : t('not trained')}</span>
    </div>}
    {!sel && completedMuscles.map(m => <div key={m} className="mrow" data-muscle-volume={m}>
      <span className="nm">{t(MUSCLE_NAME[m])}</span>
      <span className="bar"><i style={{ width: Math.round(load[m] / max * 100) + '%', background: on ? 'var(--yellow)' : undefined }} /></span>
      <span className="v">{t('{0} sets', sets(m))}</span>
    </div>)}
    {!sel && summary}
  </>

  const comparing = weekly && weekOffset === 0
  const rowCount = view !== 'balance' ? 0 : comparing ? comparisonMuscles.length : inWin.length ? worked.length : 0
  const pickWin = v => { setWin(v); setSel(null); setExpanded(false); setPeriodOpen(false) }
  const goWeek = by => { setWeekOffset(offset => Math.min(0, offset + by)); setSel(null); setExpanded(false) }
  return <div className="m1-muscles" {...(view === 'balance' && weekly ? { 'data-weekly-volume-comparison': true, 'data-week': selectedWeek } : {})}><div className="card">
    <Segmented className="seg-range" value={view} onChange={setView}
      options={[{ value: 'balance', label: t('Balance') }, { value: 'fatigue', label: t('Fatigue') }, { value: 'strength', label: t('Strength') }]} />
    {view === 'balance' ? <>
      <div className="m1-period">
        <button type="button" className="m1-period-pick" aria-expanded={periodOpen} onClick={() => setPeriodOpen(o => !o)}>
          {weekly ? t('Week of {0}', fmtDate(selectedWeek)) : win ? t('Last {0} days', win) : t('All')}<Icon name="chevronDown" /></button>
        {weekly && <span className="m1-week-nav">
          <button type="button" aria-label={t('Previous week')} onClick={() => goWeek(-1)}><Icon name="chevronLeft" /></button>
          <button type="button" aria-label={t('Next week')} disabled={weekOffset === 0} onClick={() => goWeek(1)}><Icon name="chevronRight" /></button>
        </span>}
        {!weekly && rated && <Button size="sm" icon="gauge" aria-pressed={on}
          onClick={() => { setHard(h => !h); setSel(null) }}>{on ? t('Hard') : t('All')}</Button>}
      </div>
      {periodOpen && <Segmented className="seg-range" value={win} onChange={pickWin}
        options={[{ value: 7, label: t('Week') }, { value: 30, label: '30d' }, { value: 90, label: '90d' }, { value: 0, label: t('All') }]} />}
      {(weekly || inWin.length > 0) && <BodyMap className="tappable" load={load} body={S.body} selected={sel} onMuscle={toggleSel} />}
      {comparing && comparisonRows.length ? <>{comparisonRows}{!sel && summary}</>
        : !comparing && inWin.length ? completedRows
        : <div className="muted small">{t('No workouts in this period yet.')}</div>}
    </> : view === 'fatigue' ? <>
      <BodyMap className="tappable hm-fatigue" load={fatigue} thresholds={FATIGUE_LEVELS} body={S.body} selected={sel} onMuscle={toggleSel} />
      <FatigueLegend />
      <div className="muted small" style={{ marginTop: 10 }}>{t('Fatigue shows how recently each muscle was trained. High means rest.')}</div>
      {sel && <div className="mrow" style={{ borderTop: 'var(--hair) solid var(--sep)', marginTop: 4, paddingTop: 10 }}>
        <span className="nm"><b>{t(MUSCLE_NAME[sel])}</b></span>
        <span className="v">{fatigueLabel(fatigue[sel])}</span>
      </div>}
    </> : <>
      <BodyMap className="tappable hm-strength" load={strength} thresholds={STRENGTH_LEVELS} body={S.body} selected={sel} onMuscle={toggleSel} />
      <StrengthLegend />
      <div className="muted small" style={{ marginTop: 10 }}>{t('Strength shows retained muscle strength. Train again to reset it.')}</div>
      {sel && <>
        <h4 className="sec" style={{ marginTop: 14 }}>{t('Exercises')} · {t(MUSCLE_NAME[sel])}</h4>
        {/* A row quotes the exercise's estimated 1RM, so a tap opens the exercise history
            sheet — the curve behind that number plus the last sessions set by set. */}
        {muscleExercises.length ? muscleExercises.map(row => (
          <div key={row.id} className="mrow" style={{ minHeight: 48, alignItems: 'stretch', cursor: 'pointer' }} {...tappable(() => exerciseHistorySheet(row.id))}>
            <span className="nm" style={{ whiteSpace: 'normal', lineHeight: 1.35, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <span className={EXIDX[row.id] ? exerciseNameClass(EXIDX[row.id]) : undefined}>{row.name}</span>
                {row.primary === sel
                  ? <span className="dim" style={{ fontSize: 11, marginInlineStart: 6 }}>{t('primary')}</span>
                  : <span className="dim" style={{ fontSize: 11, marginInlineStart: 6 }}>{t('secondary')}</span>}
              </span>
              <span className="small dim" style={{ display: 'block', fontWeight: 400 }}>{t('Est. 1RM')}: {fmtNum(row.est)} {S.unit} · {fmtDate(row.estDate, true)}</span>
            </span>
            {/* Filled by width, like the bars around it, rather than a 'to right' gradient: a block
                starts at the inline start, so in right-to-left it fills from the right. */}
            <span className="bar" style={{ alignSelf: 'center' }}><i style={{ width: Math.round(row.decay * 100) + '%' }} /></span>
            <span className="v" style={{ alignSelf: 'center' }}>{fmtNum(row.current)} {S.unit}<span className="dim"> · {Math.round(row.decay * 100)}%</span></span>
          </div>
        )) : <div className="muted small">{t('No exercises with an estimated 1RM yet.')}</div>}
      </>}
      {!sel && <div className="muted small" style={{ marginTop: 10 }}>{t('Tap a muscle to see its exercises.')}</div>}
      {/* Detrained muscles: the bar is retained strength, the value says how long ago the
          muscle was last trained. Sets in the last 90 days ride along only when there are
          any — a muscle is on this list precisely because it has not been trained lately, so
          that number alone read as "0 sets" all the way down and told nobody anything. */}
      {detrained.map(slug => {
        const sets90 = Math.round((vol90[slug] || 0) * 10) / 10
        return <div key={slug} className="mrow">
          <span className="nm">{t(MUSCLE_NAME[slug])}</span>
          <span className="bar"><i style={{ width: Math.round(strength[slug] * 100) + '%' }} /></span>
          <span className="v" style={{ textAlign: 'end' }}>
            {sets90 ? t('{0} sets', fmtNum(sets90)) : strengthHint(slug)}
            {sets90 ? <span className="dim small" style={{ display: 'block', fontWeight: 400 }}>{strengthHint(slug)}</span> : null}
          </span>
        </div>
      })}
    </>}
  </div>
  {allRow(rowCount)}
  </div>
}


// The effort of a window. Thin or missing ratings fall back to estimates (same precedence fatigue
// scoring uses), so imported histories get a number too. Well-rated windows keep their logged
// numbers untouched - estimates never dilute a real average.
const EFFORT_DAYS = 90
function useEffortWindow(S, win) {
  const logged = effortSummary(S, win)
  const blend = logged.rated < MIN_RATED
  // Same options as the fatigue map (unit + profile bodyweight), so a bodyweight set is
  // estimated against the same body-mass-inclusive anchor in both places.
  const opts = useMemo(() => ({ unit: S.unit, bodyweightKg: profileBodyweightKg(S) }), [S.unit, S.bodyweight])
  const anchors = useMemo(
    () => (blend ? anchorsByWorkout(S.workouts, opts) : new Map()),
    [blend, S.workouts, opts],
  )
  const resolve = (s, w, e) => resolveSetRir(s, s, e, w, anchors.get(w), opts)
  return { sum: blend ? effortSummary(S, win, resolve) : logged, blend, resolve }
}

// How hard the training was — the half of the picture a volume chart cannot show. Everything
// is computed in RIR (lib/effort.js) and converted to whichever scale this profile reads.
// Every number carries how much of the training it speaks for: rating is optional and off by
// default, so a partly rated history is the normal case, and an average without its
// denominator would quietly speak for sets that were never rated.
export function EffortSheet() {
  const S = useStore(s => s.S)
  const [win, setWin] = useState(EFFORT_DAYS)
  const kind = displayScale(S)
  const hd = scaleName(kind)
  const { sum, blend, resolve } = useEffortWindow(S, win)
  const weeks = blend ? effortWeeks(S, win, resolve) : effortWeeks(S, win)
  const hist = blend ? effortHistogram(S, win, resolve) : effortHistogram(S, win)
  const estimated = blend && sum.est > 0
  const maxBin = Math.max(1, ...hist.map(b => b.n))
  // The week's set count rides along in the tooltip, because the pair is the reading:
  // volume up with effort up is fatigue piling up, volume up with effort flat is adaptation.
  const pts = weeks.map(w => ({ t: w.t, y: toScale(kind, w.rir), note: t('{0} sets', w.sets) }))
  // Bins run hardest-first in both scales: RIR 0 and RPE 10 are the same set.
  const binLabel = b => kind === 'rpe' ? (b.tail ? '≤ 6' : String(10 - b.rir)) : (b.tail ? b.rir + '+' : String(b.rir))

  return <div className="m1v m1-detail m1-blue">
    <h3>{t('Effort')}</h3>
    <p className="m1-detail-sub">{t('how close to failure')}{estimated ? ', ' + t('estimated') : ''}</p>
    <Segmented className="seg-range" value={win} onChange={setWin}
      options={[{ value: 30, label: '30d' }, { value: 90, label: '90d' }, { value: 365, label: '1Y' }, { value: 0, label: t('All') }]} />
    {sum.rated === 0 && sum.est === 0 ? <div className="muted small">{t('No rated sets in this period.')}</div> : <>
      <div className="row between" style={{ alignItems: 'flex-end', gap: 12 }}>
        <div>
          <div className="stat-v">{sum.avg == null ? '–' : fmtNum(toScale(kind, sum.avg)) + ' ' + hd}</div>
          <div className="small dim">{t('average effort')}</div>
        </div>
        <div style={{ textAlign: 'end' }}>
          <div className="stat-v" style={{ color: 'var(--yellow)' }}>{sum.hardPct == null ? '–' : Math.round(sum.hardPct * 100) + '%'}</div>
          <div className="small dim">{t('at {0} {1} or harder', hd, fmtNum(toScale(kind, HARD_RIR)))}</div>
        </div>
      </div>
      <div className="small dim" style={{ marginTop: 8 }}>{estimated
        ? t('{0} rated · {1} estimated of {2} sets', sum.rated, sum.est, sum.done)
        : t('{0} of {1} finished sets rated', sum.rated, sum.done)}</div>
      {effortOf(S) === 'none' && <div className="small" style={{ color: 'var(--yellow)', marginTop: 4 }}>
        {t('Effort per set is off. Turn it on in Settings → Workout to keep rating.')}
      </div>}
      {pts.length > 1 && <>
        <h4 className="sec" style={{ marginTop: 12 }}>{t('Week by week')}</h4>
        <div className="chart"><LineChart points={pts} h={140} unit={hd} color="var(--yellow)" invert={kind === 'rir'} /></div>
      </>}
      <h4 className="sec" style={{ marginTop: 12 }}>{t('Where the sets land')}</h4>
      {hist.map(b => <div key={b.rir} className="mrow">
        <span className="nm">{hd} {binLabel(b)}</span>
        <span className="bar"><i style={{ width: Math.round(b.n / maxBin * 100) + '%', background: b.rir <= HARD_RIR ? 'var(--yellow)' : 'var(--label-3)' }} /></span>
        <span className="v">{b.n ? b.n + ' · ' + Math.round(b.pct * 100) + '%' : '–'}</span>
      </div>)}
      <div className="small dim" style={{ marginTop: 8 }}>
        {t('Most working sets belong close to failure, not at it. Half at the floor and half at the top still average out to a healthy-looking middle.')}
      </div>
    </>}
  </div>
}

// The muscle volume your plan programs in a week: every weekday routine once, plus each session
// of a running rotation (lib/muscles.js loadOfWeeklyPlan). It used to sit on Plan; it is analysis,
// so it lives here now, behind its row under More.
const PLAN_VOLUME_ROWS = 5
export function WeeklyPlanVolume() {
  const S = useStore(s => s.S)
  const [all, setAll] = useState(false)
  const load = loadOfWeeklyPlan(S)
  const muscles = rankOf(load).worked
  const shown = all ? muscles : muscles.slice(0, PLAN_VOLUME_ROWS)
  const max = muscles.length ? load[muscles[0]] : 0
  return <div className="m1v m1-detail m1-blue" data-weekly-muscle-volume>
    <h3>{t('Weekly muscle volume')}</h3>
    <p className="m1-detail-sub">{t('Planned sets per week, from your plan.')}</p>
    {muscles.length ? shown.map(muscle => <div className="mrow" key={muscle}>
      <span className="nm">{t(MUSCLE_NAME[muscle])}</span>
      <span className="bar"><i style={{ width: Math.round(load[muscle] / max * 100) + '%' }} /></span>
      <span className="v">{t('{0} sets', fmtNum(Math.round(load[muscle] * 10) / 10))}</span>
    </div>) : <div className="muted small">{t('No muscle volume planned.')}</div>}
    {muscles.length > PLAN_VOLUME_ROWS && <>
      <div style={{ height: 8 }} />
      <Button className="weekly-plan-toggle" trailingIcon={all ? 'chevronUp' : 'chevronDown'} aria-expanded={all}
        onClick={() => setAll(v => !v)}>{t(all ? 'Show less' : 'Show more')}</Button>
    </>}
  </div>
}

// Everything the exercise progress shows, for the card on the page and for its sheet: the
// exercises with history, the chosen one, and each way of reading it.
function useExerciseProgress(S, start = {}) {
  const [exId, setExId] = useState(start.id ?? null)
  const [exMetric, setExMetric] = useState(start.metric ?? 'top')
  // Exercise progress over a date range (issue #511), All by default. Only the chart follows it:
  // "Best:" and the recent sessions under it stay all-time.
  const [exRange, setExRange] = useState(0)
  const exFrom = useMemo(() => rangeStart(exRange), [exRange])
  const inExRange = p => p.t >= exFrom
  const kind = displayScale(S)
  const hd = scaleName(kind)
  const workouts = S.workouts

  // Dumbbell weights are read in each exercise's current meaning (lib/dumbbells.js), so the
  // chart and its best compare like with like across a switch between per bell and total.
  const meantIn = {}
  const metricDataOf = (workout, id) => {
    const entries = metricEntriesForExercise(workoutAs(workout, id, meantIn[id] ??= currentDbLoad(S, id)), id)
    const mode = entries.at(-1)?.mode || null
    const sameMode = entries.filter(item => item.mode === mode)
    const best = mode === 'reps' ? sameMode.reduce((value, item) => {
      const candidate = bestWeightForEntry(item.entry)
      if (!(candidate > 0)) return value
      return value > 0 ? betterWeight(id, value, candidate) : candidate
    }, 0) : 0
    return { mode, entries: sameMode, rows: sameMode.flatMap(item => item.rows), best }
  }
  const entryOf = id => workouts.flatMap(w => w.entries).find(e => e.id === id)
  const listOf = value => Array.isArray(value) ? value : value == null || value === '' ? [] : [value]
  const firstAvailable = (...values) => {
    for (const value of values) {
      const list = listOf(value)
      if (list.length) return list
    }
    return []
  }
  const nameOf = id => {
    if (EXIDX[id]) return exerciseNameFor(EXIDX[id])
    const entry = entryOf(id)
    return entry?.muscleSnapshot?.n || entry?.n || id
  }
  const matcherOf = id => {
    if (EXIDX[id]) return EXIDX[id]
    const entry = entryOf(id)
    const snapshot = entry?.muscleSnapshot || {}
    const primaries = firstAvailable(snapshot.primaries, entry?.primaries)
    const secondaries = firstAvailable(
      snapshot.sm, snapshot.secondaries, snapshot.muscleGroups,
      entry?.sm, entry?.secondaries, entry?.muscleGroups,
    )
    return {
      n: snapshot.n || entry?.n || id,
      bp: snapshot.bp || entry?.bp || '',
      tg: primaries[0] || snapshot.tg || entry?.tg || '',
      sm: secondaries,
      eq: snapshot.eq || entry?.eq || '',
      desc: snapshot.desc || entry?.desc || '',
    }
  }
  // Cardio is charted and ranked in the profile's speed unit; the sets keep km/h (lib/speed.js).
  const speedUnit = speedUnitOf(S)
  const currentOf = id => {
    for (let i = workouts.length - 1; i >= 0; i--) {
      const data = metricDataOf(workouts[i], id)
      if (!data.mode) continue
      const mode = data.mode
      const rows = data.rows
      const mx = mode === 'reps'
        ? data.best
        : Math.max(0, ...rows.map(s => mode === 'cardio' ? toSpeed(s.speed || 0, speedUnit) : mode === 'time' ? (s.sec || 0) : (s.w || 0)))
      if (mx > 0) return { mx, unit: mode === 'cardio' ? speedLabel(speedUnit) : mode === 'time' ? 's' : S.unit }
      // Unloaded reps work still has a current figure — its rep count. Without this the whole
      // picker label went blank and the exercise sorted to the bottom as if it had no history.
      if (mode === 'reps') {
        const reps = Math.max(0, ...rows.map(completedRepsOf))
        if (reps > 0) return { mx: reps, unit: t('reps') }
      }
    }
    return { mx: 0, unit: S.unit }
  }
  const exHist = [...new Set(workouts.flatMap(w => w.entries.map(e => e.id)))].filter(id => EXIDX[id] || nameOf(id) !== id)
  const exCurrent = Object.fromEntries(exHist.map(id => [id, currentOf(id)]))
  exHist.sort((a, b) => exCurrent[b].mx - exCurrent[a].mx || nameOf(a).localeCompare(nameOf(b)))
  const curEx = exId && exHist.includes(exId) ? exId : exHist[0] || null
  // A completed reps work row is authoritative for strength metrics, even when the parent
  // target also contains timed/cardio work. Entries without reps rows use their selected mode.
  const curMode = curEx ? (() => {
    for (let i = workouts.length - 1; i >= 0; i--) {
      const data = metricDataOf(workouts[i], curEx)
      if (data.mode) return data.mode
      const entries = entriesForExercise(workouts[i], curEx)
      for (let j = entries.length - 1; j >= 0; j--) {
        const mode = metricModeForEntry(entries[j])
        if (mode) return mode
      }
    }
    return modeOf({ id: curEx })
  })() : 'reps'
  const curCardio = curMode === 'cardio'
  const curTimed = curMode === 'time'
  // A pull-up or a push-up carries no weight, so its "best weight" is 0 — and dropping every
  // zero point left the card reading "No data yet" for exercises with a full history behind
  // them (issue #5). When nothing in an exercise's history was ever loaded, the progress IS
  // the rep count, so plot that. Add a weighted set later and it switches back to weight on
  // its own, which is also the honest reading: that is when load became the thing improving.
  const repsOnly = curEx && curMode === 'reps' && !workouts.some(w =>
    entriesForExercise(w, curEx).some(en => bestWeightForEntry(en) > 0))
  const metric = s => curCardio ? toSpeed(s.speed || 0, speedUnit) : curTimed ? (s.sec || 0) : (s.w || 0)
  const exUnit = curCardio ? speedLabel(speedUnit) : curTimed ? 's' : repsOnly ? t('reps') : S.unit
  let exPts = [], exList = [], exBest = 0
  if (curEx) {
    workouts.forEach(w => {
      const data = metricDataOf(w, curEx)
      if (data.mode === curMode) {
        const doneSets = data.rows
        const representative = data.entries.at(-1)?.entry
        const mx = curMode === 'reps'
          ? (repsOnly ? Math.max(0, ...doneSets.map(completedRepsOf)) : data.best)
          : Math.max(0, ...doneSets.map(metric))
        if (mx > 0) {
          exPts.push({ t: w.start, y: mx, d: w.d, sets: doneSets, target: representative?.target })
          // Weighted work on an assistance machine reads the other way: the smallest load is the
          // best (issue #232). Reps, duration and speed are always "more is better".
          const better = curMode === 'reps' && !repsOnly ? betterWeight(curEx, exBest || mx, mx) : Math.max(exBest, mx)
          exBest = exBest > 0 ? better : mx
        }
      }
    })
    exList = exPts.slice(-5).reverse()
  }
  // Estimated 1RM (issue #18) — only reps-mode training produces one, so cardio and timed
  // work simply have no points and the toggle stays hidden.
  // Both memoised on the same inputs, and it has to start at e1rmSeries: LineChart clears its
  // hover whenever `points` changes identity, so a chart array rebuilt on every render made the
  // tooltip vanish under your finger the moment anything else on this screen re-rendered.
  // Memoising only the .map() would not have helped — its dependency was itself rebuilt each time.
  const e1Pts = useMemo(
    () => (curEx && curMode === 'reps' ? e1rmSeries(S, curEx) : []),
    [S, curEx, curMode],
  )
  const e1ChartPts = useMemo(() => e1Pts.filter(p => p.t >= exFrom).map(p => ({ t: p.t, y: p.y, d: p.d })), [e1Pts, exFrom])
  const e1Best = curEx && curMode === 'reps' ? best1RM(S, curEx) : null
  const showE1 = e1Pts.length > 0
  // Effort on this exercise, per session. It rides on the top-set curve as well as having a
  // curve of its own, because the two only mean something together: the same weight moved
  // with more left in the tank is progress a weight-only chart draws as a flat line.
  const exRir = exPts.map(p => avgRir(p.sets))
  const showEff = exRir.filter(v => v != null).length >= 3
  const effPts = exPts.map((p, i) => (exRir[i] == null ? null : { t: p.t, y: toScale(kind, exRir[i]), d: p.d })).filter(p => p && inExRange(p))
  // Pyramid sets' Max sets: the most reps in one, per workout — the point of a Max set is seeing
  // that number climb, which the top-set weight line does not show.
  const maxPts = useMemo(
    () => (curEx && curMode === 'reps' ? maxRepsSeries(workouts, curEx).map(p => ({ t: p.t, y: p.y, d: p.d, note: p.w > 0 ? fmtNum(p.w) + ' ' + S.unit : undefined })) : []),
    [workouts, curEx, curMode, S.unit],
  )
  const showMax = maxPts.length > 0
  const maxBest = showMax ? Math.max(...maxPts.map(p => p.y)) : 0
  const maxChartPts = useMemo(() => maxPts.filter(p => p.t >= exFrom), [maxPts, exFrom])
  // Per set (issue #145): one line per set number, to see which set you drop off on — often not
  // the last. Offered once two sessions are logged and one of them has two sets or more.
  // Memoised like e1Pts: LineChart drops its hover whenever `points` changes identity.
  // Loaded work is drawn as each set's estimated 1RM, so straight sets at one weight still part
  // where reps were lost. Reps instead for unloaded work, an assistance machine (where a 1RM
  // reads backwards), or a history of sets all past the estimate's rep cap.
  const oneRmFormula = formulaOf(S)
  const perSet = useMemo(() => {
    if (!curEx || curMode !== 'reps') return null
    const usable = list => list.length >= 2 && list.some(s => s.sets.length >= 2)
    let metric = repsOnly || isAssisted(curEx) ? 'reps' : 'e1rm'
    let sessions = perSetSessions(workouts, curEx, { metric, formula: oneRmFormula })
    if (metric === 'e1rm' && !usable(sessions)) sessions = perSetSessions(workouts, curEx, { metric: metric = 'reps' })
    if (!usable(sessions)) return null
    const { lines, hidden } = perSetLines(sessions)
    const shown = new Set(lines.map(l => l.n))
    return {
      series: lines.map(l => ({ n: l.n, points: l.points, color: SET_COLORS[l.n - 1] })),
      anchors: sessions.map(s => ({
        t: s.t, d: s.d, y: Math.max(...s.sets.map(x => x.y)),
        note: s.sets.filter(x => shown.has(x.n)).map(x => x.n + ': ' + (repsOnly ? x.r : fmtNum(x.w) + '×' + x.r)).join(' · '),
      })),
      ns: lines.map(l => l.n),
      hidden,
      metric,
      drop: dropOffSet(sessions),
    }
  }, [workouts, curEx, curMode, repsOnly, oneRmFormula])
  // The same sessions cut to the range; a set number with nothing left in it drops out of the legend.
  const perSetChart = useMemo(() => {
    if (!perSet) return null
    const series = perSet.series.map(s => ({ ...s, points: s.points.filter(p => p.t >= exFrom) })).filter(s => s.points.length)
    return { anchors: perSet.anchors.filter(p => p.t >= exFrom), series, ns: series.map(s => s.n) }
  }, [perSet, exFrom])
  const onSets = !!perSet && exMetric === 'sets'
  const onE1 = showE1 && exMetric === 'e1rm'
  const onEff = showEff && exMetric === 'effort'
  const onMax = showMax && exMetric === 'max'
  const topPts = exPts.map((p, i) => ({
    t: p.t, y: p.y, d: p.d,
    // 0 RIR (nothing left) is a full dot, 4+ a faint one; unrated sessions keep the plain line.
    m: exRir[i] == null ? null : 1 - Math.min(4, Math.max(0, exRir[i])) / 4,
    note: exRir[i] == null ? undefined : hd + ' ' + fmtNum(toScale(kind, exRir[i]))
  })).filter(inExRange)
  const chartPts = onSets ? perSetChart.anchors : onMax ? maxChartPts : onEff ? effPts : onE1 ? e1ChartPts : topPts
  // A line needs two workouts. A range that holds fewer says so, instead of a lone dot or an empty box.
  const rangeTooShort = exRange !== 0 && chartPts.length < 2
  const exOpts = [{ value: 'top', label: t('Top set') }]
  if (perSet) exOpts.push({ value: 'sets', label: t('Per set') })
  if (showE1) exOpts.push({ value: 'e1rm', label: t('Est. 1RM') })
  if (showEff) exOpts.push({ value: 'effort', label: t('Effort') })
  if (showMax) exOpts.push({ value: 'max', label: t('Max reps') })

  const options = exHist.map(id => ({ value: id, label: (EXIDX[id] ? exerciseNameText(EXIDX[id]) : nameOf(id)) + (exCurrent[id].mx ? ' · ' + fmtNum(exCurrent[id].mx) + ' ' + exCurrent[id].unit : '') }))
  const search = {
    placeholder: t('Search…'),
    label: t('Search…'),
    emptyLabel: t('No match'),
    match: (option, query) => matchExercise(matcherOf(option.value), query),
  }
  const mode = onMax ? 'max' : onEff ? 'effort' : onE1 ? 'e1rm' : onSets ? 'sets' : 'top'
  return { curEx, setExId, exHist, nameOf, options, search, mode, setExMetric, exOpts, exRange, setExRange, rangeTooShort, onSets, onMax, onEff, onE1, perSet, perSetChart,
    maxChartPts, effPts, chartPts, exUnit, hd, kind, exList, speedUnit, curCardio, curTimed, repsOnly, maxBest, e1Best, exBest, showEff }
}

// The whole reading of one exercise, opened from its card: the line over any range, the last
// sessions set by set, and what each line means.
export function ExerciseProgressSheet({ id, metric }) {
  const S = useStore(s => s.S)
  const { curEx, setExId, options, search, mode, setExMetric, exOpts, exRange, setExRange, rangeTooShort, onSets, onMax, onEff, onE1, perSet, perSetChart,
    maxChartPts, effPts, chartPts, exUnit, hd, kind, exList, speedUnit, curCardio, curTimed, repsOnly, maxBest, e1Best, exBest, showEff } = useExerciseProgress(S, { id, metric })
  return <div className="m1v m1-detail m1-blue">
    <h3>{t('Exercise progress')}</h3>
    <div className="sect-b" style={{ marginBottom: 10 }}>
      <SelectRow title={t('Exercise')} sheetTitle={t('Exercise progress')} value={curEx} onChange={setExId} stackedValue options={options} search={search} />
    </div>
    {exOpts.length > 1 && <Segmented className="seg-range" value={mode} onChange={setExMetric} options={exOpts} />}
    <Segmented className="seg-range" value={exRange} onChange={setExRange} options={rangeOptions()} />
    <div className="chart">
      {rangeTooShort
        ? <div className="empty small">{t('Fewer than two workouts in this period. Pick a longer one.')}</div>
        : onSets
        ? <LineChart points={perSetChart.anchors} series={perSetChart.series} h={150} unit={perSet.metric === 'reps' ? t('reps') : S.unit} />
        : onMax
        ? <LineChart points={maxChartPts} h={150} unit={t('reps')} color="var(--blue)" />
        : onEff
        ? <LineChart points={effPts} h={150} unit={hd} color="var(--yellow)" invert={kind === 'rir'} />
        : <LineChart points={chartPts} h={150} unit={exUnit} color="var(--blue)" />}
    </div>
    {onSets && !rangeTooShort && <SetLegend ns={perSetChart.ns} />}
    <div style={{ marginTop: 8 }}>{exList.map((p, i) => <div key={i} className="row between small" style={{ padding: '6px 0', borderBottom: 'var(--hair) solid var(--sep)' }}>
      <span className="muted">{fmtDate(p.d, true)}</span><span>{p.sets.map(s => setLabel(curEx, s, p.target, speedUnit)).join('  ')}</span></div>)}</div>
    <div className="small dim" style={{ marginTop: 8 }}>
      {onSets ? (perSet.metric === 'reps' ? t('Reps in each working set, one line per set number') : t('Estimated 1RM of each working set, one line per set number')) : onMax ? <>{t('Most reps in a Max set per workout')} · {t('Best:')}{' '}<b className="accent">{maxBest} {t('reps')}</b></> : onEff ? t('Average effort per workout') : onE1 ? t('Estimated 1RM per workout') : curCardio ? t('Top speed per workout') : curTimed ? t('Longest hold per workout') : repsOnly ? t('Most reps in a set per workout') : t('Best set weight per workout')}
      {onEff || onMax || onSets ? '' : <> · {t('Best:')}{' '}<b className="accent">{fmtNum(onE1 ? e1Best.est : exBest)} {onE1 ? S.unit : exUnit}</b></>}
    </div>
    {onSets && (perSet.drop || perSet.hidden > 0) && <div className="small dim" style={{ marginTop: 4 }}>
      {perSet.drop && t('Where you most often drop off: set {0} ({1} of {2} workouts)', perSet.drop.n, perSet.drop.count, perSet.drop.of)}
      {perSet.drop && perSet.hidden > 0 ? ' · ' : ''}
      {perSet.hidden > 0 && t('Only the first {0} sets are drawn.', perSet.ns.length)}
    </div>}
    {onE1 && <div className="small dim" style={{ marginTop: 4 }}>
      {t('Best estimate from {0} on {1}. An estimate, not a tested max.', fmtNum(e1Best.w) + ' ' + S.unit + ' × ' + e1Best.r, fmtDate(e1Best.d, true))}
    </div>}
    {!onEff && !onE1 && !onMax && !onSets && showEff && <div className="small dim" style={{ marginTop: 4 }}>
      {t('A fuller dot means less left in the tank. The same weight at a lower {0} is progress the line alone doesn’t show.', hd)}
    </div>}
  </div>
}

// The page's own card: your heaviest exercises as pictures, the chosen one's best and its last
// sessions as bars. The name opens the sheet above.
const PICKS = 4
function ExerciseProgress({ S }) {
  const p = useExerciseProgress(S)
  if (!p.curEx) return <div className="m1-tile m1-hero">{t('Finish your first workout and your progress curves will show up here.')}</div>
  const ex = exOr(p.curEx)
  const top = p.exHist.slice(0, PICKS)
  const picks = top.includes(p.curEx) ? top : [p.curEx, ...top.slice(0, PICKS - 1)]
  const pts = p.onSets ? [] : p.chartPts.slice(-POINTS_MAX)
  const first = pts[0]?.y, last = pts.at(-1)?.y
  const change = pts.length > 1 ? Math.round((last - first) * 100) / 100 : 0
  // Effort has no better direction: how close to failure a set should be depends on the plan.
  const up = !p.onEff && change !== 0 && (p.mode === 'top' && p.exUnit === S.unit ? betterWeight(p.curEx, first, last) === last : change > 0)
  const unit = p.onEff ? p.hd : p.onMax ? t('reps') : p.onE1 ? S.unit : p.exUnit
  const value = p.onEff ? last : p.onMax ? p.maxBest : p.onE1 ? p.e1Best.est : p.exBest
  const note = p.onEff ? null : p.onE1 ? unit + ', ' + t('Est. 1RM') : t('{0}, best set', unit)
  const pick = () => openSelect({ title: t('Exercise progress'), value: p.curEx, onChange: p.setExId, options: p.options, search: p.search })
  const details = () => useUI.getState().openSheet(() => <ExerciseProgressSheet id={p.curEx} metric={p.mode} />)
  return <section className="m1-hero m1-exp" aria-label={t('Exercise progress')}>
    <div className="m1-exp-picks">
      {picks.map(id => <button key={id} type="button" className={id === p.curEx ? 'on' : ''} aria-pressed={id === p.curEx} aria-label={p.nameOf(id)} onClick={() => p.setExId(id)}><Thumb ex={exOr(id)} /></button>)}
      <button type="button" className="m1-exp-find" onClick={pick} aria-label={t('Search exercises')}><Icon name="magnifier" /></button>
    </div>
    <button type="button" className="m1-exp-body" onClick={details}>
      <span className="m1-pg-top">
        <span className={'m1-exp-name ' + (EXIDX[p.curEx] ? exerciseNameClass(ex) : '')}>{p.nameOf(p.curEx)}</span>
        {change !== 0 && <span className={'m1-pg-change' + (up ? ' up' : '')}><bdi dir="ltr">{(change > 0 ? '+' : '−') + fmtNum(Math.abs(change))} {unit}</bdi></span>}
        <Icon name="chevronRight" className="chev" />
      </span>
      <span className="m1-pg-now"><bdi>{fmtNum(value)} <small>{note || unit}</small></bdi></span>
      {!p.onSets && <ProgressBars points={pts} />}
    </button>
    {p.onSets && <><div className="chart"><LineChart points={p.perSetChart.anchors} series={p.perSetChart.series} h={150} unit={p.perSet.metric === 'reps' ? t('reps') : S.unit} /></div>
      <SetLegend ns={p.perSetChart.ns} /></>}
    {p.exOpts.length > 1 && <Segmented className="seg-range" value={p.mode} onChange={p.setExMetric} options={p.exOpts} />}
  </section>
}

const SetLegend = ({ ns }) => <div className="row small m1-legend">
  {ns.map(n => <span key={n} className="row"><i aria-hidden="true" style={{ background: SET_COLORS[n - 1] }} />{t('Set {0}', n)}</span>)}
</div>

// Body weight behind its tile: the curve over a range, the goal, and the way to log one.
export function BodyWeightSheet() {
  const S = useStore(s => s.S)
  const [range, setRange] = useState(90)
  const from = rangeStart(range)
  const pts = S.bodyweight.map(b => ({ t: b.t || new Date(b.d).getTime(), y: b.w, d: b.d })).filter(p => p.t > from)
  return <div className="m1v m1-detail m1-blue">
    <div className="row between bw-head">
      <h3>{t('Body weight')}</h3>
      <div className="row" style={{ gap: 8 }}>
        <Button size="sm" icon="target" onClick={goalSheet}>{S.targetW ? fmtNum(S.targetW) : t('Goal')}</Button>
        <Button size="sm" icon="plus" onClick={() => bwSheet()}>{t('Log')}</Button>
      </div>
    </div>
    <Segmented className="seg-range" value={range} onChange={setRange} options={rangeOptions()} />
    <div className="chart"><LineChart points={pts} h={160} unit={S.unit} goal={S.targetW} /></div>
    {/* every weigh-in, week by week with its average (Discord 'Weight') */}
    {S.bodyweight.length > 0 && <div className="row" style={{ justifyContent: 'flex-end', marginTop: 4 }}>
      <Button size="sm" variant="ghost" trailingIcon="chevronRight" onClick={weighInsSheet}>{t('All weigh-ins')}</Button>
    </div>}
  </div>
}

// The four numbers under the exercise card; each opens what is behind it.
function StatTiles({ S }) {
  const { sum } = useEffortWindow(S, EFFORT_DAYS)
  const kind = displayScale(S)
  const month = todayISO().slice(0, 7)
  const inMonth = S.workouts.filter(w => workoutDay(w)?.slice(0, 7) === month).length
  const cutoff = rangeStart(30)
  const bw30 = S.bodyweight.filter(b => (b.t || new Date(b.d).getTime()) > cutoff)
  const delta = bw30.length > 1 ? bw30[bw30.length - 1].w - bw30[0].w : null
  const bw = lastBW(S)
  const sheet = Body => () => useUI.getState().openSheet(() => <Body />)
  return <div className="m1-tiles m1-stats">
    <StatTile label={t('Week streak')} text={tn('{0} week', '{0} weeks', streakWeeks(S))} note={tn('{0} workout total', '{0} workouts total', S.workouts.length)} onClick={() => calendarSheet()} />
    <StatTile label={t('This month')} text={tn('{0} workout', '{0} workouts', inMonth)} note={t(MONTHS_LONG[+month.slice(5) - 1])} onClick={() => calendarSheet()} />
    <StatTile label={t('Body weight')} text={bw ? fmtNum(bw.w) + ' ' + S.unit : '–'} onClick={sheet(BodyWeightSheet)}
      note={delta === null ? (bw ? fmtDate(bw.d, true) : t('Log')) : t('{0} in 30 days', (delta > 0 ? '+' : delta < 0 ? '−' : '') + fmtNum(Math.abs(delta)) + ' ' + S.unit)} />
    {(hasEffort(S) || hasEstimableEffort(S)) && <StatTile label={t('Effort')} text={sum.avg == null ? '–' : fmtNum(toScale(kind, sum.avg)) + ' ' + scaleName(kind)}
      note={t('how close to failure')} onClick={sheet(EffortSheet)} />}
  </div>
}

function musclesInfoSheet() {
  useUI.getState().openSheet(() => <div className="m1v m1-detail"><h3>{t('Muscles')}</h3>
    <p>{t('Balance shows how many sets each muscle got, next to what your plan asks for.')}</p>
    <BodyMapLegend />
    <p>{t('Fatigue shows how recently each muscle was trained. High means rest.')}</p>
    <p>{t('Strength shows retained muscle strength. Train again to reset it.')}</p>
  </div>)
}

// How many of the last workouts the page lists; History has them all.
const RECENT = 3

// Progress = the analytics hub: how the lifts move, what the muscles got, and the history.
export default function Stats() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  useM1Canvas()
  const workouts = S.workouts
  const measured = (S.measurements || []).at(-1)
  return <div className="m1v m1-blue stats">
    <ScreenHeader title={t('Progress')} sub={tn('{0} workout so far', '{0} workouts so far', workouts.length)}>
      <button className="iconbtn" onClick={() => nav('/history')} aria-label={t('History')} title={t('History')}><Icon name="history" /></button>
    </ScreenHeader>

    <div className="cols">
      <div>
        <ExerciseProgress S={S} />
        <StatTiles S={S} />
      </div>
      {(workouts.length > 0 || Object.keys(loadOfWeeklyPlan(S)).length > 0) && <div>
        <div className="m1-sec-row"><h2 className="m1-sec">{t('Muscles')}</h2>
          <button type="button" className="iconbtn" onClick={musclesInfoSheet} aria-label={t('Details')}><Icon name="info" /></button></div>
        <MuscleBalance S={S} />
      </div>}
    </div>

    <h2 className="m1-sec">{t('Activity')}</h2>
    <div className="card m1-heat">
      <Heatmap
        S={S}
        metric={S.heatmapMetric === 'vol' ? 'vol' : 'time'}
        onMetricChange={metric => useStore.getState().update(s => { s.heatmapMetric = metric })}
        onDay={iso => { const ws = workouts.filter(w => workoutDay(w) === iso); if (ws.length === 1) workoutDetailSheet(ws[0]); else if (ws.length) calendarSheet(iso); else dayOverrideSheet(iso) }}
      />
    </div>

    {workouts.length > 0 && <>
      <div className="m1-sec-row"><h2 className="m1-sec">{t('Recent workouts')}</h2>
        <button type="button" className="m1-sec-link" onClick={() => nav('/history')}>{t('All')} {fmtNum(workouts.length)}</button></div>
      <div className="list m1-recent">{[...workouts].reverse().slice(0, RECENT).map(w => <WorkoutRow key={w.id} w={w} pictured onClick={() => workoutDetailSheet(w)} />)}</div>
    </>}

    <h2 className="m1-sec">{t('More')}</h2>
    <div className="sect-b">
      {S.routines.length > 0 && <Row title={t('Weekly muscle volume')} value={t('From your plan')} accessory="chevron" onClick={() => useUI.getState().openSheet(() => <WeeklyPlanVolume />)} />}
      {workouts.length > 0 && <Row title={t('Structural balance')} value={t('Weakest lift')} accessory="chevron" onClick={() => nav('/structural-balance')} />}
      {workouts.length > 0 && <Row title={t('Progress photos')} value={t('By date')} accessory="chevron" onClick={() => nav('/progress-photos')} />}
      <Row title={t('Body measurements')} value={measured ? fmtDate(measured.d, true) : null} accessory="chevron" onClick={() => nav('/measurements')} />
    </div>
  </div>
}
