/**
 * Another player's active routine, read through the `get_shared_routine` RPC
 * (migration 0008: registered users can read the active routine of anyone
 * with a profile). Online only. Client-only wiring at the bottom.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { sharedRoutineFromJson, type SharedRoutine } from "@/core/mappers";
import { createSupabaseBrowserClient } from "@/infrastructure/auth/browserClient";

export type SharedRoutineResult =
    | { kind: "ok"; routine: SharedRoutine }
    | { kind: "empty" }
    | { kind: "offline" }
    | { kind: "error"; message: string };

export async function loadSharedRoutine(
    client: Pick<SupabaseClient, "rpc">,
    targetUserId: string,
    isOnline: () => boolean
): Promise<SharedRoutineResult> {
    if (!isOnline()) return { kind: "offline" };
    try {
        const { data, error } = await client.rpc("get_shared_routine", { target: targetUserId });
        if (error) return { kind: "error", message: error.message };
        const routine = sharedRoutineFromJson(data, targetUserId);
        return routine ? { kind: "ok", routine } : { kind: "empty" };
    } catch {
        return { kind: "offline" };
    }
}

export function fetchSharedRoutine(targetUserId: string): Promise<SharedRoutineResult> {
    return loadSharedRoutine(createSupabaseBrowserClient(), targetUserId, () =>
        typeof navigator === "undefined" ? true : navigator.onLine
    );
}
