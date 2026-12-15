/**
 * Typed failures of the meal screens' network calls. `message` is Spanish and
 * ready to show. Meals are online only, so nothing here is queued or retried.
 */

export type MealErrorReason = "offline" | "auth" | "server";

export class MealRequestError extends Error {
    constructor(
        public readonly reason: MealErrorReason,
        message?: string
    ) {
        super(message ?? MESSAGES[reason]);
        this.name = "MealRequestError";
    }
}

const MESSAGES: Readonly<Record<MealErrorReason, string>> = {
    offline: "Necesitás conexión.",
    auth: "Tu sesión venció. Volvé a iniciar sesión.",
    server: "No se pudo completar la acción. Probá de nuevo.",
};

export interface PostgrestLikeError {
    message?: string;
    code?: string;
}

/** Classifies a failed Supabase call. `status` 0 or a rejected request mean the network failed. */
export function classifyFailure(error: PostgrestLikeError | null, status?: number): MealRequestError {
    if (status === 0) return new MealRequestError("offline");
    const message = error?.message ?? "";
    if (status === 401 || error?.code === "PGRST301" || /jwt/i.test(message)) {
        return new MealRequestError("auth");
    }
    return new MealRequestError("server");
}

/** A request that rejected (fetch failed): the device could not reach the server. */
export function networkFailure(): MealRequestError {
    return new MealRequestError("offline");
}
