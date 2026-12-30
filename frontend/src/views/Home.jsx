import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { effectiveRoutines, effectiveRoutineIds, nextTrainingDay, streakWeeks, lastBW, setsDoneActive } from '../lib/history.js'
import { fmtNum, fmtDate, todayISO, isoOf, weekStartOf, weekDayOffset, DAYS } from '../lib/format.js'
import { t, tn, dateLocale } from '../lib/i18n.js'
import { bwSheet, goalSheet, dayOverrideSheet, calendarSheet, startFlow, starterPlanSheet, bwDeltaColor, weighInsSheet, exerciseDetailSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import QueueRow from '../components/QueueRow.jsx'
import { queueOf, queueView, weekTally, pinState } from '../lib/queue.js'
import { scheduleModeOf } from '../lib/rotation.js'
import { useConnectionTrouble } from '../components/SyncBanner.jsx'
import { Button } from '../components/ui.jsx'
import { tappable } from '../lib/use-sheet-keyboard.js'
import { dayNoteOf } from '../lib/day-notes.js'
import { classifyToday } from '../lib/today-state.js'
import { sessionSummary, recoveryContext, nextWhen } from '../lib/today-session.js'
import { activeProgress, currentPosition } from '../lib/today-active.js'
import TodayHeader from '../components/today/TodayHeader.jsx'
import TodayPrimary from '../components/today/TodayPrimary.jsx'

// Home = Today: what to do now + a quick glance. Deep charts & history live in Stats.
// This view orchestrates: it reads the store and the domain helpers (schedule, rotation, queue,
// completion) and hands the answers to the presentation components in components/today/. The
// state of the day is classified in lib/today-state.js from facts decided here.
export default function Home() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  // The banner switched off and the sync stuck: a dot on the gear (Settings → Show connection status).
  const trouble = useConnectionTrouble()
  const [weekOffset, setWeekOffset] = useState(0)
  // Today is the first screen on the M1 canvas; the rest of the app keeps its own for now.
  useEffect(() => {
    document.body.classList.add('today-canvas')
    return () => document.body.classList.remove('today-canvas')
  }, [])

  const today = new Date()
  // A weekday can hold several routines. `todayRoutines` is the whole day; `routine` is the
  // first, kept for the one-routine glyph. The derived session name joins them (§9).
  const todayRoutines = effectiveRoutines(S, todayISO())
  const routine = todayRoutines[0] || null
  // A fulfilled pin (a coach session pinned to today and since done) reads as no override.
  const todayOvr = S.dayPlan[todayISO()] !== undefined && pinState(S, S.dayPlan[todayISO()]) !== 'done'
  const bw = lastBW(S)
  const prevBW = S.bodyweight.length > 1 ? S.bodyweight[S.bodyweight.length - 2] : null
  const delta = bw && prevBW ? bw.w - prevBW.w : null

  const ws = weekStartOf(S)
  // The first day of the shown week. Named for the role, not for Monday — which day that is
  // is the setting.
  const wkStart = new Date(today)
  wkStart.setDate(today.getDate() - weekDayOffset(today.getDay(), ws) + weekOffset * 7)
  const doneDays = new Set(S.workouts.map(w => w.d))
  // The last session logged for today, if any — what the row below reports instead of asking
  // you to start the one you already did. Last wins, so a second session names itself. Only once
  // today's plan is covered, though: a freestyle session on a planned day, or the rotation's
  // first session done when its next one is today's too, leaves the row offering what is still
  // to do, as Start and the progress row already do. A queue session is never "covered" by an
  // earlier workout: the queue only names one it does not count as done yet.
  const loggedToday = S.workouts.filter(w => w.d === todayISO())
  const queueIds = queueOf(S)?.ids || []
  const coveredToday = id => !queueIds.includes(id) && loggedToday.some(w => (Array.isArray(w.routineIds) ? w.routineIds : [w.routineId]).includes(id))
  const doneToday = (todayRoutines.every(r => coveredToday(r.id)) && loggedToday.at(-1)) || null
  const strip = []
  for (let i = 0; i < 7; i++) {
    const d = new Date(wkStart); d.setDate(wkStart.getDate() + i)
    const iso = isoOf(d)
    const eff = effectiveRoutineIds(S, iso).length > 0, ovr = S.dayPlan[iso] !== undefined, done = doneDays.has(iso)
    // A day off with a note (#261) reads as excused, not as a plan that went by.
    const dot = done ? ' done' : dayNoteOf(S, iso) ? ' noted' : ovr && eff ? ' ovr' : eff ? ' plan' : ''
    strip.push(<div key={i} className={'wday' + (iso === todayISO() ? ' today' : '')} {...tappable(() => dayOverrideSheet(iso))}>
      <div className="lbl">{t(DAYS[d.getDay()])}</div><div className="num">{d.getDate()}</div><div className={'dot' + dot} /></div>)
  }
  const wkEnd = new Date(wkStart); wkEnd.setDate(wkStart.getDate() + 6)
  const wkLabel = weekOffset === 0 ? t('This week') : `${wkStart.getDate()} ${wkStart.toLocaleDateString(dateLocale(), { month: 'short' })} – ${wkEnd.getDate()} ${wkEnd.toLocaleDateString(dateLocale(), { month: 'short' })}`

  // A coach week (S.queue) read through the same tolerant reader QueueRow uses, so a malformed
  // queue from another client shows the weekday dots, never an empty card.
  const queue = queueView(S, todayISO())
  // This card shows one thing or the other — QueueRow for a live queue, or Rotation chosen with
  // nothing built yet (S.scheduleMode), in which case there is no queue for QueueRow to render and
  // an empty-state card takes its place. Plan does the same in rotation mode: no weekday grid, only
  // the days that add a routine the loop does not have (Plan.jsx, "Also on fixed days").
  const rotating = scheduleModeOf(S) === 'rotation'
  // A planner-written queue (no rotationId) still names its weekday when it hasn't started yet —
  // that copy predates rotation and stays as it is. Our own rotation has no weekday of its own
  // (lib/rotation.js): naming one here — including on the pass's own one-day empty gap (THE
  // ONE-DAY BOUNDARY, rotation.js) or before a first routine is even added — would be the
  // fixed-week model leaking into a schedule that was never weekday-based.
  const liveQ = queueOf(S)
  const plannerQueue = !!queue && !liveQ?.rotationId
  // Ownership, not mere presence of a rotationId: a stale id left over from a rebuilt rotation
  // would otherwise still read as "this app manages it" (lib/rotation.js).
  const managedQueue = !!liveQ && !!S.rotation && liveQ.rotationId === S.rotation.id
  // The streak card's fraction: this calendar week's workouts over the weekdays with a plan, or,
  // in a coach week, the queue's sessions and your own days together (lib/queue.js weekTally).
  const { done: doneThisWeek, planned: plannedPerWeek } = weekTally(S, todayISO())

  const state = classifyToday({ active: S.active, hasRoutines: S.routines.length > 0, hasPlanToday: todayRoutines.length > 0, doneToday })
  // What the Planned command center shows, from the same effective routines Start uses: their
  // names and summed exercise count, the muscles they work most, this week's tally, and how long
  // since one of those muscles was trained (history only).
  let planned = null
  if (state.kind === 'planned') {
    const { count, focus } = sessionSummary(todayRoutines, S.customEx)
    planned = { names: todayRoutines.map(r => r.name), count, focus, exercises: todayRoutines.flatMap(r => r.ex || []), week: { done: doneThisWeek, planned: plannedPerWeek }, recovery: recoveryContext(S.workouts, focus) }
  }
  // What the Active command center shows, all from S.active: its own name (not today's schedule —
  // another workout may be the one running), its clock, how far along it is and where the marker
  // is. This week's tally is shown unchanged; an unfinished workout is not in it until it is saved.
  const live = state.kind === 'active'
    ? { start: S.active.start, progress: activeProgress(S.active), current: currentPosition(S.active), week: { done: doneThisWeek, planned: plannedPerWeek } }
    : null
  const rowName = S.active?.name
  // Rest: when you train next (nextTrainingDay, the same resolver the whole app uses, so overrides,
  // a coach queue and combined days are already in it) and how long since its main muscle was
  // trained. A rotation-managed pass has no weekday of its own, so it is only "tomorrow" or a date,
  // and with no pass built there is nothing to name. Recovery is the same history read Planned uses.
  let rest = null
  if (state.kind === 'rest') {
    const named = !(rotating && !plannerQueue)
    const n = named || liveQ ? nextTrainingDay(S, todayISO()) : null
    const sum = n ? sessionSummary(n.routines, S.customEx) : null
    rest = {
      next: n && { when: nextWhen(todayISO(), n.iso, { named }), names: n.routines.map(r => r.name), count: sum.count, focus: sum.focus },
      recovery: sum ? recoveryContext(S.workouts, sum.focus) : null,
    }
  }
  // A running session takes the page: the weekday strip folds away so it doesn't compete with it.
  const newUser = state.kind === 'new-user'
  const foldWeek = state.kind === 'active' && state.mode === 'live'
  const rescheduled = todayOvr && !!routine && !doneToday

  // Today's row: resume what is open, else start today's plan, else assign a day.
  const onToday = () => { if (S.active) nav('/workout'); else if (todayRoutines.length) startFlow(effectiveRoutineIds(S, todayISO())); else dayOverrideSheet(todayISO()) }
  // A chip on the coach week's progress row starts that one routine, in any order. A session
  // already in progress wins, as on the today row — starting another would overwrite it.
  const onQueueStart = id => { if (S.active) nav('/workout'); else startFlow([id]) }

  // The week: the weekday strip, or a coach week's progress row (components/QueueRow.jsx), or the
  // empty rotation card. The same body whether it sits open or folded under a running session.
  const weekBody = <>
    {/* A coach week runs by order, not by weekday, so its progress row stands in for the
        seven dots (components/QueueRow.jsx). The today row above stays as it is: the queue's
        next session reaches it through effectiveRoutineIds like any planned routine. */}
    {rotating ? (queue ? <QueueRow S={S} today={todayISO()} onStart={onQueueStart} managed={managedQueue} /> : <div className="empty">
      {t('No rotation yet. Add routines to it in Plan.')}
      <div style={{ marginTop: 10 }}><Button size="sm" variant="tinted" onClick={() => nav('/plan')}>{t('Set up in Plan')}</Button></div>
    </div>) : <>
      <div className="row between" style={{ marginBottom: 8 }}>
        <button className="iconbtn" style={{ width: 30, height: 30, fontSize: 15 }} onClick={() => setWeekOffset(w => w - 1)} aria-label={t('Previous week')}><Icon name="chevronLeft" /></button>
        <div className="small muted" style={{ fontWeight: 500 }}>{wkLabel}</div>
        <button className="iconbtn" style={{ width: 30, height: 30, fontSize: 15 }} onClick={() => setWeekOffset(w => w + 1)} aria-label={t('Next week')}><Icon name="chevronRight" /></button>
      </div>
      <div className="week">{strip}</div>
    </>}
  </>

  return <div className="narrow today" data-today-state={state.kind} data-today-mode={state.mode || undefined}>
    <TodayHeader title={user ? t('Hi {0}', user.name) : 'openGym'} dateLabel={today.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}
      trouble={trouble} onSettings={() => nav('/settings')} />

    {/* The command-center slot: one rendering per state (components/today/TodayPrimary.jsx). */}
    <TodayPrimary state={state} planned={planned} active={live} rest={rest} name={rowName}
      rescheduled={rescheduled}
      onPress={onToday} onChoose={() => nav('/workout')} onStarter={starterPlanSheet} onBuild={() => nav('/plan')} onPlan={() => nav('/plan')} onOpenExercise={exerciseDetailSheet} />

    {/* Everything below the command center is supporting, and recedes: one quiet group of rows —
        the week, the gym check-in, body weight and the streak — instead of four cards. What each
        shows, and whether it shows at all, depends on the state:
          week      open on Planned and Rest, folded under a live session, hidden for a new user
          check-in  always (it is about the gym, not the plan); the only row a new user gets
          weight    a compact row, no chart (that is in Stats), hidden for a new user
          streak    a one-line row; its "this week" fraction only where no tile shows it
        Behaviour of every row is as it was. */}
    <div className="today-secondary">
    <div className="m1-group">
    {!newUser && (foldWeek
      ? <details className="m1-g-week fold"><summary><span>{t('Week')}</span><Icon name="chevronRight" /></summary>{weekBody}</details>
      : <section className="m1-g-week">{weekBody}</section>)}

    {/* Jump to the gym check-in cards (QR membership codes). Shown here as a quick tap on
        arrival at the gym; folds away per user via the "Gym check-in" switch in Settings. */}
    {S.checkIn !== false && (
      <div className="m1-row tappable" {...tappable(() => nav('/checkin'))}>
        <span className="m1-row-ic"><Icon name="qr" /></span>
        <span className="m1-row-t">{t('Check in')}</span>
        <span className="m1-row-sub">{t('At the gym')}</span>
        <Icon name="chevronRight" className="chev" />
      </div>
    )}

    {!newUser && S.showWeightCard !== false && <div className="m1-bw">
      <div className="row between bw-head">
        <h2>{t('Body weight')}</h2>
        <div className="row" style={{ gap: 6 }}>
          <Button size="sm" variant="ghost" icon="target" className={S.targetW ? 'm1-goal' : undefined} onClick={goalSheet}>{S.targetW ? fmtNum(S.targetW) : t('Goal')}</Button>
          <Button size="sm" variant="tinted" icon="plus" onClick={() => bwSheet()}>{t('Log')}</Button>
        </div>
      </div>
      {bw ? <>
        <div className="row m1-bw-now">
          <div className="m1-bw-val">{fmtNum(bw.w)} <span>{S.unit}</span></div>
          {/* only when it actually moved — an unchanged weight used to read as "− 0" */}
          {!!delta && (
            <span className="small row" style={{ gap: 2, fontWeight: 500, color: bwDeltaColor(delta, bw.w) }}>
              <Icon name={delta > 0 ? 'arrowUp' : 'arrowDown'} style={{ fontSize: 12 }} />
              {fmtNum(Math.abs(delta))}
            </span>
          )}
          <span className="dim small" style={{ marginInlineStart: 'auto' }}>{fmtDate(bw.d, true)}</span>
        </div>
        {/* every weigh-in, week by week with its average (Discord 'Weight'); the curve itself lives in Stats */}
        <div className="row between m1-bw-foot">
          {S.targetW ? (
            <div className="small row m1-goal" style={{ gap: 5 }}>
              <Icon name="target" style={{ fontSize: 13 }} />
              <span>{Math.abs(S.targetW - bw.w) < 0.05 ? t('reached!') : t(S.targetW > bw.w ? '{0} to gain' : '{0} to lose', fmtNum(Math.abs(S.targetW - bw.w)) + ' ' + S.unit)}</span>
            </div>
          ) : <span />}
          <Button size="sm" variant="ghost" trailingIcon="chevronRight" onClick={weighInsSheet}>{t('All weigh-ins')}</Button>
        </div>
      </> : <div className="muted small">{S.weighIn === false
        ? t('No weigh-ins yet. Log your weight to start the curve.')
        : t("No weigh-ins yet. Log your weight to start the curve (we also ask before every workout).")}</div>}
    </div>}

    {/* The streak and the running total. The week's fraction is on the tile whenever one shows;
        it stays here only on a rest day, where nothing else says it. With no workouts logged there
        is nothing to count and no calendar to open, so the row is not there. */}
    {!newUser && S.workouts.length > 0 && <div className="m1-row m1-streak tappable" {...tappable(() => calendarSheet())}>
      <span className="m1-row-ic warm"><Icon name={streakWeeks(S) > 0 ? 'flame' : 'calendar'} /></span>
      <span className="m1-row-t">{streakWeeks(S) > 0 ? t('{0} week streak', streakWeeks(S)) : tn('{0} workout total', '{0} workouts total', S.workouts.length)}</span>
      <span className="m1-row-sub">{state.kind === 'rest'
        ? `${doneThisWeek}${plannedPerWeek ? ' / ' + plannedPerWeek : ''} ${t('this week')}`
        : streakWeeks(S) > 0 ? tn('{0} workout total', '{0} workouts total', S.workouts.length) : ''}</span>
      <Icon name="chevronRight" className="chev" />
    </div>}
    </div>
    </div>
  </div>
}
