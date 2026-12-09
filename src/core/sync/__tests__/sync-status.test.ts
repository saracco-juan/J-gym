import { describeSync } from "../sync-status";

describe("describeSync", () => {
    it("is hidden when everything is sent", () => {
        expect(describeSync({ status: "idle", pendingCount: 0, lastError: null })).toBeNull();
        expect(describeSync({ status: "paused", pendingCount: 0, lastError: null })).toBeNull();
    });

    it("stays quiet while only fetching from the server", () => {
        expect(describeSync({ status: "syncing", pendingCount: 0, lastError: null })).toBeNull();
    });

    it("says it is syncing", () => {
        expect(describeSync({ status: "syncing", pendingCount: 2, lastError: null })).toMatchObject({
            tone: "info",
            label: "Sincronizando…",
            canRetry: false,
        });
    });

    it("explains offline with pending workouts", () => {
        expect(describeSync({ status: "offline", pendingCount: 1, lastError: null })).toMatchObject({
            tone: "muted",
            label: "Sin conexión · 1 cambio por subir",
            canRetry: false,
        });
        expect(describeSync({ status: "offline", pendingCount: 0, lastError: null })?.label).toBe(
            "Sin conexión"
        );
    });

    it("asks to sign in again when the session expired", () => {
        expect(describeSync({ status: "paused", pendingCount: 3, lastError: null })).toMatchObject({
            tone: "warning",
            label: "Sesión vencida · 3 cambios por subir",
            detail: "Volvé a iniciar sesión para subirlos.",
            canRetry: false,
        });
    });

    it("shows the server error and offers a retry", () => {
        expect(
            describeSync({ status: "error", pendingCount: 2, lastError: "relation does not exist" })
        ).toEqual({
            tone: "danger",
            label: "No se pudieron subir 2 cambios",
            detail: "Error del servidor: relation does not exist",
            canRetry: true,
        });
    });

    it("explains a failed download even with nothing to send", () => {
        expect(describeSync({ status: "error", pendingCount: 0, lastError: "boom" })).toEqual({
            tone: "danger",
            label: "No se pudieron actualizar los datos",
            detail: "Error del servidor: boom",
            canRetry: true,
        });
    });
});
