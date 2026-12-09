/**
 * Local repositories over Dexie. Every write to a synced table runs in one
 * transaction together with its outbox entry (coalesced by the pure
 * `coalesceEntry`), so data and queue commit atomically or not at all.
 *
 * Outbox payloads are domain objects (not DB rows); the sync engine maps
 * them with the core mappers before sending.
 *
 * Every synced write calls `deps.onWrite` once committed, so the sync engine
 * can schedule a flush without the call sites knowing about it.
 */

import type { CustomExercise } from "@/core/catalog";
import type { IProfile, IRoutineTemplate, IWorkoutLog } from "@/core/domain";
import type { SessionState } from "@/core/session";
import type { RoutineSettingsWithUser, StatsPayload } from "@/core/mappers";
import {
    DEFAULT_ROUTINE_SETTINGS,
    slotOf,
    templatesOfSlot,
    type RoutineSlot,
} from "@/core/routine";
import type { UserStats } from "@/core/stats";
import {
    coalesceEntry,
    dayOverrideEntityId,
    markFailed,
    nextBatch,
    type OutboxEntity,
    type OutboxEntry,
    type OutboxOp,
} from "@/core/sync";
import {
    getDb,
    type ActiveSessionMeta,
    type ActiveSessionRecord,
    type DayOverrideRecord,
    type JgymDatabase,
    type ProfileRejection,
    type StoredCustomExercise,
} from "./db";

export interface LocalDeps {
    now: () => number;
    newId: () => string;
    /** Called after a synced write committed (data + outbox entry). */
    onWrite?: () => void;
}

/** `meta` key of the notice about a profile write the server refused. */
export const profileRejectionKey = (userId: string) => `profileRejected:${userId}`;

/** `meta` key of the last stats snapshot this device published. */
export const statsSnapshotKey = (userId: string) => `statsSnapshot:${userId}`;

/** The last published snapshot and the local day it was computed for (YYYY-MM-DD). */
export interface StoredStatsSnapshot {
    date: string;
    stats: UserStats;
}

/** A planned server refresh: items to store and local keys to delete. */
export interface RefreshChanges {
    userId: string;
    routines: { put: IRoutineTemplate[]; remove: string[] };
    customExercises: { put: StoredCustomExercise[]; remove: string[] };
    logs: { put: IWorkoutLog[]; remove: string[] };
    dayOverrides: { put: DayOverrideRecord[]; removeDates: string[] };
    /** The server profile, or null to leave the local one. */
    profile: IProfile | null;
    /** Saved routines settings from the server, or null to leave them. */
    routineSettings?: RoutineSettingsWithUser | null;
}

function sameJson(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
}

const writeListeners = new Set<() => void>();

/** Subscribes to committed local writes of the shared repositories. */
export function subscribeLocalWrites(listener: () => void): () => void {
    writeListeners.add(listener);
    return () => {
        writeListeners.delete(listener);
    };
}

const defaultDeps: LocalDeps = {
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
    onWrite: () => writeListeners.forEach((fn) => fn()),
};

export function createLocalRepositories(
    db: JgymDatabase = getDb(),
    deps: LocalDeps = defaultDeps
) {
    /** Must run inside a transaction that includes `db.outbox`. */
    async function enqueueWrite(
        entity: OutboxEntity,
        entityId: string,
        op: OutboxOp,
        payload: unknown
    ): Promise<void> {
        const existing = await db.outbox
            .where("[entity+entityId]")
            .equals([entity, entityId])
            .first();
        const entry = coalesceEntry(existing, {
            id: deps.newId(),
            entity,
            entityId,
            op,
            payload,
            now: deps.now(),
        });
        if (existing) await db.outbox.delete(existing.id);
        await db.outbox.add(entry);
    }

    const notify = () => deps.onWrite?.();

    /** Saved routines of a user: active slot and names. Defaults when never set. */
    async function readRoutineSettings(userId: string): Promise<RoutineSettingsWithUser> {
        return (await db.routineSettings.get(userId)) ?? { userId, ...DEFAULT_ROUTINE_SETTINGS };
    }

    const routines = {
        get: (id: string) => db.routines.get(id),
        /** The day of the active routine. */
        async getByDay(userId: string, dayName: string): Promise<IRoutineTemplate | undefined> {
            const { activeSlot } = await readRoutineSettings(userId);
            return (await db.routines.where({ userId, dayName }).toArray()).find(
                (t) => slotOf(t) === activeSlot
            );
        },
        /** Every day of every saved routine. */
        listByUser: (userId: string) => db.routines.where("userId").equals(userId).toArray(),
        /** The days of the active routine: what the dashboard, workouts and stats use. */
        async listActive(userId: string): Promise<IRoutineTemplate[]> {
            const { activeSlot } = await readRoutineSettings(userId);
            return templatesOfSlot(await db.routines.where("userId").equals(userId).toArray(), activeSlot);
        },
        async listSlot(userId: string, slot: RoutineSlot): Promise<IRoutineTemplate[]> {
            return templatesOfSlot(await db.routines.where("userId").equals(userId).toArray(), slot);
        },
        async save(routine: IRoutineTemplate): Promise<void> {
            await db.transaction("rw", [db.routines, db.outbox], async () => {
                await db.routines.put(routine);
                await enqueueWrite("routine", routine.id, "upsert", routine);
            });
            notify();
        },
        async remove(id: string): Promise<void> {
            await db.transaction("rw", [db.routines, db.outbox], async () => {
                await db.routines.delete(id);
                await enqueueWrite("routine", id, "delete", null);
            });
            notify();
        },
    };

    const customExercises = {
        get: (id: string) => db.customExercises.get(id),
        listByUser: (userId: string) =>
            db.customExercises.where("userId").equals(userId).toArray(),
        /** Creates a custom exercise with a fresh client-side UUID. */
        async create(userId: string, data: Omit<CustomExercise, "id">): Promise<StoredCustomExercise> {
            const record: StoredCustomExercise = { ...data, id: deps.newId(), userId };
            await this.save(record);
            return record;
        },
        async save(record: StoredCustomExercise): Promise<void> {
            await db.transaction("rw", [db.customExercises, db.outbox], async () => {
                await db.customExercises.put(record);
                await enqueueWrite("customExercise", record.id, "upsert", record);
            });
            notify();
        },
        async remove(id: string): Promise<void> {
            await db.transaction("rw", [db.customExercises, db.outbox], async () => {
                await db.customExercises.delete(id);
                await enqueueWrite("customExercise", id, "delete", null);
            });
            notify();
        },
    };

    const workoutLogs = {
        get: (id: string) => db.workoutLogs.get(id),
        getByDate: (userId: string, date: string) =>
            db.workoutLogs.where("userId").equals(userId).and((l) => l.date === date).first(),
        listByUser: (userId: string) => db.workoutLogs.where("userId").equals(userId).toArray(),
        async save(log: IWorkoutLog): Promise<void> {
            await db.transaction("rw", [db.workoutLogs, db.outbox], async () => {
                await db.workoutLogs.put(log);
                await enqueueWrite("workoutLog", log.id, "upsert", log);
            });
            notify();
        },
        /**
         * Finishing a workout in ONE transaction: the log, the updated routine
         * (when the overload changed it), their outbox entries and the removal
         * of the active session. A crash leaves either the unfinished session
         * or the finished workout, never a half state.
         */
        async commitWorkout(
            userId: string,
            log: IWorkoutLog,
            routine: IRoutineTemplate | null
        ): Promise<void> {
            await db.transaction(
                "rw",
                [db.workoutLogs, db.routines, db.activeSession, db.outbox],
                async () => {
                    await db.workoutLogs.put(log);
                    await enqueueWrite("workoutLog", log.id, "upsert", log);
                    if (routine) {
                        await db.routines.put(routine);
                        await enqueueWrite("routine", routine.id, "upsert", routine);
                    }
                    await db.activeSession.delete(userId);
                }
            );
            notify();
        },
        async remove(id: string): Promise<void> {
            await db.transaction("rw", [db.workoutLogs, db.outbox], async () => {
                await db.workoutLogs.delete(id);
                await enqueueWrite("workoutLog", id, "delete", null);
            });
            notify();
        },
    };

    /** Saved routines settings. One row per user: `userId` is the key and the outbox entity id. */
    const routineSettings = {
        get: readRoutineSettings,
        async save(settings: RoutineSettingsWithUser): Promise<void> {
            await db.transaction("rw", [db.routineSettings, db.outbox], async () => {
                await db.routineSettings.put(settings);
                await enqueueWrite("routineSettings", settings.userId, "upsert", settings);
            });
            notify();
        },
    };

    /** The own profile. One row per user: `userId` is the key and the outbox entity id. */
    const profiles = {
        get: (userId: string): Promise<IProfile | undefined> => db.profiles.get(userId),
        async save(profile: IProfile): Promise<void> {
            await db.transaction("rw", [db.profiles, db.outbox, db.meta], async () => {
                await db.profiles.put(profile);
                await enqueueWrite("profile", profile.userId, "upsert", profile);
                // A new attempt supersedes the previous refusal.
                await db.meta.delete(profileRejectionKey(profile.userId));
            });
            notify();
        },
        /** Why the server refused the last profile write, if it did. */
        async getRejection(userId: string): Promise<ProfileRejection | undefined> {
            return (await db.meta.get(profileRejectionKey(userId)))?.value as
                | ProfileRejection
                | undefined;
        },
    };

    /**
     * The own public stats snapshot. Derived data, so it lives in `meta` and
     * only the latest one is queued: the outbox entry is keyed by the user id
     * and each publish coalesces into it.
     */
    const stats = {
        async get(userId: string): Promise<StoredStatsSnapshot | undefined> {
            return (await db.meta.get(statsSnapshotKey(userId)))?.value as
                | StoredStatsSnapshot
                | undefined;
        },
        async publish(userId: string, date: string, snapshot: UserStats): Promise<void> {
            const payload: StatsPayload = { userId, stats: snapshot };
            await db.transaction("rw", [db.meta, db.outbox], async () => {
                await db.meta.put({
                    key: statsSnapshotKey(userId),
                    value: { date, stats: snapshot } satisfies StoredStatsSnapshot,
                });
                await enqueueWrite("stats", userId, "upsert", payload);
            });
            notify();
        },
    };

    /** In-progress session: local only, never synced (no outbox entry). */
    const activeSession = {
        get: (userId: string): Promise<ActiveSessionRecord | undefined> =>
            db.activeSession.get(userId),
        async put(userId: string, state: SessionState, meta?: ActiveSessionMeta): Promise<void> {
            await db.activeSession.put({
                key: userId,
                state,
                ...(meta ? { meta } : {}),
                updatedAt: deps.now(),
            });
        },
        async clear(userId: string): Promise<void> {
            await db.activeSession.delete(userId);
        },
    };

    /** Must run inside a transaction with `db.dayOverrides` and `db.outbox`. */
    async function putOverride(row: DayOverrideRecord): Promise<void> {
        await db.dayOverrides.put(row);
        await enqueueWrite("dayOverride", dayOverrideEntityId(row.userId, row.date), "upsert", row);
    }

    /** Must run inside a transaction with `db.dayOverrides` and `db.outbox`. */
    async function removeOverride(userId: string, date: string): Promise<void> {
        await db.dayOverrides.delete([userId, date]);
        await enqueueWrite("dayOverride", dayOverrideEntityId(userId, date), "delete", {
            userId,
            date,
        });
    }

    /**
     * Swapped days. Every change enqueues an upsert (new or changed day) or a
     * delete (removed day) keyed by user and date, in the same transaction.
     */
    const dayOverrides = {
        listByUser: (userId: string): Promise<DayOverrideRecord[]> =>
            db.dayOverrides.where("userId").equals(userId).toArray(),
        /** Overrides of the user between `from` and `to` (YYYY-MM-DD, inclusive). */
        listForRange: (userId: string, from: string, to: string): Promise<DayOverrideRecord[]> =>
            db.dayOverrides
                .where("[userId+date]")
                .between([userId, from], [userId, to], true, true)
                .toArray(),
        /**
         * Replaces the overrides of the week (`weekDates`, Monday first) with
         * `overrides` (date -> weekday name, dates outside the week ignored).
         * Rows of other weeks are kept. Unchanged days enqueue nothing.
         */
        async replaceWeek(
            userId: string,
            weekDates: readonly string[],
            overrides: Readonly<Record<string, string>>
        ): Promise<void> {
            const first = weekDates[0];
            const last = weekDates[weekDates.length - 1];
            const changed = await db.transaction("rw", [db.dayOverrides, db.outbox], async () => {
                const current = await db.dayOverrides
                    .where("[userId+date]")
                    .between([userId, first], [userId, last], true, true)
                    .toArray();
                let writes = 0;
                for (const row of current) {
                    if (overrides[row.date] !== undefined) continue;
                    await removeOverride(userId, row.date);
                    writes++;
                }
                for (const date of weekDates) {
                    const dayName = overrides[date];
                    if (dayName === undefined) continue;
                    if (current.some((r) => r.date === date && r.dayName === dayName)) continue;
                    await putOverride({ userId, date, dayName });
                    writes++;
                }
                return writes > 0;
            });
            if (changed) notify();
        },
        /** Removes every override of the user, queuing the deletes for the server. */
        async clearUser(userId: string): Promise<void> {
            const removed = await db.transaction("rw", [db.dayOverrides, db.outbox], async () => {
                const rows = await db.dayOverrides.where("userId").equals(userId).toArray();
                for (const row of rows) {
                    await removeOverride(userId, row.date);
                }
                return rows.length > 0;
            });
            if (removed) notify();
        },
    };

    const meta = {
        async get<T = unknown>(key: string): Promise<T | undefined> {
            return (await db.meta.get(key))?.value as T | undefined;
        },
        async set(key: string, value: unknown): Promise<void> {
            await db.meta.put({ key, value });
        },
    };

    /** Queue access for the sync engine. */
    const outbox = {
        list: () => db.outbox.toArray(),
        count: () => db.outbox.count(),
        async dueBatch(now: number): Promise<OutboxEntry[]> {
            return nextBatch(await db.outbox.toArray(), now);
        },
        /** Removes the entry only if it is still the one that was sent (same id). */
        async complete(id: string): Promise<void> {
            await db.outbox.delete(id);
        },
        /** Backs the entry off; a no-op when it was coalesced or completed meanwhile. */
        async fail(id: string, error: string, now: number, jitter: number): Promise<void> {
            await db.transaction("rw", db.outbox, async () => {
                const current = await db.outbox.get(id);
                if (current) await db.outbox.put(markFailed(current, error, now, jitter));
            });
        },
        /** Makes every entry due now (user asked to retry). Attempts are kept. */
        async retryAll(now: number): Promise<void> {
            await db.transaction("rw", db.outbox, async () => {
                await db.outbox.toCollection().modify((e) => {
                    e.nextAttemptAt = now;
                });
            });
        },
    };

    /** Support for the sync engine: server-originated writes and maintenance. */
    const sync = {
        /**
         * Re-keys a local routine to the id the server already uses for that
         * day, keeps logs that point at it consistent, and re-enqueues the
         * upsert under the new id. Returns false when there is no such routine.
         */
        async rekeyRoutine(from: string, to: string): Promise<boolean> {
            const tables = [db.routines, db.workoutLogs, db.activeSession, db.outbox];
            const done = await db.transaction("rw", tables, async () => {
                const current = await db.routines.get(from);
                if (!current || from === to) return false;
                const moved: IRoutineTemplate = { ...current, id: to };
                await db.routines.delete(from);
                await db.routines.put(moved);
                const stale = await db.outbox
                    .where("[entity+entityId]")
                    .equals(["routine", from])
                    .first();
                if (stale) await db.outbox.delete(stale.id);
                await enqueueWrite("routine", to, "upsert", moved);

                const logs = await db.workoutLogs.filter((l) => l.templateId === from).toArray();
                for (const l of logs) {
                    await db.workoutLogs.put({ ...l, templateId: to });
                    const pending = await db.outbox
                        .where("[entity+entityId]")
                        .equals(["workoutLog", l.id])
                        .first();
                    if (pending && pending.op === "upsert") {
                        await db.outbox.put({
                            ...pending,
                            payload: { ...(pending.payload as IWorkoutLog), templateId: to },
                        });
                    }
                }
                const sessions = await db.activeSession
                    .filter((r) => r.meta?.templateId === from)
                    .toArray();
                for (const r of sessions) {
                    await db.activeSession.put({
                        ...r,
                        meta: { ...(r.meta as ActiveSessionMeta), templateId: to },
                    });
                }
                return true;
            });
            if (done) notify();
            return done;
        },
        /**
         * The server refused the profile write because the name is taken. Retrying
         * cannot succeed, so the entry leaves the queue and the reason is kept for
         * the UI. The local profile stays: it is still what the user typed.
         */
        async rejectProfileWrite(entry: OutboxEntry): Promise<void> {
            const payload = entry.payload as IProfile;
            const rejection: ProfileRejection = {
                displayName: payload.displayName,
                reason: "name-taken",
            };
            await db.transaction("rw", [db.outbox, db.meta], async () => {
                await db.meta.put({ key: profileRejectionKey(payload.userId), value: rejection });
                await db.outbox.delete(entry.id);
            });
        },
        /**
         * Stores a server profile unless the device already has one or has a
         * profile write waiting. No outbox entry, no write notification.
         */
        async storeProfileIfAbsent(profile: IProfile): Promise<boolean> {
            return db.transaction("rw", [db.profiles, db.outbox], async () => {
                if (await db.profiles.get(profile.userId)) return false;
                const pending = await db.outbox
                    .where("[entity+entityId]")
                    .equals(["profile", profile.userId])
                    .first();
                if (pending) return false;
                await db.profiles.put(profile);
                return true;
            });
        },
        /**
         * Applies a server refresh (already planned: pending items excluded) in
         * one transaction. No outbox entries, no write notification. Returns
         * whether anything local actually changed.
         */
        /**
         * Stores a planned refresh. Pending outbox entries are read again
         * inside the transaction: an item written while the refresh was in
         * flight (a workout finished meanwhile) keeps its local version, and
         * a pending routine keeps its weekday.
         */
        async applyRefresh(data: RefreshChanges): Promise<boolean> {
            const tables = [
                db.routines,
                db.customExercises,
                db.workoutLogs,
                db.dayOverrides,
                db.profiles,
                db.routineSettings,
                db.outbox,
            ];
            return db.transaction("rw", tables, async () => {
                const entries = await db.outbox.toArray();
                const pending = (entity: OutboxEntity) =>
                    new Set(entries.filter((e) => e.entity === entity).map((e) => e.entityId));
                const pendingRoutines = pending("routine");
                const pendingDays = new Set(
                    (await db.routines.bulkGet([...pendingRoutines]))
                        .filter((r): r is IRoutineTemplate => r !== undefined)
                        .map((r) => `${slotOf(r)}:${r.dayName}`)
                );
                const pendingCustom = pending("customExercise");
                const pendingLogs = pending("workoutLog");
                const pendingOverrides = pending("dayOverride");

                let changed = false;
                const putChanged = async <T>(
                    items: readonly T[],
                    read: (item: T) => Promise<T | undefined>,
                    write: (item: T) => Promise<unknown>
                ) => {
                    for (const item of items) {
                        const current = await read(item);
                        if (current !== undefined && sameJson(current, item)) continue;
                        await write(item);
                        changed = true;
                    }
                };
                const removeIds = async (ids: readonly string[], skip: ReadonlySet<string>, del: (ids: string[]) => Promise<void>) => {
                    const gone = ids.filter((id) => !skip.has(id));
                    if (gone.length === 0) return;
                    await del(gone);
                    changed = true;
                };

                await putChanged(
                    data.routines.put.filter(
                        (r) => !pendingRoutines.has(r.id) && !pendingDays.has(`${slotOf(r)}:${r.dayName}`)
                    ),
                    (r) => db.routines.get(r.id),
                    (r) => db.routines.put(r)
                );
                await putChanged(
                    data.customExercises.put.filter((c) => !pendingCustom.has(c.id)),
                    (c) => db.customExercises.get(c.id),
                    (c) => db.customExercises.put(c)
                );
                await putChanged(
                    data.logs.put.filter((l) => !pendingLogs.has(l.id)),
                    (l) => db.workoutLogs.get(l.id),
                    (l) => db.workoutLogs.put(l)
                );
                await putChanged(
                    data.dayOverrides.put.filter((o) => !pendingOverrides.has(dayOverrideEntityId(o.userId, o.date))),
                    (o) => db.dayOverrides.get([o.userId, o.date]),
                    (o) => db.dayOverrides.put(o)
                );
                const settings = data.routineSettings;
                if (settings && !pending("routineSettings").has(settings.userId)) {
                    await putChanged(
                        [settings],
                        (x) => db.routineSettings.get(x.userId),
                        (x) => db.routineSettings.put(x)
                    );
                }
                if (data.profile && !pending("profile").has(data.profile.userId)) {
                    await putChanged(
                        [data.profile],
                        (p) => db.profiles.get(p.userId),
                        (p) => db.profiles.put(p)
                    );
                }

                await removeIds(data.routines.remove, pendingRoutines, (ids) => db.routines.bulkDelete(ids));
                await removeIds(data.customExercises.remove, pendingCustom, (ids) =>
                    db.customExercises.bulkDelete(ids)
                );
                await removeIds(data.logs.remove, pendingLogs, (ids) => db.workoutLogs.bulkDelete(ids));
                for (const date of data.dayOverrides.removeDates) {
                    if (pendingOverrides.has(dayOverrideEntityId(data.userId, date))) continue;
                    await db.dayOverrides.delete([data.userId, date]);
                    changed = true;
                }
                return changed;
            });
        },
        async hasUserData(userId: string): Promise<boolean> {
            const counts = await Promise.all([
                db.routines.where("userId").equals(userId).count(),
                db.customExercises.where("userId").equals(userId).count(),
                db.workoutLogs.where("userId").equals(userId).count(),
            ]);
            return counts.some((n) => n > 0);
        },
        /** Wipes every table. Callers check `canClearLocalData` first. */
        async clearAll(): Promise<void> {
            const all = [
                db.routines,
                db.customExercises,
                db.workoutLogs,
                db.activeSession,
                db.meta,
                db.outbox,
                db.profiles,
                db.dayOverrides,
                db.routineSettings,
            ];
            await db.transaction("rw", all, async () => {
                await Promise.all(all.map((t) => t.clear()));
            });
        },
    };

    return {
        routines,
        routineSettings,
        customExercises,
        workoutLogs,
        profiles,
        stats,
        activeSession,
        dayOverrides,
        meta,
        outbox,
        sync,
    };
}

export type LocalRepositories = ReturnType<typeof createLocalRepositories>;

/** Lazy singleton for app code. Client-only. */
let shared: LocalRepositories | null = null;
export function getLocalRepositories(): LocalRepositories {
    if (!shared) shared = createLocalRepositories();
    return shared;
}
