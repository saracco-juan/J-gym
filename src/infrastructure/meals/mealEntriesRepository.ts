/**
 * Saved meals over the Supabase browser client. Meals live only on the server
 * (online only, no local copy), so every call can fail with a `MealRequestError`.
 * Row Level Security scopes every query to the signed-in user.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { mealEntryFromRow, mealEntryToRow, type MealEntry } from "@/core/mappers";
import { classifyFailure, networkFailure } from "./mealErrors";

export interface MealEntriesRepository {
    /** Meals of one Buenos Aires day (YYYY-MM-DD), oldest first. */
    listDay(day: string): Promise<MealEntry[]>;
    /** Meals from `sinceDay` on, most recent first, up to `limit`. */
    listRecent(sinceDay: string, limit: number): Promise<MealEntry[]>;
    insert(entry: MealEntry): Promise<void>;
    remove(id: string): Promise<void>;
}

const TABLE = "meal_entries";
const UNIQUE_VIOLATION = "23505";

type Reply = {
    data?: unknown[] | null;
    error: { message?: string; code?: string } | null;
    status: number;
};

async function settle(request: PromiseLike<Reply>): Promise<Reply> {
    let reply: Reply;
    try {
        reply = await request;
    } catch {
        throw networkFailure();
    }
    return reply;
}

function toEntries(reply: Reply): MealEntry[] {
    if (reply.error) throw classifyFailure(reply.error, reply.status);
    // The user id stays in the row; the screen does not need it.
    return (reply.data ?? []).map((row) => {
        const meal = mealEntryFromRow(row);
        return {
            id: meal.id,
            eatenOn: meal.eatenOn,
            name: meal.name,
            ingredients: meal.ingredients,
            kcal: meal.kcal,
            protein: meal.protein,
            carbs: meal.carbs,
            fat: meal.fat,
            source: meal.source,
        };
    });
}

export function createMealEntriesRepository(client: SupabaseClient, userId: string): MealEntriesRepository {
    return {
        async listDay(day) {
            const reply = await settle(
                client.from(TABLE).select("*").eq("eaten_on", day).order("created_at", { ascending: true })
            );
            return toEntries(reply);
        },

        async listRecent(sinceDay, limit) {
            const reply = await settle(
                client
                    .from(TABLE)
                    .select("*")
                    .gte("eaten_on", sinceDay)
                    .order("eaten_on", { ascending: false })
                    .order("created_at", { ascending: false })
                    .limit(limit)
            );
            return toEntries(reply);
        },

        async insert(entry) {
            const reply = await settle(client.from(TABLE).insert(mealEntryToRow({ ...entry, userId })));
            // The id is generated on the device, so a retry of a save that did reach the server is not an error.
            if (reply.error && reply.error.code === UNIQUE_VIOLATION) return;
            if (reply.error) throw classifyFailure(reply.error, reply.status);
        },

        async remove(id) {
            const reply = await settle(client.from(TABLE).delete().eq("id", id));
            if (reply.error) throw classifyFailure(reply.error, reply.status);
        },
    };
}
