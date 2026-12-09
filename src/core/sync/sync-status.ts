/**
 * What the sync indicator says. Pure: Spanish copy for the UI from the
 * engine state, so the user always knows why something is not uploaded.
 */

export type SyncIndicatorStatus = "idle" | "syncing" | "offline" | "error" | "paused";

export interface SyncIndicator {
    tone: "info" | "muted" | "warning" | "danger";
    label: string;
    detail?: string;
    /** A "Reintentar" action makes sense (a server error, not a missing connection). */
    canRetry: boolean;
}

function changes(count: number): string {
    return count === 1 ? "1 cambio" : `${count} cambios`;
}

/** Null when there is nothing to tell (everything is uploaded). */
export function describeSync(input: {
    status: SyncIndicatorStatus;
    pendingCount: number;
    lastError: string | null;
}): SyncIndicator | null {
    const { status, pendingCount, lastError } = input;
    switch (status) {
        case "syncing":
            // A background refresh with nothing to upload is not worth a badge.
            if (pendingCount === 0) return null;
            return { tone: "info", label: "Sincronizando…", canRetry: false };
        case "offline":
            return {
                tone: "muted",
                label: pendingCount > 0 ? `Sin conexión · ${changes(pendingCount)} por subir` : "Sin conexión",
                canRetry: false,
            };
        case "paused":
            if (pendingCount === 0) return null;
            return {
                tone: "warning",
                label: `Sesión vencida · ${changes(pendingCount)} por subir`,
                detail: "Volvé a iniciar sesión para subirlos.",
                canRetry: false,
            };
        case "error":
            return {
                tone: "danger",
                label:
                    pendingCount > 0
                        ? `No se pudieron subir ${changes(pendingCount)}`
                        : "No se pudieron actualizar los datos",
                detail: `Error del servidor: ${lastError ?? "desconocido"}`,
                canRetry: true,
            };
        case "idle":
            if (pendingCount === 0) return null;
            return { tone: "info", label: `${changes(pendingCount)} por subir`, canRetry: false };
    }
}
