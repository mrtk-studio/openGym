/** ISO days ("2027-04-20") throughout, so they compare as text. */
export type Day = string
/** "mine" is whoever is asking. */
export type Side = 'ours' | 'mine'
export type GoalKind = 'down' | 'up' | 'steps'
export type GoalState = 'active' | 'paused' | 'reached' | 'dropped'
export type Decision = 'keep' | 'adjust' | 'pause' | 'drop'
export type ActionResult = 'done' | 'partly' | 'not-done'

// Nothing here is a sentence: the two people can read the same goal in different languages.
export type Status =
  | { k: 'on-track' | 'past-date' | 'update-needed' | 'reached' | 'steps-done' | 'paused' }
  | { k: 'behind'; by: number }
  | { k: 'steps-late'; n: number }
export type Progress = { left: number } | { done: number; of: number }
export interface PlanChange { target?: [number, number]; due?: [Day | null, Day | null] }

export interface GoalUpdate {
  id: string
  day: Day
  value: number
  note: string
  by: string
  /** The first value entered, once it was corrected. Each correction is also an event. */
  was: number | null
  removed: boolean
}
/** A straight line from a value on a day to a target. A changed target or date adds another. */
export interface PlanLine { day: Day; value: number; target: number; due: Day | null; by: string }
export interface GoalStep { id: string; label: string; due: Day | null; done: Day | null }
export interface Milestone { id: string; amount: number; due: Day | null; reached: Day | null }
export type GoalEvent = { id: string; day: Day; by: string } & (
  | ({ k: 'plan' } & PlanChange)
  | { k: 'correct'; of: Day; value: [number, number] }
  | { k: 'remove'; of: Day; value: number }
  | { k: 'step'; label: string; done: boolean; was: Day | null }
  | { k: 'state'; from: GoalState; to: GoalState }
  | { k: 'share' }
)
export interface Goal {
  name: string
  kind: GoalKind
  /** "$", or the word that follows the number, such as "books". */
  unit: string
  why: string
  plans: [PlanLine, ...PlanLine[]]
  updates: GoalUpdate[]
  steps: GoalStep[]
  milestones: Milestone[]
  events: GoalEvent[]
  state: GoalState
  /** Private goals only. */
  onToday: boolean
  /** The last update went the wrong way, and nobody has answered it yet. */
  setback: boolean
  /** The last commands it took, so that one sent again changes nothing. */
  cmds: string[]
}

/** What the goal form hands over. */
export interface GoalDraft {
  name: string
  side: Side
  kind: GoalKind
  unit: string
  why: string
  start: number
  target: number
  startDay: Day
  due: Day | null
  steps: { id: string; label: string; due: Day | null }[]
  milestones: { id: string; amount: number; due: Day | null }[]
}

export interface ReviewItemDraft {
  /** The goal as it was when it was answered (`basisOf`). */
  basis: string
  value: string
  ticked: string[]
  helped: string
  hindered: string
  decision: Decision | null
  target: string
  due: string
}
/** What has been entered in a review so far, kept when it is left halfway. */
export interface ReviewDraft {
  page: string | null
  results: Record<string, ActionResult>
  items: Record<string, ReviewItemDraft>
  /** By member id. */
  actions: Record<string, string>
}
export interface ReviewItem {
  goalId: string
  name: string
  kind: GoalKind
  unit: string
  progress: Progress
  status: Status | null
  helped: string
  hindered: string
  decision: Decision
  change: PlanChange | null
}
export interface ReviewAction { id: string; by: string; text: string; result: ActionResult | null }
export interface Review {
  /** Null while it is being filled in. */
  outcome: 'finished' | 'skipped' | null
  draft: ReviewDraft | null
  items: ReviewItem[]
  actions: ReviewAction[]
  notes: { id: string; day: Day; by: string; text: string }[]
  cmds: string[]
}

/** A document as storage holds it, with whose it is and its revision. */
export interface Held<T> { id: string; shared: boolean; rev: number; deleted?: Day | null; doc: T }
export type HeldReview = Held<Review> & { due: Day }
/** Everything one person may see. */
export interface World {
  household: boolean
  people: { id: string; name: string }[]
  goals: Held<Goal>[]
  reviews: HeldReview[]
}

export type Command = { id: string; today: Day } & (
  | { do: 'add'; goal: string; draft: GoalDraft }
  | { do: 'edit'; goal: string; over: number; draft: GoalDraft }
  | { do: 'update'; goal: string; value: number; day: Day; note: string }
  | { do: 'correct'; goal: string; update: string; value: number }
  | { do: 'remove-update'; goal: string; update: string }
  | { do: 'step'; goal: string; step: string; done: boolean }
  | { do: 'state'; goal: string; state: GoalState }
  | { do: 'keep-plan' | 'share' | 'delete' | 'restore'; goal: string }
  | { do: 'on-today'; goal: string; on: boolean }
  | { do: 'review-draft' | 'review-finish'; review: string; side: Side; due: Day; over: number; draft: ReviewDraft }
  | { do: 'review-skip'; review: string; side: Side; due: Day; over: number }
)
/** One document to save over revision `over`; 0 adds it. */
export type Write =
  | { kind: 'goal'; id: string; over: number; shared: boolean; deleted: boolean; doc: Goal }
  | { kind: 'review'; id: string; over: number; shared: boolean; due: Day; doc: Review }
export type Refused = 'missing' | 'changed' | 'not-allowed' | 'invalid'
export type Outcome = { ok: true; writes: Write[] } | { ok: false; why: Refused }
