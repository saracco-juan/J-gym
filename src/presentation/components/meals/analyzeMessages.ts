/** Spanish copy for the analysis outcomes. Codes come from the API (see `analyzeHttp`). */

import type { AnalyzeFailureCode } from "@/infrastructure/meals/analyzeMealPhoto";

export interface AnalyzeFailureView {
    message: string;
    /** The analysis cannot work right now: offer to load the meal by hand. */
    offerManual: boolean;
    /** Offer to reuse a saved meal (no AI call). */
    offerReuse: boolean;
    /** Offer to link an email. */
    offerLinkEmail: boolean;
}

const VIEW = (message: string, extra: Partial<Omit<AnalyzeFailureView, "message">> = {}): AnalyzeFailureView => ({
    message,
    offerManual: false,
    offerReuse: false,
    offerLinkEmail: false,
    ...extra,
});

export const DAILY_LIMIT_MESSAGE =
    "Ya usaste los 7 análisis de hoy. Mañana se renuevan; mientras tanto podés repetir una comida o cargarla a mano.";

export function describeAnalyzeFailure(code: AnalyzeFailureCode): AnalyzeFailureView {
    switch (code) {
        case "daily_limit_reached":
            return VIEW(DAILY_LIMIT_MESSAGE, { offerManual: true, offerReuse: true });
        case "models_unavailable":
            return VIEW("El análisis no está disponible en este momento. Podés cargar la comida a mano.", { offerManual: true });
        case "analysis_failed":
            return VIEW("No pudimos analizar la foto. No se descontó ningún análisis. Probá de nuevo o cargá la comida a mano.", {
                offerManual: true,
            });
        case "service_not_configured":
            return VIEW("El análisis de fotos no está disponible todavía. Podés cargar la comida a mano.", { offerManual: true });
        case "anonymous_not_allowed":
            return VIEW("Para analizar fotos necesitás una cuenta con email.", { offerLinkEmail: true });
        case "unauthenticated":
            return VIEW("Tu sesión venció. Volvé a iniciar sesión.");
        case "invalid_input":
            return VIEW("No pudimos usar esa foto. Probá con otra.");
        case "network":
            return VIEW("Necesitás conexión.");
    }
}
