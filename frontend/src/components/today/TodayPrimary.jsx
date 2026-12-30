import TodayHero from './TodayHero.jsx'
import TodayActiveHero from './TodayActiveHero.jsx'
import TodayRestHero from './TodayRestHero.jsx'
import TodayNewUser from './TodayNewUser.jsx'
import RecoveryTile from './RecoveryTile.jsx'

// The state-aware slot at the top of Today: one dedicated presentation per state, each with its
// own energy — New User guided, Planned bold, Active urgent, Rest calm. Presentation only: Home
// decides the state (lib/today-state.js) and hands over what to say; taps go back as callbacks.
//
//   state      { kind, mode, done } from classifyToday
//   name       the open session's name (active)    rescheduled   planned, from a day override
//   week       the week card (WeekTile), the same one in every state but New User
//   planned    { names, count, focus, minutes, exercises, recovery }   the Planned command center
//   active     { start, progress, current, exercises }   an open session (lib/today-active.js)
//   rest       { next, recovery }                        the next session, and recovery for its muscles
export default function TodayPrimary({ state, planned: plan, active: live, rest, week, name, rescheduled, onPress, onChoose, onStarter, onBuild, onPlan, onOpenExercise }) {
  const { kind, mode, done } = state

  if (kind === 'new-user') {
    return <div className="today-primary" data-tour="today" data-state="new-user">
      <TodayNewUser onStarter={onStarter} onBuild={onBuild} onFreestyle={onChoose} />
    </div>
  }

  if (kind === 'active') {
    return <div className="today-primary" data-tour="today" data-state="active" data-mode={mode}>
      <TodayActiveHero mode={mode} name={name} start={live.start} progress={live.progress} current={live.current} exercises={live.exercises} onResume={onPress} onOpenExercise={onOpenExercise} />
      {week}
    </div>
  }

  if (kind === 'planned') {
    return <div className="today-primary" data-tour="today" data-state="planned">
      <TodayHero names={plan.names} count={plan.count} focus={plan.focus} minutes={plan.minutes} exercises={plan.exercises} rescheduled={rescheduled} done={done} onStart={onPress} onOpenExercise={onOpenExercise} />
      {week}
      <RecoveryTile recovery={plan.recovery} />
    </div>
  }

  // rest: the recovery row only with real history.
  return <div className="today-primary" data-tour="today" data-state="rest">
    <TodayRestHero done={done} next={rest.next} onPlan={onPlan} />
    {week}
    {rest.next && rest.recovery && <RecoveryTile recovery={rest.recovery} />}
  </div>
}
