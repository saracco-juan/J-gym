/**
 * Refresh from the server. The server is the source of truth: on every
 * refresh what it holds replaces the local copy (routines, custom exercises,
 * swapped days, workouts and the own profile), including deletions made on
 * another device. The only local data that survives is data with a write
 * still waiting in the outbox (a workout finished offline), until it is sent.
 *
 * Workouts are pulled incrementally: every id (to see deletions) but full
 * rows only for those changed since the last refresh (`logsCursor`). There is
 * no date window: a new device gets the whole history.
 *
 * Swapped days and the profile are best effort: a server without their
 * migration yields none instead of blocking the refresh.
 */

import {
    advanceCursor,
    classifySyncError,
    dayOverrideEntityId,
    planLogRefresh,
    planReplace,
    type OutboxEntity,
} from "@/core/sync";
import {
    customExerciseFromRow,
    dayOverrideFromRow,
    logFromRow,
    profileFromRow,
    routineFromRow,
    routineSettingsFromRow,
} from "@/core/mappers";
import type { IRoutineTemplate } from "@/core/domain";
import { slotOf } from "@/core/routine";
import type { LocalRepositories } from "@/infrastructure/local/localRepositories";
import { SyncTransportError, type SyncTransport } from "./transport";

export const lastRefreshKey = (userId: string) => `lastRefreshedAt:${userId}`;
export const logsCursorKey = (userId: string) => `logsCursor:${userId}`;

/** Connectivity and auth problems are worth a retry; anything else is not. */
function isRetryable(error: unknown): boolean {
    const kind = classifySyncError(
        error instanceof SyncTransportError
            ? { status: error.status, code: error.code, message: error.message }
            : { message: error instanceof Error ? error.message : String(error) }
    );
    return kind === "network" || kind === "auth";
}

/** Optional data: connectivity and auth problems rethrow, anything else yields `fallback`. */
async function bestEffort<T>(work: Promise<T>, fallback: T): Promise<T> {
    try {
        return await work;
    } catch (error) {
        if (isRetryable(error)) throw error;
        return fallback;
    }
}

function updatedAt(row: unknown): string | undefined {
    const value = (row as { updated_at?: unknown } | null)?.updated_at;
    return typeof value === "string" ? value : undefined;
}

/** Pulls the server state into the device. Returns whether local data changed. */
export async function runRefresh(
    repos: LocalRepositories,
    transport: SyncTransport,
    userId: string,
    nowMs: number
): Promise<boolean> {
    let cursor = (await repos.meta.get<string>(logsCursorKey(userId))) ?? null;
    const [routineRows, customRows, logIds, changedRows, overrideRows, profileRow, settingsRow] =
        await Promise.all([
            transport.fetchRoutines(userId),
            transport.fetchCustomExercises(userId),
            transport.fetchLogIds(userId),
            transport.fetchLogsUpdatedSince(userId, cursor),
            bestEffort(transport.fetchDayOverrides(userId), [] as unknown[]),
            bestEffort(transport.fetchProfile(userId), null as unknown | null),
            bestEffort(transport.fetchRoutineSettings(userId), null as unknown | null),
        ]);

    // A server workout the device lacks that the cursor would skip (local
    // data cleared, an older pull window): fetch every workout again.
    const localLogIds = new Set((await repos.workoutLogs.listByUser(userId)).map((l) => l.id));
    const changedIds = new Set(changedRows.map((row) => logFromRow(row).id));
    const missing = logIds.some((id) => !localLogIds.has(id) && !changedIds.has(id));
    let logRows = changedRows;
    if (missing && cursor !== null) {
        cursor = null;
        logRows = await transport.fetchLogsUpdatedSince(userId, null);
    }

    const pending = await repos.outbox.list();
    const pendingOf = (entity: OutboxEntity) =>
        new Set(pending.filter((e) => e.entity === entity).map((e) => e.entityId));

    // A routine waiting to be sent keeps its weekday in its saved routine: the
    // server row of that slot and day is not pulled next to it (the push
    // reconciles their ids).
    const pendingRoutines = pendingOf("routine");
    const localRoutines = await repos.routines.listByUser(userId);
    const slotDay = (r: IRoutineTemplate) => `${slotOf(r)}:${r.dayName}`;
    const pendingDays = new Set(localRoutines.filter((r) => pendingRoutines.has(r.id)).map(slotDay));
    const routines = planReplace(
        routineRows.map(routineFromRow).filter((r) => !pendingDays.has(slotDay(r))),
        localRoutines.map((r) => r.id),
        pendingRoutines,
        (r) => r.id
    );

    const customExercises = planReplace(
        customRows.map(customExerciseFromRow),
        (await repos.customExercises.listByUser(userId)).map((c) => c.id),
        pendingOf("customExercise"),
        (c) => c.id
    );

    const logs = planLogRefresh({
        serverIds: logIds,
        changed: logRows.map(logFromRow),
        localIds: [...localLogIds],
        pendingIds: pendingOf("workoutLog"),
    });

    const overrides = planReplace(
        overrideRows.map(dayOverrideFromRow).filter((o) => o.date !== "" && o.dayName !== ""),
        (await repos.dayOverrides.listByUser(userId)).map((o) => dayOverrideEntityId(o.userId, o.date)),
        pendingOf("dayOverride"),
        (o) => dayOverrideEntityId(o.userId, o.date)
    );
    const prefix = `${userId}:`;

    const profile = profileRow && !pendingOf("profile").has(userId) ? profileFromRow(profileRow) : null;
    const routineSettings =
        settingsRow && !pendingOf("routineSettings").has(userId)
            ? { ...routineSettingsFromRow(settingsRow), userId }
            : null;

    const changed = await repos.sync.applyRefresh({
        userId,
        routines,
        customExercises,
        logs,
        dayOverrides: {
            put: overrides.put,
            removeDates: overrides.remove.map((key) => key.slice(prefix.length)),
        },
        profile,
        routineSettings,
    });

    const nextCursor = advanceCursor(cursor, logRows.map(updatedAt));
    if (nextCursor !== null) await repos.meta.set(logsCursorKey(userId), nextCursor);
    await repos.meta.set(lastRefreshKey(userId), nowMs);
    return changed;
}

/**
 * Fetches the own profile and stores it when the device has none (and none is
 * waiting to be sent). Best effort, like in `runRefresh`.
 */
export async function pullOwnProfile(
    repos: LocalRepositories,
    transport: SyncTransport,
    userId: string
): Promise<void> {
    const row = await bestEffort(transport.fetchProfile(userId), null as unknown | null);
    if (row) await repos.sync.storeProfileIfAbsent(profileFromRow(row));
}
