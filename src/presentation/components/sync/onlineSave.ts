/**
 * How a screen reacts to a failed online-only save (`saveOnline`): when the
 * change was already stored on the device and queued, the screen carries on
 * as if saved (the sync indicator says what is pending and offers
 * "Reintentar"); otherwise it shows the returned message and stays.
 */

import { OnlineSaveError } from "@/infrastructure/sync/syncRuntime";

/** Null when the change was stored and queued; else the message to show. */
export function onlineSaveFailure(error: unknown, fallback: string): string | null {
    if (error instanceof OnlineSaveError) return error.written ? null : error.message;
    return fallback;
}

export const NEEDS_CONNECTION = "Necesitás conexión para guardar cambios.";
