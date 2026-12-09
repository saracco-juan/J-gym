/**
 * Refresh from the server: pure rules. The server is the source of truth, so
 * what it holds replaces the local copy, with one exception: an item with a
 * write still waiting in the outbox (a workout finished offline) keeps its
 * local version until it is sent. No I/O.
 */

export interface ReplacePlan<T> {
    /** Server items to store locally. */
    put: T[];
    /** Local ids to delete (gone from the server). */
    remove: string[];
}

/**
 * For collections pulled whole (routines, custom exercises, day overrides,
 * profile): store every server item and drop local items the server no
 * longer has. Items with a pending local write are left untouched.
 */
export function planReplace<T>(
    server: readonly T[],
    localIds: readonly string[],
    pendingIds: ReadonlySet<string>,
    idOf: (item: T) => string
): ReplacePlan<T> {
    const serverIds = new Set(server.map(idOf));
    return {
        put: server.filter((item) => !pendingIds.has(idOf(item))),
        remove: localIds.filter((id) => !serverIds.has(id) && !pendingIds.has(id)),
    };
}

/**
 * Logs are pulled incrementally: every server id, but full rows only for the
 * logs changed since the last refresh. Changed logs are stored, local logs
 * whose id the server no longer has are removed. Pending logs are untouched.
 */
export function planLogRefresh<T extends { id: string }>(input: {
    serverIds: readonly string[];
    changed: readonly T[];
    localIds: readonly string[];
    pendingIds: ReadonlySet<string>;
}): ReplacePlan<T> {
    const serverIds = new Set(input.serverIds);
    return {
        put: input.changed.filter((log) => !input.pendingIds.has(log.id)),
        remove: input.localIds.filter((id) => !serverIds.has(id) && !input.pendingIds.has(id)),
    };
}

/**
 * Next incremental cursor: the latest `updated_at` seen (compared as instants),
 * never earlier than the previous cursor. Null until a row was seen.
 */
export function advanceCursor(
    previous: string | null,
    stamps: readonly (string | null | undefined)[]
): string | null {
    let best = previous;
    let bestMs = previous ? Date.parse(previous) : -Infinity;
    for (const stamp of stamps) {
        if (!stamp) continue;
        const ms = Date.parse(stamp);
        if (Number.isFinite(ms) && ms > bestMs) {
            best = stamp;
            bestMs = ms;
        }
    }
    return best;
}
