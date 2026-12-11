/** Photo analyses the user has left today, from the `remaining_meal_analyses` RPC. */

import { classifyFailure, MealRequestError, networkFailure } from "./mealErrors";
import type { RpcClient } from "./supabaseAnalysisQuota";

export async function readRemainingAnalyses(client: RpcClient): Promise<number> {
    let reply: Awaited<ReturnType<RpcClient["rpc"]>>;
    try {
        reply = await client.rpc("remaining_meal_analyses");
    } catch {
        throw networkFailure();
    }
    if (reply.error) throw classifyFailure(reply.error);
    if (typeof reply.data !== "number" || !Number.isFinite(reply.data)) throw new MealRequestError("server");
    return reply.data;
}
