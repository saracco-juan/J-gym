# Saved routines and copying a routine

Branch `claude/routine-decks`. Strict TDD on pure core logic (runner `npm test`).

## Objective
The owner asked for several routines (three for now), like the decks of Clash Royale: three saved, one active. They also want to copy someone's routine from the gym table.

## Decisions (owner)
- Copy from the player card on the leaderboard.
- Every registered user can see the active routine of anyone on the leaderboard.
- Copies carry no weights: exercises, sets and reps only.
- Progress is shared between routines: the same exercise in the other routines takes the new scheme.

## Design
- **Data:**
  - `routine_templates.slot`, 1 to 3. The unique key changes from (user, day) to (user, slot, day).
  - `routine_settings`: one row per user with `active_slot` and `deck_names`.
  - `get_shared_routine(target)`: security definer; the caller must be registered and the target must have a profile.
  - All in migration `0008`, which must run before the deploy.
- **Core:**
  - `src/core/routine/decks.ts`: `slotOf`, `templatesOfSlot`, `summarizeDecks`, `deckName`, `normalizeDeckName`, `copyRoutine` (no weights; custom refs dropped) and `shareProgress`.
  - `planRoutineSave` keeps the slot of the routine being edited.
  - Rekeys and refresh match on slot plus day.
  - Mappers: the routine `slot`, `routine-settings-mapper` and `shared-routine-mapper`.
  - New outbox entity `routineSettings`.
- **Infra:**
  - Dexie v4 table `routineSettings`.
  - `routines.listActive`, `listSlot`; `getByDay` reads the active routine.
  - `routineDecks.ts`: load, activate (never an empty routine), rename, clear (never the active one), and `copyIntoDeck`, which reuses the ids of the slot's existing weekdays.
  - `finishWorkoutLocally` shares progress.
  - `resetUserData` resets the settings.
  - `leaderboard/sharedRoutine.ts` calls the RPC.
- **UI:**
  - `/routine` is "Mis rutinas": the `DeckBar` (three tabs; "Usar esta rutina", "Renombrar", "Vaciar") above the editor of the selected routine. Switching away from unsaved edits asks first.
  - The active routine shows on the dashboard (`ActiveDeckLink`).
  - The player card links to `SharedRoutineSheet`, where you pick a slot and copy.
  - Every change is online only (`saveOnline`). Activating, or copying into the active slot, is blocked while a workout is in progress.

## Tasks
- [x] T1 Core rules and mappers. RED then GREEN, apart from the shared-routine parser (tests written with it).
- [x] T2 Migration 0008, local schema, repos, refresh, transport, deck operations, shared progress on finish. Tests: `routineDecks.test.ts`, refresh, `sharedRoutine.test.ts`.
- [x] T3 UI: deck bar, the editor split (`RoutineEditorSheets`), dashboard chip, copy sheet. Checked in the browser at phone width with seeded data and a mocked RPC.
- [x] T4 Docs: README, the data-model spec, this log.

## Notes
- Old app versions keep writing slot 1 (the column default), and they read every slot's days as one routine until they update.
- Not tested against a real Supabase project from this session. The RPC's SQL has not been run.
