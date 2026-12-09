# Online-first sync

Branch `claude/online-first-sync`. Strict TDD on pure core logic (runner `npm test`).

## Objective
Replace the offline-first sync, which "worked weird" for the owner, with an online-first design that keeps offline only for training.

## Why
Reported symptoms: the badge stayed on "N sin sincronizar" and screens showed old data.
- A 403 / `42501` (RLS refusal) was classified as an auth error, so the engine paused forever without saying why. Entries in backoff showed "idle" plus a count, with no reason and no retry.
- The server was pulled once per device (`lastPulledAt`), with a 120-day window. Changes made on another device never arrived, and screens loaded their data once on mount.

## Decisions (owner)
- Online first, offline only for training: Supabase is the source of truth.

## Design
- **Refresh** (`src/infrastructure/sync/refresh.ts`, rules in `src/core/sync/refresh.ts`): after every successful push (start, `online`, `visibilitychange`, retry; otherwise at most every 15 s), the server state replaces the local copy: routines, custom exercises, swapped days, workouts and the own profile, deletions included.
  - Items with a pending outbox entry are kept. A pending routine also keeps its weekday.
  - Workouts: every id, plus full rows changed since the `logsCursor` (`updated_at`). If the server has a workout the device lacks behind the cursor, every workout is fetched again. There is no date window.
  - Swapped days and the profile are best effort.
- **Engine state:** `lastError` and `dataVersion` (bumps when a refresh changed data; screens reload on it; the routine editor only when it has no unsaved edits). A refresh failure is reported by kind: network → offline, auth → paused, other → error. `retryNow()` makes every entry due and forces a refresh.
- **Errors:** 401 / JWT → `auth` (pause until signed in again). 403 / `42501` → `forbidden`: backoff with the reason shown, no silent pause.
- **Online-only writes** (`saveOnline` in `syncRuntime.ts`): routine editor, week swap, onboarding, profile, reset data.
  - Offline, the button is disabled with "Necesitás conexión".
  - Online, the change is written and flushed at once. If the server does not take it, `OnlineSaveError.written` says it is stored and queued: the screen continues and the badge offers "Reintentar". Otherwise the screen shows the message.
- **Offline:** starting and finishing a workout and creating a custom exercise from the picker stay local plus outbox.
- **Badge** (`describeSync`, core): hidden when nothing is pending (a background refresh shows nothing); otherwise "Sin conexión · N cambios por subir", "Sesión vencida", "No se pudieron subir N cambios" plus "Error del servidor: …" and "Reintentar".
- No migration: every table already has `updated_at`.

## Tasks
- [x] T1 Core: `forbidden` error kind; `planReplace`, `planLogRefresh`, `advanceCursor`; `describeSync`. Removed `decideInitialPull` and the pull window. RED then GREEN.
- [x] T2 Infra: paged transport (`fetchLogIds`, `fetchLogsUpdatedSince`, `fetchDayOverrides`), `runRefresh`, `applyRefresh`, `outbox.retryAll`, engine refresh / `lastError` / `dataVersion` / `retryNow`, `saveOnline`, `waitForFirstRefresh`. Tests: engine, refresh, applyRefresh.
- [x] T3 UI: store mirrors `lastError` and `dataVersion`; badge with details and "Reintentar"; reloads on `dataVersion`; online-only saves with `OfflineNotice`. Onboarding summary split out of the wizard.
- [x] T4 Docs: README, CLAUDE.md, NEXT.md, this log.

## Notes
- A change refused by the server for a reason that never goes away (for example code deployed before its migration) stays in backoff with its reason on the badge; it is no longer hidden.
- Not tested against a real Supabase project from this session.
