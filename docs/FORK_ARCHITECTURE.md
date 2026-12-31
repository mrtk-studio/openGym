# Fork Architecture & Customization Contract

## Purpose

This fork turns openGym into a mobile-first personal training system while preserving the upstream project's proven workout engine, offline behavior, sync, import/export compatibility, and native packaging.

The product experience may diverge substantially from upstream. The underlying training and persistence engine should diverge as little as practical.

## Product direction

The primary product surface is mobile. The target top-level experience is:

1. **Today** — today's training, readiness/recovery context, weekly consistency, and useful recent progress.
2. **Train** — fast, one-handed workout execution and resume behavior.
3. **Plan** — routines, schedule, programming, and exercise management.
4. **Progress** — history, strength, measurements, body composition, muscle/recovery views.
5. **Coach** — explain, detect, recommend, and propose changes; user approval remains required before training-plan changes are applied.

The existing application already contains most underlying capabilities. Prefer recomposition and presentation of existing data over new persistence fields.

## Architecture observed at fork baseline

- React 19 + Vite frontend using React Router.
- A single persisted Zustand store in `frontend/src/store/useStore.js`; ephemeral UI state is separated in `useUI.js`.
- Domain/training logic is concentrated in framework-free helpers under `frontend/src/lib`, with colocated tests.
- Existing routes include Home, CheckIn, Plan, RoutineEdit, Workout, Stats, History, Library, Muscles, StructuralBalance, ProgressPhotos, Measurements, Settings, Coach, and Admin.
- `TabBar.jsx` currently exposes Home, Plan, a central Start/Resume action, Stats, and Exercises.
- Active workouts deliberately suppress the normal tab bar and own the full screen.
- Capacitor wraps the same frontend for native Android/iOS. Native-only behavior is gated through the mobile layer.
- Server persistence remains file-based. Client state is local-first and synced when applicable.
- The codebase is intentionally dependency-light.

## Change zones

### GREEN — safe to customize aggressively

These areas define our product identity and may diverge substantially:

- visual design system and CSS
- typography, spacing, surfaces, icon presentation, motion
- page composition and information hierarchy
- dashboard/Today presentation
- navigation labels and presentation
- new presentational components
- progress visualization using existing derived data
- onboarding presentation
- Coach presentation layer
- empty/loading/error-state presentation

Even in GREEN areas, preserve accessibility and existing behavioral contracts.

### YELLOW — change with architectural review and tests

These areas connect presentation to product behavior:

- `frontend/src/store/useStore.js`
- workout execution views
- routine editing
- `App.jsx` routing/shell behavior
- `TabBar.jsx` navigation behavior
- AI Coach request/proposal flows
- exercise catalogue behavior
- notifications and timers
- Capacitor/native integration
- API endpoints
- analytics/recovery/history derivations

Before modifying a YELLOW area: identify the existing contract, reuse existing helpers where possible, and add/update tests for behavioral changes.

### RED — protected core initially

Do not redesign or replace these systems without an explicit architecture decision:

- persistence format and storage architecture
- server/client synchronization protocol
- revision/conflict/adoption behavior
- backup/import/export compatibility
- workout history interpretation
- exercise identifiers and catalogue compatibility
- authentication/passkey behavior
- progression calculations
- 1RM calculations
- workout completion/session reduction
- core recovery calculations
- native durability/backup behavior

A visual requirement is not sufficient reason to modify RED code.

## Lovable boundary

Lovable is a UI/product prototyping environment for this fork, not the architecture owner.

Lovable may propose or generate:

- screens
- visual components
- design tokens
- dashboard modules
- cards/charts
- navigation concepts
- interaction prototypes
- responsive/mobile layouts

Lovable output must not be allowed to independently replace or restructure:

- `frontend/src/store/`
- core `frontend/src/lib/` domain logic
- `api/`
- `mcp/`
- persistence/sync/auth
- migrations
- Capacitor/native configuration

Approved Lovable concepts should be integrated into the existing architecture rather than importing a parallel app architecture.

## Claude Code responsibility

Claude Code is the primary implementation agent. It should:

- understand existing behavior before editing
- integrate approved UI into existing state/domain contracts
- protect RED areas
- minimize upstream conflicts
- preserve dependency-light architecture
- add tests when behavior changes
- avoid broad cleanup/refactors unrelated to the requested feature

## Independent review responsibility

A second coding/review agent should review meaningful changes for:

- unnecessary divergence from upstream
- accidental persistence/schema changes
- duplicated domain logic in React components
- missing tests
- mobile regressions
- accessibility regressions
- dependency creep
- opportunities to reuse existing helpers/components

## Dependency policy

Do not introduce Tailwind, shadcn/ui, a new state manager, a charting framework, or another general UI framework merely to accelerate redesign work.

New dependencies require a concrete capability that is impractical to implement with the existing stack and should be reviewed before installation.

## Data policy

Do not migrate persistence to Supabase/Postgres during the initial customization phase.

One exception, approved by the fork's owner: the hosted web app ([CLOUD.md](CLOUD.md)) keeps the same per-profile document in a Postgres row instead of a file. The document, the sync protocol and the client store are unchanged, and the api container stays the reference.

New screens should first derive information from existing state. New persisted fields require a clear product need, compatibility analysis, default/migration behavior, import/export consideration, and tests.

## Food diary

What someone eats is stored beside the profile document, never in it: the profile is limited to
5 MB, a diary grows by about 1 MB a year, and an app from before food must neither see nor lose it.
Approved by the fork's owner as new storage. Food is a module (Settings → Modules) and never a
condition for anything else.

- **Documents.** One per month of entries (`2026-12`) and one, `main`, for the rest (saved meals).
  Each is `{ items: { [id]: item } }`; every item carries `t`, the time of its last edit, and a
  deletion stays as `{ t, gone: true }`. An item a newer version wrote is kept as it is.
  Types and rules: `frontend/src/lib/food/types.ts` and `doc.ts`.
- **Joining.** Copies are joined item by item: the later edit wins, and nothing only one side holds
  is lost. The server only checks revisions (`GET`/`PUT /api/food`); the app joins.
- **On the device.** IndexedDB, apart per profile (`idb.ts`, `store.ts`). Nothing is opened or asked
  for until a screen wants the diary. An older server answers 404 and the diary stays on the device.
- **With the profile.** Sign-in, sign-out, "Reset everything" (also one from an older app, through
  `resetAt`), account deletion, export and backups all take food along (`live.ts`). A backup
  without food keeps the diary and says so.
- **An entry keeps its own copy** of the food's name and values, so a food corrected later never
  changes a past day. A value nobody knows is `null`, shown as "at least" in a total, never as 0.
- **Foods.** The Canadian Nutrient File 2026, made by `frontend/scripts/build-cnf.mjs` into
  `frontend/src/lib/food/cnf.json`. Loaded when first needed and searched on the device.
- **Packaged products.** A scan reads EAN and UPC codes, the short UPC-E too (`barcode.js`,
  `scan-web.js`), and every way of writing one number is one product (`products.ts`). This person's
  own foods are asked first, then Open Food Facts through `GET /api/food/product`
  (`api/food-products.js`): signed in only, the barcode and nothing else is sent, answers are cached
  and shared by the server's users, at most 80 lookups a minute. A phone app without a server asks
  directly; the offline Android build cannot. Values there are typed in by people, so what cannot be
  is unknown.
- **Kept foods.** A product that was used and a food typed from its label live in `main` as `off:…`
  and `own:…` (`kept.ts`). The label stands for the looked-up product of the same barcode, and eating
  again uses today's values; past entries stay.
- **Targets.** `target:<day>` in `main` holds from that day until the next one, so past days keep
  theirs. The starting target and the weekly check-in are openNutrition's calculations
  (`targets.ts`, `expenditure.ts`), joined to the diary and the profile in `plan.ts`. Goal weight,
  weekly range, weigh-ins, sex and year of birth stay the profile's; only what it does not have is
  in `setup` (height, activity, "average of both", pregnant or breastfeeding, paused).
- **Limits on advice.** Nothing is suggested to anyone who could be under 18, pregnant or
  breastfeeding. A check-in never changes a target by itself and never proposes less than 1,500
  (male), 1,200 (female) or 1,350 kcal (average). A day counts for it only when every entry has
  calories and it comes to 800 kcal and 40 % of the target; today and unlogged days never count.
  Workout calories are not added: the measured burn already holds them.
- **Screens.** A card on Today and one Food screen opened from it (`frontend/src/views/Food.jsx`,
  `frontend/src/components/food/`). No tab of its own.

## Goals

Money and personal goals, shared by a household ("Ours") or private ("Just me"), with a review on
the last Sunday of each month. Approved by the fork's owner as new storage, in the hosted web app
only: there is somebody to share with, and a database that can keep the two apart. Everywhere else
the module does not exist and nothing is asked for. Goals are never part of the profile document, a
backup or "Reset everything".

- **Rules.** `frontend/src/lib/goals/` (`rules.js`, `commands.js`) runs in the app and in the
  function, which is why it is JavaScript with checked types (`types.ts`). A person sends a command
  ("this update, on this day"), never a document. The function reads what that person may see, runs
  the command and saves the rows it changes, all of them or none.
- **At the same time.** A row is saved over the revision that was read. An update, a step or a state
  is run again on the newest version. An edit of the plan is not: the form shows what the plan says
  now beside what was typed. A command carries its own id and is applied once, however often it is sent.
- **History.** Updates, plan changes and corrections are added, never overwritten.
- **Connection.** Saving needs one. The last answer is kept on the device (`gym_goals:`), for the
  account it was given to, shown with its time, and removed at sign-out.
- **Words.** Stored values are codes. `components/goals/words.ts` alone turns them into text.
- **Privacy on Today.** A private goal is on Today only where its owner switched that on. A private
  goal that is not shown there leaves no trace: the card looks as if there were none.
- **Screens.** A card on Today and one Goals screen opened from it (`frontend/src/views/Goals.jsx`,
  `frontend/src/components/goals/`). Everything else is in one sheet.

## Goal weight

`lib/weight-goal.ts` turns the goal weight (`targetW`) into steps of 5 lb or 2 kg. Which are reached
and when the rest are due is worked out from the weigh-ins each time, never stored, so a corrected
weigh-in or a second device cannot leave a wrong tick. A step counts by the average of the last seven
days (three weigh-ins at least), never by one weigh-in, and stays reached. Dates come from the
app's weekly trend and are left out when it is flat, points away or is over a year out.

Stored are `weightStart` (where the current goal started, or that it is being held) and
`weightGoals` (finished goals, merged per goal). Change the goal only through `setGoalWeight`: it
keeps or renews the start, files a reached goal, and turns a weekly range that says the opposite.
No steps under 18, pregnant or breastfeeding, as with food targets. Trainers see neither.

## Weekly coach

Fixed rules, no AI and no request: `frontend/src/lib/coach-week.ts`, shown by `frontend/src/views/CoachWeek.jsx`
on the Coach tab whenever the upstream AI Coach is not available. The AI Coach itself is untouched, and
the store build of the phone app still opens the AI Coach's own setup there.

- Reviews the last full week by the profile's week start, so the answer holds still all week. Weight trend,
  full food days and lifts come from the code that already computes them.
- One suggestion at most, first match wins: food when weight drops too fast and two lifts dropped, or gaining
  does not happen; protein under 85 % of the target; food for any other pace off plan; a planned lift with
  no new best in three sessions, following what progression has next for it.
- New calorie targets come only from the food check-in (`checkIn`), never from a second formula.
- At the goal weight or past it the pace is judged as holding, so nobody is told to keep losing.
- Nothing changes without a yes. Stored is only the decision, `review:<first day of the week>` in the food
  document `main`; a skipped suggestion rests for three weeks.
- Under 18, pregnant or breastfeeding: no food or weight suggestions. Modules that are off are left out.

## Mobile-first implementation rules

- Design for phone width first, then expand.
- Primary workout actions must be reachable one-handed.
- Workout entry should minimize taps and keyboard transitions.
- Respect iOS/Android safe areas and keyboard behavior.
- Preserve wake-lock, timer, notification, and active-workout behavior.
- Test important workout flows on a real device before considering them complete.
- Offline operation must remain a first-class behavior.

## Upstream strategy

`main` is the clean/stable fork line. `develop` is the integration branch for our product work.

Keep custom features modular and avoid gratuitous file moves so upstream changes remain reviewable. When syncing upstream, merge/rebase into a dedicated sync branch first, run the complete test suite, resolve conflicts deliberately, then integrate into `develop`.

## First implementation sequence

1. Establish this architecture contract and baseline.
2. Define the fork product/design system without changing core behavior.
3. Recompose Home into a mobile-first **Today** experience using existing data.
4. Refine top-level navigation while preserving Start/Resume semantics.
5. Improve workout execution ergonomics without changing workout calculations.
6. Recompose Stats/History/measurements into **Progress**.
7. Refine Coach presentation and context surfacing.
8. Use the fork for real workouts and collect friction before changing storage or core domain behavior.

## Non-goals for the first phase

- Supabase/Postgres migration
- authentication rewrite
- workout engine rewrite
- progression rewrite
- sync rewrite
- wholesale component-library replacement
- new backend framework
- broad TypeScript migration
- commercial re-licensing assumptions

## Definition of safe change

A change is safe when it improves the product experience while preserving existing workout records, calculations, sync/import/export behavior, native durability, offline operation, and the ability to understand upstream diffs.
