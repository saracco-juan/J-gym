# Per-set targets and failure tracking

Branch `claude/blissful-wozniak-y9e1pv`. Strict TDD on pure core logic (runner `npm test`).

## Objective
Act on user feedback (2026-12-06, a new user whose trainer programs pyramids):
1. Her trainer raises the weight every set; the routine only allowed one weight for all sets.
2. She often does more or fewer reps in some sets, on purpose or because she could not.
3. She wants to record failure, to see whether today she did something she could not do last week.

## Decisions (owner, 2026-12-09)
- Per-set targets live in the routine: the editor offers "Igual en todas" or "Por serie" (reps and weight per set).
- Progression keeps the same rule, per set: each set is compared with its own target reps; on `progress` each set keeps its weight and the added set copies the last set's weight (a value the user typed, never computed); on `increase_weight` the modal asks one new weight per set when the plan varied, a single one otherwise. Inputs start empty.
- Failure: a "Llegué al fallo" mark per logged set, stored in the log and shown in history and the day view.
- The workout shows the same set of the last session ("Anterior: 9 × 25kg · fallo") and a "Superaste la anterior" mark when a set has more reps at the same or higher weight, or more weight with at least the same reps.

- Follow-up (owner, 2026-12-09): a set logged heavier than its target makes that weight the set's next target; lighter or unlogged sets keep theirs. The history lists every real set of each session.

## Data
No migration. `ISetPlan` was already per set. Log sets are JSONB: `to_failure: true` is written only on sets taken to failure and read only when it is the boolean `true`. Older app versions ignore it.

## Tasks
- [x] T1 Core `domain/set-plan.ts`: `isUniformPlan`, `describePlanScheme`, `describePlanLoad`.
- [x] T2 Strategy compares per set and keeps per-set weights; messages show "3x(12/10/8)" and "20→30kg".
- [x] T3 `finalizeSession` takes `WeightOverrides` (`Record<key, number[]>`: one weight or one per set); `weightPrompt` tells the modal what to ask.
- [x] T4 `toFailure` on `ISetResult` / `LoggedSet`, reducer `logSet`, evaluation and log mapper; `failureSets` in exercise history.
- [x] T5 `findPreviousSets`, `beatsPreviousSet` (core) and `loadPreviousSets` (local queries).
- [x] T6 Routine editor core: `perSet` + `rows` draft, `setPerSet`, `addSetRow`, `removeSetRow`, `updateSetRow`, per-row validation (`setIndex`), save plan per set.
- [x] T7 UI: `SetEditor` failure checkbox, `SetRow` previous/failure/improved, `ExerciseCardHeader` and `setEditorDefaults` split out of `ExerciseCard`, `useExerciseInsights` hook, `WeightPromptField`, `SetTargetsEditor` + toggle in `ExerciseEditorCard`, plan scheme in `RoutineSummary`, failure count in history.

- [x] T8 `evaluateSession` feeds the strategy targets raised to heavier logged weights (tests: progress, maintain, never lower, fills a routine without weight).
- [x] T9 `ExerciseSession.sets`; history sessions open (`SessionListItem`) to show each set with its failure mark.

## Checks
- `npm run lint` clean, `npm run typecheck` clean, `npm test` 65 suites / 821 tests passed, `npm run build` OK.
- Browser check at 400px with a temporary preview page (removed): pyramid card, previous line per set, failure checkbox, "Fallo" and "Superaste la anterior" after saving S3 at 7 reps (previous 6), per-set routine editor, per-set weight prompt.
- Not checked end to end against Supabase (needs a signed-in session): finishing a pyramid workout and the routine update.

## Follow-ups
- The "Mejor peso por sesión" chart stays flat when progress is in reps or in lighter sets; a volume chart was offered and not chosen.
- `ActiveWorkoutView.tsx` is still about 275 lines (was 291).
- Onboarding still creates uniform plans; per-set is edited later in `/routine`.
