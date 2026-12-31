import TrainerNotice from '../components/TrainerNotice.jsx'
import { lookOnStart } from '../components/WhatsNew.jsx'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { effectiveRoutines, effectiveRoutineIds, nextTrainingDay, lastBW } from '../lib/history.js'
import { streakInfo } from '../lib/streak.js'
import { StreakParty } from '../components/Streak.jsx'
import { StreakRuleWelcome } from '../components/StreakRule.jsx'
import { fmtNum, fmtDate, todayISO } from '../lib/format.js'
import { t, dateLocale, useLang, exerciseNameFor } from '../lib/i18n.js'
import { bwSheet, goalSheet, dayOverrideSheet, exerciseHistorySheet, starterPlanSheet, bwDeltaColor, weighInsSheet, exerciseDetailSheet, workoutDetailSheet } from '../sheets.jsx'
import { startOrPreview, startPickerSheet } from '../components/StartSheets.jsx'
import { daySessionsStatus } from '../lib/day-sessions.js'
import { deriveSessionName } from '../lib/session-merge.js'
import Icon from '../components/Icon.jsx'
import QueueRow from '../components/QueueRow.jsx'
import { queueOf, queueView, weekTally, pinState } from '../lib/queue.js'
import { workoutsLeft } from '../lib/week-left.js'
import { WeeklySetsHomeLine } from '../components/WeeklySets.jsx'
import { RecapHomeCard } from '../components/Recap.jsx'
import { scheduleModeOf } from '../lib/rotation.js'
import { useConnectionTrouble } from '../components/SyncBanner.jsx'
import { Button } from '../components/ui.jsx'
import { classifyToday } from '../lib/today-state.js'
import { sessionSummary, nextWhen } from '../lib/today-session.js'
import { activeProgress, currentPosition } from '../lib/today-active.js'
import TodayHeader from '../components/today/TodayHeader.jsx'
import TodayPrimary from '../components/today/TodayPrimary.jsx'
import WeekTile from '../components/today/WeekTile.jsx'
import TodayRow from '../components/today/TodayRow.jsx'
import TodayGo from '../components/today/TodayGo.jsx'
import '../components/today/today.css'
import { todayNote } from '../lib/today-note.js'
import { hasConsent } from '../lib/coach.js'
import { useCoachStatus } from '../lib/coach-api.js'
import { useCoachGate } from '../lib/use-coach-gate.js'
import { weekStrip } from '../lib/week-strip.js'
import { useM1Canvas } from '../lib/use-m1-canvas.js'
import { exerciseProgress, usualMinutes } from '../lib/today-progress.js'
import { finishedDay } from '../lib/today-finished.ts'
import { exOr } from '../lib/exercises.js'
import WeightRate from '../components/WeightRate.jsx'
import { programmeChip } from '../lib/programmes.js'
import { SeasonDeco } from '../components/Seasonal.jsx'
import { WrappedHomeCard } from '../components/WrappedEntry.jsx'
import { DeloadCard } from '../components/DeloadCard.jsx'
import FoodCard from '../components/food/FoodCard.jsx'
import RecoveryHint from '../components/RecoveryHint.jsx'
import { FastingLine } from '../components/SisterApps.jsx'
import { ChallengesCard } from '../components/Challenges.jsx'
import { isOn } from '../lib/modules.js'
import { Arranged, CustomizeLink } from '../components/PageLayout.jsx'

// How many muscles the line under the title names.
const HERO_MUSCLES = 3
const upper = s => s.charAt(0).toUpperCase() + s.slice(1)

// Home = Today: one list with what to do now, and its main button always in reach. Deep charts & history live in Stats.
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
  useM1Canvas()
  // Once per app start: What's new after an update, or that a newer APK is out (components/WhatsNew.jsx).
  // Only once the profile is in: before that an upgrade looks like a fresh install and its notes are lost.
  const ready = useStore(s => s.ready)
  useEffect(() => { if (ready) lookOnStart(useStore.getState().S, () => nav('/settings/about')) }, [ready])

  const today = new Date()
  // A weekday can hold several routines. `todayRoutines` is the whole day; `routine` is the
  // first, kept for the one-routine glyph. The derived session name joins them (§9).
  const todayRoutines = effectiveRoutines(S, todayISO())
  const routine = todayRoutines[0] || null
  // A fulfilled pin (a coach session pinned to today and since done) reads as no override.
  const todayOvr = S.dayPlan[todayISO()] !== undefined && pinState(S, S.dayPlan[todayISO()], todayISO(), todayISO()) !== 'done'
  const bw = lastBW(S)
  const prevBW = S.bodyweight.length > 1 ? S.bodyweight[S.bodyweight.length - 2] : null
  const delta = bw && prevBW ? bw.w - prevBW.w : null

  const { days: strip, range: wkLabel } = weekStrip(S, weekOffset)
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
  const tally = weekTally(S, todayISO())
  const { done: doneThisWeek, planned: plannedPerWeek } = tally
  const left = workoutsLeft(S, todayISO())
  // The streak with its best run and freezes (lib/streak.js), read back from the workouts.
  const todayKey = todayISO()
  const streak = useMemo(() => streakInfo(S, todayKey), [S.workouts, S.weekStart, S.streakRule, S.recoverySessions, S.recoveryStreak, S.activities, S.activityStreak, todayKey]) // eslint-disable-line react-hooks/exhaustive-deps
  // The Coach's row: its status is polled only for someone who agreed to use it, as nothing can be
  // waiting for anyone else. The other training notes say why a weight changes, and the workout
  // says that beside the weight itself, so only a note with somewhere to go shows here.
  const coachOn = useCoachGate().ok && hasConsent(S)
  const status = useCoachStatus(coachOn)
  const pending = coachOn ? status.pending : null   // the last answer outlives a Coach switched off
  const leftIds = todayRoutines.filter(r => !coveredToday(r.id)).map(r => r.id).join()
  const langV = useLang()   // the note is kept between renders, but not across a language change
  const note = useMemo(() => {
    const ids = leftIds.split(',')
    // It reads the whole history, and an import can bring in an entry the engine cannot read.
    // An optional line must not take the first screen down with it.
    try { return todayNote(S, { routines: todayRoutines, left: todayRoutines.filter(r => ids.includes(r.id)), pending }) } catch { return null }
  }, [S, todayKey, leftIds, pending, langV]) // eslint-disable-line react-hooks/exhaustive-deps
  // Settings → Modules (lib/modules.js): what a module switched off hides here.
  const on = id => isOn(S, id)

  // A weekday trained separately (#908): the hero is the next session still to do, and each of the
  // day's sessions has a row of its own under it, with its own start and its own done. Only while
  // nothing runs; a running one is the hero.
  const apartSessions = S.active ? [] : daySessionsStatus(S, todayISO()).filter(x => x.routines.length)
  const splitDay = apartSessions.length > 1
  const heroRoutines = (splitDay && apartSessions.find(x => !x.done)?.routines) || todayRoutines
  const heroIds = () => splitDay ? heroRoutines.map(r => r.id) : effectiveRoutineIds(useStore.getState().S, todayISO())

  const state = classifyToday({ active: S.active, hasRoutines: S.routines.length > 0, hasPlanToday: todayRoutines.length > 0, doneToday })
  // What a planned day shows, from the same effective routines Start uses: their names and exercises,
  // the muscles they work most and how long they usually take.
  let planned = null
  if (state.kind === 'planned') {
    const { count, muscles } = sessionSummary(heroRoutines, S.customEx, HERO_MUSCLES)
    planned = { names: heroRoutines.map(r => r.name), count, focus: muscles, minutes: usualMinutes(S.workouts, heroRoutines.map(r => r.id)), exercises: heroRoutines.flatMap(r => r.ex || []) }
  }
  // What an open session shows, all from S.active: its own name (not today's schedule —
  // another workout may be the one running), its clock, how far along it is and where the marker
  // is. This week's tally is shown unchanged; an unfinished workout is not in it until it is saved.
  const live = state.kind === 'active'
    ? { start: S.active.start, progress: activeProgress(S.active), current: currentPosition(S.active), exercises: (S.active.entries || []).map(e => ({ sets: e.sets?.length, ...e.target, id: e.id })) }
    : null
  const rowName = S.active?.name
  // When you train next, on a rest day and once today is done (nextTrainingDay, the same resolver the
  // whole app uses, so overrides, a coach queue and combined days are already in it). A
  // rotation-managed pass has no weekday of its own, so it is only "tomorrow" or a date, and with no
  // pass built there is nothing to name.
  let next = null
  if (!S.active && (state.kind === 'rest' || doneToday)) {
    const named = !(rotating && !plannerQueue)
    const n = named || liveQ ? nextTrainingDay(S, todayISO()) : null
    next = n && { when: nextWhen(todayISO(), n.iso, { named }), names: n.routines.map(r => r.name) }
  }
  const newUser = state.kind === 'new-user'
  const rescheduled = todayOvr && !!routine && !doneToday

  // The main button: resume what is open, else start today's plan (or preview it), else assign a day.
  const againOpts = () => todayRoutines.length ? { again: () => startOrPreview(effectiveRoutineIds(useStore.getState().S, todayISO())) } : {}
  const onToday = () => { if (S.active) nav('/workout'); else if (todayRoutines.length) startOrPreview(heroIds()); else dayOverrideSheet(todayISO()) }
  // A chip on the coach week's progress row starts that one routine, in any order. A session
  // already in progress wins, as on the today row — starting another would overwrite it.
  const progChip = programmeChip(S)
  const onQueueStart = id => { if (S.active) nav('/workout'); else startOrPreview([id]) }
  // The week card: the seven dots, or a coach week's progress row (components/QueueRow.jsx), which runs
  // by order, not by weekday, or the empty rotation card. The queue's next session reaches the hero
  // through effectiveRoutineIds like any planned routine.
  const week = <WeekTile flat done={doneThisWeek} planned={plannedPerWeek} days={strip} range={wkLabel} onDay={dayOverrideSheet}
    onPrev={() => setWeekOffset(w => w - 1)} onNext={() => setWeekOffset(w => w + 1)}
    note={left && left.left <= 0 ? t('All done this week. Nice.') : null}>
    {rotating ? (queue ? <QueueRow S={S} today={todayISO()} onStart={onQueueStart} managed={managedQueue} /> : <div className="empty">
      {t('No rotation yet. Add routines to it in Plan.')}
      <div style={{ marginTop: 10 }}><Button size="sm" variant="tinted" onClick={() => nav('/plan')}>{t('Set up in Plan')}</Button></div>
    </div>) : null}
  </WeekTile>
  // Progress: an exercise of today's session (or the last one trained) with two sessions to compare.
  const showProgress = !newUser && S.workouts.length > 0
  const progress = showProgress ? exerciseProgress(S, (live?.exercises || planned?.exercises || []).map(e => e.id)) : null
  const lift = progress && upper(exerciseNameFor(exOr(progress.id)))
  const best = progress && fmtNum(progress.points.at(-1).w) + ' ' + S.unit
  // A lighter day is no news for a row that says "best"; less help on an assisted lift is.
  const moved = progress?.better && fmtNum(Math.abs(progress.change)) + ' ' + S.unit

  // What was logged today, in the order you did it (#1538), once the plan is covered: each opens
  // what you did (Discord), with Start another session there for a second one.
  const finished = !S.active && doneToday ? [...loggedToday].sort((a, b) => (a.start || 0) - (b.start || 0))
    .map(w => ({ ...finishedDay(w), id: w.id, onOpen: () => workoutDetailSheet(w, againOpts()) })) : null
  const sessions = splitDay && !finished
    ? apartSessions.map(x => ({ key: x.ids.join('+'), name: deriveSessionName(x.routines.map(r => r.name)), done: !!x.done, onOpen: () => startOrPreview(x.ids) })) : null
  const go = newUser ? { label: t('Choose a routine'), icon: 'arrowRight', onClick: starterPlanSheet }
    : state.mode === 'editing' ? { label: t('Edit workout'), icon: 'pencil', onClick: onToday }
      : state.mode === 'backfill' ? { label: t('Resume'), icon: 'play', onClick: onToday }
        : state.kind === 'active' ? { label: t('Continue workout'), icon: 'play', onClick: onToday }
          : state.kind === 'planned' && !doneToday ? { label: t('Start workout'), icon: 'arrowRight', onClick: onToday } : null

  return <div className={'narrow today' + (go ? ' has-go' : '')} data-today-state={state.kind} data-today-mode={state.mode || undefined}>
    <TodayHeader dateLabel={today.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}
      initial={user?.name ? user.name.trim().charAt(0).toUpperCase() : null} trouble={trouble}
      onSettings={() => nav('/settings')} onAccount={() => nav('/settings/account')} deco={<SeasonDeco spot="header-bats" />} />
    <TrainerNotice />
    {/* A running programme (lib/programmes.js) wrote this week's plan: where it stands, one tap from its screen. */}
    {progChip && <button type="button" className="chip ichip prog-chip" onClick={() => nav('/plan/programmes')}><Icon name="calendar" /><span>{progChip}</span></button>}

    {/* One rendering per state (components/today/TodayPrimary.jsx). */}
    <TodayPrimary state={state} name={rowName} planned={planned} rescheduled={rescheduled} active={live} finished={finished} next={next}
      sessions={sessions} week={week} onBuild={() => nav('/plan')} onFreestyle={() => nav('/workout')} onPlan={() => nav('/plan')} onOpenExercise={exerciseDetailSheet} />

    {/* openNutrition's fasting window (lib/sister-nutrition.js), when this device is linked. */}
    <FastingLine />
    {/* Christmas (lib/seasonal.js): the advent calendar's card, 1 to 24 December, from the theme's chunk. */}
    <SeasonDeco spot="home-advent" />
    {/* December and January: the year in openGym is ready (lib/wrapped.js homeCardYear). */}
    {on('motivation') && <WrappedHomeCard S={S} />}
    {/* A new profile picks how forgiving its streak is, once, right under the plan it starts with
        (components/StreakRule.jsx). */}
    {on('motivation') && S.streakRuleAsk === true && !S.streakRule && <StreakRuleWelcome />}

    {/* The cards below the plan are yours to arrange: Customize at the end of the page
        (components/PageLayout.jsx). Each keeps its own rule for when it has something to say. */}
    <div className="today-secondary">
      <Arranged page="home" S={S} items={[
        // The best lift of today's session, or of the last exercise trained; its history is a tap away.
        { id: 'streak', node: showProgress && <>
          {progress && <div className="td-best"><TodayRow label={t('{0} best', lift)}
            value={!moved ? best : progress.change > 0 ? t('{0}, up {1}', best, moved) : t('{0}, down {1}', best, moved)} onClick={() => exerciseHistorySheet(progress.id)} /></div>}
          {on('motivation') && <StreakParty S={S} info={streak} tally={tally} />}
          {/* The muscle with the most room this week (Settings → Look & Home), straight to its card in Stats. */}
          {S.homeMuscleSets === true && <WeeklySetsHomeLine S={S} onOpen={() => nav('/stats?section=lifts')} />}
        </> },
        // A Coach result waiting.
        { id: 'note', node: !newUser && note?.to && <div className="td-coach"><TodayRow label={note.text} value={note.cta} onClick={() => nav(note.to)} /></div> },
        // What was eaten today, and Add food (components/food/FoodCard.jsx).
        { id: 'food', node: on('food') && <FoodCard /> },
        // Monday: Your week; the 1st: Your month (lib/recap.js). Off in Settings → Look & Home.
        { id: 'recap', node: <RecapHomeCard S={S} /> },
        // What has rested and what is still recovering, kindly (lib/recovery-hint.js).
        { id: 'recovery', node: on('health') && <RecoveryHint S={S} /> },
        // A deload week now or next, or a lighter week suggested (lib/deload-cycle.js).
        { id: 'deload', node: <DeloadCard S={S} /> },
        // This month's three challenges and how far you are (lib/challenges.js).
        { id: 'challenges', node: <ChallengesCard S={S} /> },
        // Jump to the gym check-in cards (QR membership codes): a quick tap on arrival at the gym.
        { id: 'checkin', node: on('checkin') && <div className="td-checkin"><TodayRow label={t('Check in')} value={t('At the gym')} onClick={() => nav('/checkin')} /></div> },
        // Body weight as one compact block, no chart (that is in Stats); not for a new user yet.
        { id: 'bodyweight', node: on('body') && !newUser && <div className="m1-group"><div className="m1-bw">
          <div className="row between bw-head">
            <h2>{t('Body weight')}</h2>
            <div className="row" style={{ gap: 6 }}>
              <Button size="sm" variant="ghost" icon="target" className={S.targetW ? 'bw-goal m1-goal' : 'bw-goal'} onClick={goalSheet}>{S.targetW ? fmtNum(S.targetW) : t('Goal')}</Button>
              <Button size="sm" variant="tinted" icon="plus" onClick={() => bwSheet()}>{t('Log')}</Button>
            </div>
          </div>
          {bw ? <>
            <div className="row m1-bw-now">
              <div className="m1-bw-val">{fmtNum(bw.w)} <span>{S.unit}</span></div>
              {/* only when it actually moved — an unchanged weight used to read as "− 0" */}
              {!!delta && (
                <span className="small row" style={{ gap: 2, fontWeight: 500, color: bwDeltaColor(delta, bw.w) }}>
                  <Icon name={delta > 0 ? 'arrowUp' : 'arrowDown'} style={{ fontSize: 'var(--fs-caption)' }} />
                  {fmtNum(Math.abs(delta))}
                </span>
              )}
              <span className="dim small" style={{ marginInlineStart: 'auto' }}>{fmtDate(bw.d, true)}</span>
            </div>
            {/* the weekly rate and, with one set, how it sits in its corridor (#759) */}
            <WeightRate S={S} />
            {/* every weigh-in, week by week with its average (Discord 'Weight'); the curve itself lives in Stats */}
            <div className="row between m1-bw-foot">
              {S.targetW ? (
                <div className="small row m1-goal" style={{ gap: 5 }}>
                  <Icon name="target" style={{ fontSize: 'var(--fs-footnote)' }} />
                  <span>{Math.abs(S.targetW - bw.w) < 0.05 ? t('reached!') : t(S.targetW > bw.w ? '{0} to gain' : '{0} to lose', fmtNum(Math.abs(S.targetW - bw.w)) + ' ' + S.unit)}</span>
                </div>
              ) : <span />}
              <Button size="sm" variant="ghost" trailingIcon="chevronRight" data-tour="home-weighins" onClick={weighInsSheet}>{t('All weigh-ins')}</Button>
            </div>
          </> : <div className="muted small">{S.weighIn === false
            ? t('No weigh-ins yet. Log your weight to start the curve.')
            : t("No weigh-ins yet. Log your weight to start the curve (we also ask before every workout).")}</div>}
        </div></div> },
      ]} />
      {/* Train in the tab bar jumps straight into the planned session, so without this row the picker
          (freestyle, your other routines) could not be reached on a planned day. It starts nothing itself. */}
      {(state.kind === 'planned' || state.kind === 'rest') && <div className="td-door"><TodayRow label={t('Choose a different workout')} onClick={startPickerSheet} /></div>}
      <CustomizeLink page="home" />
    </div>
    {go && <TodayGo {...go} />}
  </div>
}
