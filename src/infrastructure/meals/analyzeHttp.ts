/**
 * HTTP edges of POST /api/meals/analyze: reading and validating the multipart
 * form, and mapping outcomes to status codes. The route stays a thin wire-up.
 */

import { isFatAnswer, type AnalyzeMealInput } from "@/core/nutrition";

/** The client downscales to 1600 px JPEG q80 (a few hundred KB); this is a hard ceiling. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

export type InvalidField = "body" | "image" | "description" | "fat";

export type ParsedForm = { ok: true; input: AnalyzeMealInput } | { ok: false; field: InvalidField };

/** Error codes the API can answer with. Stable: the client maps them to UI copy. */
export type ApiErrorCode =
    | "invalid_input"
    | "unauthenticated"
    | "anonymous_not_allowed"
    | "daily_limit_reached"
    | "models_unavailable"
    | "analysis_failed"
    | "service_not_configured";

const STATUS: Readonly<Record<ApiErrorCode, number>> = {
    invalid_input: 400,
    unauthenticated: 401,
    anonymous_not_allowed: 403,
    daily_limit_reached: 429,
    models_unavailable: 503,
    analysis_failed: 502,
    service_not_configured: 500,
};

export function statusForError(code: ApiErrorCode): number {
    return STATUS[code];
}

export async function parseAnalyzeForm(form: FormData): Promise<ParsedForm> {
    const image = form.get("image");
    if (!(image instanceof File) || image.size === 0) return { ok: false, field: "image" };
    if (!ACCEPTED_IMAGE_TYPES.includes(image.type) || image.size > MAX_IMAGE_BYTES) {
        return { ok: false, field: "image" };
    }

    const fat = form.get("fat");
    if (!isFatAnswer(fat)) return { ok: false, field: "fat" };

    const rawDescription = form.get("description");
    if (rawDescription !== null && typeof rawDescription !== "string") return { ok: false, field: "description" };
    const description = (rawDescription ?? "").trim();

    const imageBase64 = Buffer.from(await image.arrayBuffer()).toString("base64");
    return {
        ok: true,
        input: {
            imageBase64,
            mimeType: image.type,
            fat,
            ...(description !== "" ? { description } : {}),
        },
    };
}
