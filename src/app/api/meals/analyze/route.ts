/**
 * POST /api/meals/analyze: photo meal analysis.
 *
 * multipart/form-data: `image` (file), `description` (optional), `fat` (a fat answer).
 * Always answers JSON: `{ ok: true, ... }` or `{ ok: false, error: <code>, remaining? }`.
 * Never logs or echoes the image, the description or the API key.
 */

import { NextResponse } from "next/server";
import { analyzeMeal, NUTRITION_TABLE, type AnalysisLogger } from "@/core/nutrition";
import { createSupabaseServerClient } from "@/infrastructure/auth/serverClient";
import { parseAnalyzeForm, statusForError, type ApiErrorCode, type InvalidField } from "@/infrastructure/meals/analyzeHttp";
import { readGeminiSettings } from "@/infrastructure/meals/geminiConfig";
import { createGeminiVisionModel } from "@/infrastructure/meals/geminiVisionModel";
import { createSupabaseAnalysisQuota } from "@/infrastructure/meals/supabaseAnalysisQuota";

export const runtime = "nodejs";
// Longer than the adapter's 50 s deadline, so it answers before the platform cuts it off.
export const maxDuration = 60;

const logger: AnalysisLogger = {
    warn: (event, detail) => console.warn("[meals.analyze]", event, detail ?? {}),
};

function failure(error: ApiErrorCode, extra: { field?: InvalidField; remaining?: number } = {}) {
    return NextResponse.json({ ok: false, error, ...extra }, { status: statusForError(error), headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
    const settings = readGeminiSettings();
    if (!settings) return failure("service_not_configured");

    // `getUser()` asks Supabase to validate the token; the cookie alone is not trusted.
    const supabase = await createSupabaseServerClient();
    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) return failure("unauthenticated");
    if (user.is_anonymous) return failure("anonymous_not_allowed");

    let form: FormData;
    try {
        form = await request.formData();
    } catch {
        return failure("invalid_input", { field: "body" });
    }
    const parsed = await parseAnalyzeForm(form);
    if (!parsed.ok) return failure("invalid_input", { field: parsed.field });

    const result = await analyzeMeal(parsed.input, {
        // The user's JWT travels with this client, so `auth.uid()` resolves inside the RPCs.
        quota: createSupabaseAnalysisQuota(supabase),
        model: createGeminiVisionModel(settings, {
            fetch,
            sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
            now: () => Date.now(),
        }),
        table: NUTRITION_TABLE,
        logger,
    });

    if (!result.ok) {
        logger.warn("failed", { error: result.error });
        return failure(result.error, result.remaining === undefined ? {} : { remaining: result.remaining });
    }
    console.info("[meals.analyze]", "analyzed", { model: result.model });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
