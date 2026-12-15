/**
 * `AnalysisQuota` over the Postgres functions of migration 0009. The client
 * must carry the user's JWT so `auth.uid()` resolves inside the functions.
 */

import type { AnalysisQuota, QuotaReservation } from "@/core/nutrition";

interface RpcError {
    code?: string;
    message?: string;
}

/** The slice of the Supabase client this adapter needs, so tests can fake it. */
export interface RpcClient {
    rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: RpcError | null }>;
}

function mapReserveError(error: RpcError): Extract<QuotaReservation, { ok: false }> {
    const message = error.message ?? "";
    if (error.code === "P0001" && message.includes("daily_limit_reached")) {
        return { ok: false, reason: "daily_limit_reached" };
    }
    if (error.code === "42501" && message.includes("anonymous_not_allowed")) {
        return { ok: false, reason: "anonymous_not_allowed" };
    }
    if (error.code === "28000") return { ok: false, reason: "unauthenticated" };
    return { ok: false, reason: "error" };
}

export function createSupabaseAnalysisQuota(client: RpcClient): AnalysisQuota {
    return {
        async reserve() {
            const { data, error } = await client.rpc("reserve_meal_analysis");
            if (error) return mapReserveError(error);
            // A missing session makes `auth.uid()` null and Postgres raises 28000;
            // an empty answer without an error is not a usable reservation.
            if (typeof data !== "string" || data === "") return { ok: false, reason: "error" };
            return { ok: true, id: data };
        },

        async consume(id) {
            const { error } = await client.rpc("consume_meal_analysis", { p_id: id });
            if (error) throw new Error(`consume_meal_analysis failed (${error.code ?? "unknown"})`);
        },

        async release(id) {
            const { error } = await client.rpc("release_meal_analysis", { p_id: id });
            if (error) throw new Error(`release_meal_analysis failed (${error.code ?? "unknown"})`);
        },

        async remaining() {
            const { data, error } = await client.rpc("remaining_meal_analyses");
            if (error) throw new Error(`remaining_meal_analyses failed (${error.code ?? "unknown"})`);
            if (typeof data !== "number") throw new Error("remaining_meal_analyses returned a non-number");
            return data;
        },
    };
}
