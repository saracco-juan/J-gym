/**
 * Server transport used by the sync engine. Kept as a small interface so the
 * engine logic can be tested with a fake. Implementations throw
 * `SyncTransportError` for any failed call.
 */

import type { SyncCommand } from "@/core/sync";

export class SyncTransportError extends Error {
    constructor(
        message: string,
        public readonly status?: number,
        public readonly code?: string
    ) {
        super(message);
        this.name = "SyncTransportError";
    }
}

export interface SyncTransport {
    execute(command: SyncCommand): Promise<void>;
    /** Raw `routine_templates` rows of the user. */
    fetchRoutines(userId: string): Promise<unknown[]>;
    /** Raw live (`deleted_at is null`) `custom_exercises` rows of the user. */
    fetchCustomExercises(userId: string): Promise<unknown[]>;
    /** Ids of every `workout_logs` row of the user (to detect server deletes). */
    fetchLogIds(userId: string): Promise<string[]>;
    /**
     * Raw `workout_logs` rows with `updated_at >= since` (ISO timestamp), or
     * every row when `since` is null.
     */
    fetchLogsUpdatedSince(userId: string, since: string | null): Promise<unknown[]>;
    /** Raw `day_overrides` rows of the user. */
    fetchDayOverrides(userId: string): Promise<unknown[]>;
    /** Raw `profiles` row of the user, or null when there is none. */
    fetchProfile(userId: string): Promise<unknown | null>;
    /** Raw `routine_settings` row of the user (saved routines), or null. */
    fetchRoutineSettings(userId: string): Promise<unknown | null>;
}
