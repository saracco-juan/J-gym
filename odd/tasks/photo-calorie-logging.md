# Photo calorie logging

Branches: stage 1 `feat/meal-logging-core` (from local main 4ba45a3), stages 2 and 3 on their own branches, one PR each. Strict TDD on pure core logic (runner `npm test`, Jest; source: global and project CLAUDE.md).

## Objective
A user photographs a meal, optionally describes it, answers one question about hidden fats, reviews and edits the estimated ingredients, and saves the meal. Up to 7 photo analyses per user per day. Saved meals can be reused with no AI call.

## Problem and why
Model testing (15 weighed Nutrition5k dishes, Gemini Flash Lite): asking for calories directly gave ~97 kcal mean error per dish. Asking for ingredients and grams, computing calories from a nutrition table and letting the user report oil gave ~72 kcal. Hidden fats cannot be inferred from a photo, so the model must not guess them.

## Scope
- Photo analysis through a server Route Handler that holds the Gemini key (never in the client).
- Daily limit of 7 analyses per user, enforced in Postgres, per calendar day in America/Argentina/Buenos_Aires. Failed AI calls do not consume a use.
- Reusing a saved meal makes no AI call and does not count.
- Nutrition table as versioned data (JSON), each row with its source (USDA FoodData Central or ARGENFOODS).
- Manual entry when both models are exhausted or failing.

## Constraints and decisions (approved 2026-12-11)
- Saving meals is online only (`saveOnline` pattern), like other non-workout edits.
- Only email users can analyze photos; anonymous accounts cannot.
- Calories are never published to the leaderboard.
- Prompt carries only the image, the description and the fat answer: no names, emails or user ids.
- Model ids live in env config; default `gemini-3.5-flash-lite`, fallback `gemini-3.1-flash-lite`, both unverified until `GET /v1beta/models` is run with the key.
- Writer subagents use the `sonnet` model; one writer at a time.
- Delivery strategy: one PR per stage (`ask-on-risk`); the nutrition JSON is data and inflates line counts.
- Project rules: pure logic in `src/core`, UI never touches Supabase, no `any`, components under ~200 lines, migrations idempotent and applied by hand by the owner.

## Tasks
### Stage 1: core, data, migration (branch `feat/meal-logging-core`)
- [x] T1 Core `src/core/nutrition/`: types, fat answer to ingredient line, defensive Gemini response parsing (skip `thought` parts, invalid JSON, positive grams, 0-3000 g total), kcal and macro calculation from the table, unmatched ingredients flagged with the model's own kcal estimate. Strict TDD. Route: delegated writer (multi-file).
- [x] T2 Core quota rules: Buenos Aires calendar day key, remaining uses, day rollover. Strict TDD. Route: same writer.
- [x] T3 Nutrition table JSON (~150-250 foods incl. Argentine foods) with per-100 g kcal/protein/carbs/fat and a source per row; rows that could not be checked against a source are marked. Schema validated by a test. Route: same writer.
- [x] T4 Migration `0009_meals.sql`: `meal_entries` table with RLS, analysis-use table, `reserve/consume/release_meal_analysis` SECURITY DEFINER functions (atomic, 7/day, Buenos Aires day, anonymous rejected, stale reservations expire), mapper in `src/core/mappers`, README migrations row. Route: same writer.
### Stage 2: API and quota (later branch)
- [x] T5 Route Handler `POST /api/meals/analyze`: auth, reserve use, Gemini call with 2/4/8 s retry and model fallback, release on failure, typed errors.
- [x] T6 Verify model ids with `GET /v1beta/models`; key absent from the client bundle.
### Stage 3: UI (later branch)
- [x] T7 `/meals` screen: capture and downscale, fat question, review and edit, save, daily total, remaining uses, reuse, first-use privacy notice, manual entry.

## Acceptance
- Photograph, answer the fat question, review/edit, save; the daily total updates.
- The 8th analysis of the day is rejected by the server with a clear message; reuse still works.
- API key not in the client bundle or the repository.
- Quota exhaustion and model failures fall back to manual entry, not a crash.
- Tests cover quota (day rollover, failed calls), parsing (thought parts, invalid JSON) and calorie calculation.

## Checks
`npm run lint`, `npm run typecheck`, `npm test`, `npm run build` at each task closure.

## Progress and evidence
- 2026-12-11: plan approved; branch `feat/meal-logging-core` created from local main 4ba45a3 (remote not fetched). Forecast: stage 1 ~700 lines (~300 of them nutrition JSON).
- 2026-12-11: T1-T4 by one sonnet writer. RED observed for all 9 new suites ("Cannot find module '../<name>'"); two real failures fixed during GREEN (stale reservation at exactly 5 minutes, 6 redundant aliases). GREEN: 85 new tests. Commits 171b28c `feat(nutrition): ...` and a99678d `feat(db): ...`. Actual size: ~1,480 authored lines (about half tests) plus 2,862 lines of nutrition JSON, well above the forecast; still one PR for stage 1 as agreed.
- Nutrition table: 233 rows, 79 verified against USDA FDC SR Legacy (id in `source`), 154 `verified: false` (all Argentine dishes among them). DEMO_KEY allows 10 requests/hour. Mate is per 100 ml, sweet assumes 5 g sugar per 200 ml. Beer and wine left out (alcohol energy fails the macro check).
- Decisions settled by the writer: Spanish food names and fat labels; reservation stale at exactly 5 minutes; consume/release idempotent and return boolean; `reserve` raises `anonymous_not_allowed` (42501) and `daily_limit_reached` (P0001); `remaining_meal_analyses()` returns 0 for anonymous users; `meal_analysis_uses` revokes default Supabase write grants.
- Checks (parent, after commit prep): `npm run typecheck` clean, `npm run lint` clean, `npm test` 80 suites / 959 tests passed, `npm run build` succeeded. `0009_meals.sql` not executed (no Postgres here): pending owner run in the Supabase SQL editor.
- 2026-12-11: owner connected the Supabase MCP (local stdio server, personal access token) and approved applying migrations. Production had 0001-0006 and 0008 but NOT 0007 (`day_overrides` missing, so swapped-day writes were waiting in device outboxes). Applied `0007_day_overrides` and then `0009_meals` with `apply_migration` (both success).
- Verification in production: all policies present on `day_overrides`, `meal_entries`, `meal_analysis_uses`; `meal_analysis_uses` grants only SELECT to authenticated; the four meal functions are SECURITY DEFINER, executable by authenticated and not by anon. Quota test in a transaction rolled back by a final RAISE, as a real non-anonymous user: remaining 7 -> 0 after 7 reserves, 8th `P0001 daily_limit_reached`, release true then false (idempotent), remaining 1 after release, reserve again ok, consume true, direct INSERT rejected `42501`, anonymous JWT rejected `42501 anonymous_not_allowed`. Row counts afterwards: 0 uses, 0 meals, 0 overrides.
- Security advisors after the change: the meal functions show the expected "signed-in users can execute SECURITY DEFINER" warning. Pre-existing findings, not from this feature: `get_shared_routine` and `keep_alive` executable by anon, `update_updated_at_column` with a mutable search_path, `heartbeat` with RLS and no policy, leaked password protection off.
- 2026-12-11: Stage 2 on branch `feat/meal-analysis-api`, stacked on `feat/meal-logging-core`. T5 by one sonnet writer. Core use case `src/core/nutrition/analyze-meal.ts` with `AnalysisQuota` and `VisionModel` ports: RED `Cannot find module '../analyze-meal'`, GREEN 23/23. Infrastructure `src/infrastructure/meals/` (Gemini adapter with injected fetch/sleep/clock, Supabase quota RPC adapter, config, form validation and status map): 38 tests across 4 suites, written after the code (strict TDD applies to `src/core`). Route `POST /api/meals/analyze` (`runtime = "nodejs"`, `maxDuration = 60`, adapter deadline 50 s). `/api/` already passes the proxy untouched (tests added); Serwist only caches GET on `/api/`.
- Writer decisions to confirm: an unexpected `reserve` failure (DB outage) answers `analysis_failed` without calling the model; Gemini 500/502 are `error` with no retry or fallback (only 429/503/529 retry); a 404 on the primary model id tries the fallback.
- Checks (parent): `npm run typecheck` clean, `npm run lint` clean, `npm test` 85 suites / 1042 tests passed, `npm run build` succeeded with `ƒ /api/meals/analyze`. `GEMINI_API_KEY` and `generativelanguage` found in neither `.next/static` nor `public/`. Commits a886bd8 `feat(nutrition): add analyze meal use case`, 5ef75ed `feat(api): add photo meal analysis endpoint`.
- Owner chose to keep the Supabase MCP: project-scoped `.mcp.json` that reads `SUPABASE_ACCESS_TOKEN` from a Windows user environment variable (no secret in the repo). Commit 76da7ec `chore(mcp): ...`.
- Open: `.env.example` is denied to agents by permission rules; owner adds `GEMINI_API_KEY=`, `GEMINI_MODEL_PRIMARY=gemini-3.5-flash-lite`, `GEMINI_MODEL_FALLBACK=gemini-3.1-flash-lite`. `maxDuration` unverified against current Vercel docs. RPC adapter only tested with a fake client; no real end-to-end request yet. T6 needs `.env.local` with the Gemini key.
- 2026-12-11: T6. The owner ran `list-gemini-models.mjs` (prints model names only, never the key): 51 generateContent models; `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite` both present, so the defaults stand (also listed: `gemini-flash-lite-latest`, `gemini-2.5-flash-lite`, `gemini-3.1-flash-lite-preview`). Comments in `geminiConfig.ts` and README updated. Key absence from the client bundle was verified in T5.
- 2026-12-11: Stage 3 (T7) on branch `feat/meal-ui`, stacked on `feat/meal-analysis-api`, by one sonnet writer that loaded the `landing-page-design` skill and kept the app's existing tokens. Core `src/core/meals/` (editing, reuse/history, daily totals, `fitWithin` image size): RED `Cannot find module` for the 3 suites, GREEN 39 tests (one wrong test input fixed). Infrastructure: `mealEntriesRepository`, `remainingAnalyses`, `analyzeMealPhoto` with 49 tests written after the code. Presentation `src/presentation/components/meals/` (20 files, largest 149 lines), page `/meals`, dashboard "Comidas" card, user menu item, `/meals` in the protected routes, the service worker app shell and `AppShellWarmup`.
- Writer decisions to confirm: no default fat answer ("Analizar" disabled until one is tapped); free-text foods saved as unmatched lines with typed kcal/100 g and 0 macros; AI kcal/100 g recovered from rounded line kcal (approximate); idempotent save (id generated when the review opens, duplicate key counts as saved); day key read when the screen loads.
- Open gaps: no cancel for an in-flight analysis (leaving the screen may still consume a use); no real end-to-end run (photo -> API -> save) and no phone check (camera, EXIF orientation, 390 px layout, offline page from a production build); two `eslint-disable` lines in `PhotoPicker.tsx` (object URL effect, blob `<img>`).
- Checks (parent): `npm run typecheck` clean, `npm run lint` clean, `npm test` 91 suites / 1113 tests passed, `npm run build` succeeded with `○ /meals` and `ƒ /api/meals/analyze`, 0 client bundle files mention `GEMINI_API_KEY` or `generativelanguage`. Writer's curl: signed-out `/meals` answers 307 to `/login`. Commits fc7008f `feat(meals): add meal editing, reuse and daily total rules`, 32ef687 `feat(meals): add meal entries repository and analysis client`, 433b807 `feat(ui): add meals screen with photo analysis, review and reuse`.
- 2026-12-15: first end-to-end run in `npm run dev` (owner signed in, 375 px viewport). `/meals` loaded with "Te quedan 7 análisis hoy" (RPC works); the privacy notice showed; a real photo returned Milanesa de carne vacuna al horno 180 g, Puré de papa con leche y manteca 250 g, Aceite de girasol 5 g and the answer's Aceite vegetal 5 g = 794 kcal. Bug: cooking oil counted twice (+44 kcal). Fix with strict TDD: 4 new tests in `analyze-meal.test.ts`, RED (4 failed: the model's oil line stayed and no `dropped_cooking_fat` log), then `cookingFat: true` on 5 table rows (oils, Manteca, Margarina), the use case drops matched cooking-fat lines from the model and fails (releasing the use) if nothing is left; GREEN 111/111 in `src/core/nutrition`, full suite 91 / 1117. Commit d5a14ad `fix(nutrition): drop cooking fats reported by the model`. The Supabase MCP was disconnected (project `.mcp.json` not loaded yet), so the consumed use is checked from the UI counter.
- 2026-12-15: end-to-end after the fix, same photo with "Un chorrito": server log `dropped_cooking_fat { count: 1 }`, review showed Milanesa de pollo al horno 220 g, Puré 200 g, a single Aceite vegetal 5 g = 754 kcal (the first run had called it beef, 180 g: the model varies between runs, so the review step matters). Both meals saved by the owner; `/meals` showed 2 meals, 1548 kcal (794 + 754, the first one still with the doubled oil), P 96.4 / C 131.6 / G 69.6 g, and "Te quedan 5 análisis hoy". The dev server log has exactly 2 `POST /api/meals/analyze` 200 since login (14.1 s and 2.7 s), both answered by `gemini-3.5-flash-lite`, so 7 - 2 = 5 matches. Not exercised yet: reuse, delete, manual entry, offline page from a production build, a real phone camera.
- 2026-12-15: pushed the three branches and opened stacked PRs (owner approved): saracco-juan/J-gym#30 `feat/meal-logging-core` -> main (4,544 additions, 2,862 of them nutrition JSON), saracco-juan/J-gym#31 `feat/meal-analysis-api` -> `feat/meal-logging-core` (1,184), saracco-juan/J-gym#32 `feat/meal-ui` -> `feat/meal-analysis-api` (2,721). Each is over the 400-line budget even after one slicing pass (the stages are cohesive deliverables; about half of each diff is tests), so each PR asks for size:exception. Merge order: #30, then #31, then #32, retargeting each to main after its parent merges.
- 2026-12-15: #30 merged into main, but #31 and #32 were merged into their stacked base branches (not retargeted to main first), so production only got stage 1. Opened saracco-juan/J-gym#33 `feat/meal-ui` -> main with the same 12 reviewed commits (+3,905 / -8). Lesson: in a stacked chain, retarget the next PR to main right after its parent merges, before merging it.

## Token usage
Summed from the session transcript and its subagent transcripts (`~/.claude/projects/<project>/<session>.jsonl` and `<session>/subagents/*.jsonl`), one count per API response. Input is split as the API reports it: uncached input, cache writes and cache reads; their sum is the full input.

| Phase | Window (UTC) | Input uncached | Cache write | Cache read | Output | Subagent share |
|---|---|---|---|---|---|---|
| Exploration and planning | until 2026-12-11T18:25:02Z | 36 | 86,490 | 1,927,709 | 14,654 | none |
| Stage 1 (T1-T4) | 18:25:02Z to 18:43:17Z | 72 | 202,675 | 4,695,378 | 79,151 | sonnet writer: 56 / 185,267 / 3,607,098 / 71,127 |
| Supabase MCP setup and migrations 0007/0009 | 18:43:17Z to 19:23:32Z | 72 | 63,053 | 6,273,701 | 24,069 | none |
| Stage 2 (T5) | 19:23:32Z to 19:31:25Z | 68 | 149,268 | 4,783,847 | 45,017 | sonnet writer: 46 / 133,892 / 2,335,817 / 34,016 |
| T6 and Stage 3 (T7) | 19:31:25Z to 19:47:11Z | 120 | 254,526 | 11,729,403 | 84,452 | sonnet writer: 70 / 223,009 / 5,594,419 / 67,560 |
| E2E run, cooking-fat fix, PRs | 2026-12-11T19:47:11Z to 2026-12-15T14:14:52Z | 116 | 350,132 | 16,947,266 | 31,752 | none |
| **Total** | until 2026-12-15T14:14:52Z | 484 | 1,106,144 | 46,357,304 | 279,095 | sonnet writers: 172 / 542,168 / 11,537,334 / 172,703 |

## Next step
Owner: set `GEMINI_API_KEY` in Vercel, then merge saracco-juan/J-gym#33 and check `/meals` in production; add the three `GEMINI_*` lines to `.env.example`; check reuse, delete and manual entry, and a real phone; decide how to verify the 154 unchecked nutrition rows. Remove the stray `C:\Users\Juan\package-lock.json` that makes Next infer the wrong workspace root.
