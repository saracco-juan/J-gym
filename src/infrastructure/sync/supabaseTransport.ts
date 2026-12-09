/**
 * Supabase implementation of the sync transport. Works with the browser
 * client: the session lives in local storage and is attached automatically.
 */

import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { SyncCommand } from "@/core/sync";
import { SyncTransportError, type SyncTransport } from "./transport";

function toError(error: PostgrestError | { message: string }, status?: number): SyncTransportError {
    const code = "code" in error ? error.code : undefined;
    return new SyncTransportError(error.message, status, code || undefined);
}

const PAGE_SIZE = 1000;

export function createSupabaseTransport(client: SupabaseClient): SyncTransport {
    async function run(
        request: PromiseLike<{ error: PostgrestError | null; status: number }>
    ): Promise<void> {
        let result: { error: PostgrestError | null; status: number };
        try {
            result = await request;
        } catch (e) {
            // fetch rejected: the device cannot reach the server.
            throw new SyncTransportError(e instanceof Error ? e.message : "Network error", 0);
        }
        if (result.error) throw toError(result.error, result.status);
    }

    async function select(
        request: PromiseLike<{ data: unknown[] | null; error: PostgrestError | null; status: number }>
    ): Promise<unknown[]> {
        let result: { data: unknown[] | null; error: PostgrestError | null; status: number };
        try {
            result = await request;
        } catch (e) {
            throw new SyncTransportError(e instanceof Error ? e.message : "Network error", 0);
        }
        if (result.error) throw toError(result.error, result.status);
        return result.data ?? [];
    }

    /** Pages through a query: PostgREST caps each response (1000 rows by default). */
    async function selectAll(
        page: (
            from: number,
            to: number
        ) => PromiseLike<{ data: unknown[] | null; error: PostgrestError | null; status: number }>
    ): Promise<unknown[]> {
        const rows: unknown[] = [];
        for (let from = 0; ; from += PAGE_SIZE) {
            const chunk = await select(page(from, from + PAGE_SIZE - 1));
            rows.push(...chunk);
            if (chunk.length < PAGE_SIZE) return rows;
        }
    }

    return {
        async execute(command: SyncCommand): Promise<void> {
            switch (command.kind) {
                case "upsert":
                    return run(
                        client
                            .from(command.table)
                            .upsert(command.row, { onConflict: command.onConflict ?? "id" })
                    );
                case "delete":
                    return run(client.from(command.table).delete().eq("id", command.id));
                case "delete-by-date":
                    return run(
                        client
                            .from(command.table)
                            .delete()
                            .eq("user_id", command.userId)
                            .eq("date", command.date)
                    );
                case "soft-delete":
                    return run(
                        client
                            .from(command.table)
                            .update({ deleted_at: command.deletedAt })
                            .eq("id", command.id)
                    );
            }
        },
        fetchRoutines: (userId) =>
            select(client.from("routine_templates").select("*").eq("user_id", userId)),
        fetchCustomExercises: (userId) =>
            select(
                client.from("custom_exercises").select("*").eq("user_id", userId).is("deleted_at", null)
            ),
        async fetchProfile(userId) {
            const rows = await select(
                client.from("profiles").select("*").eq("user_id", userId).limit(1)
            );
            return rows[0] ?? null;
        },
        async fetchLogIds(userId) {
            const rows = await selectAll((from, to) =>
                client.from("workout_logs").select("id").eq("user_id", userId).order("id").range(from, to)
            );
            return rows.map((r) => String((r as { id: unknown }).id));
        },
        fetchLogsUpdatedSince: (userId, since) =>
            selectAll((from, to) => {
                const query = client.from("workout_logs").select("*").eq("user_id", userId);
                return (since ? query.gte("updated_at", since) : query).order("id").range(from, to);
            }),
        fetchDayOverrides: (userId) =>
            select(client.from("day_overrides").select("*").eq("user_id", userId)),
        async fetchRoutineSettings(userId) {
            const rows = await select(
                client.from("routine_settings").select("*").eq("user_id", userId).limit(1)
            );
            return rows[0] ?? null;
        },
    };
}
