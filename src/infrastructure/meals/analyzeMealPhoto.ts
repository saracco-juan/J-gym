/**
 * Client of POST /api/meals/analyze. Sends the (already downscaled) photo, the
 * optional description and the fat answer, and returns either the typed
 * success or one of the API's stable error codes. `network` means the request
 * never got an answer.
 */

import type { AnalyzeMealResult, FatAnswer, IngredientNutrition, MealTotals } from "@/core/nutrition";
import type { ApiErrorCode } from "./analyzeHttp";

export type AnalyzeFailureCode = ApiErrorCode | "network";

export type AnalyzePhotoResult =
    | Extract<AnalyzeMealResult, { ok: true }>
    | { ok: false; error: AnalyzeFailureCode; remaining?: number };

export const ANALYZE_ENDPOINT = "/api/meals/analyze";

const ERROR_CODES: readonly ApiErrorCode[] = [
    "invalid_input",
    "unauthenticated",
    "anonymous_not_allowed",
    "daily_limit_reached",
    "models_unavailable",
    "analysis_failed",
    "service_not_configured",
];

export interface AnalyzePhotoInput {
    image: Blob;
    description: string;
    fat: FatAnswer;
}

type FetchLike = (input: string, init: { method: string; body: FormData }) => Promise<Pick<Response, "json">>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const num = (value: unknown): number | null =>
    typeof value === "number" && Number.isFinite(value) ? value : null;

function parseLine(value: unknown): IngredientNutrition | null {
    if (!isRecord(value)) return null;
    const { name, grams, kcal, protein, carbs, fat, matched, estimate, macrosKnown } = value;
    if (typeof name !== "string" || name === "") return null;
    if (num(grams) === null || num(kcal) === null || num(protein) === null || num(carbs) === null || num(fat) === null) {
        return null;
    }
    if (estimate !== "table" && estimate !== "model" && estimate !== "none") return null;
    return {
        name,
        grams: grams as number,
        matched: matched === true,
        kcal: kcal as number,
        protein: protein as number,
        carbs: carbs as number,
        fat: fat as number,
        estimate,
        macrosKnown: macrosKnown === true,
    };
}

function parseTotals(value: unknown): MealTotals | null {
    if (!isRecord(value)) return null;
    const { kcal, protein, carbs, fat, grams } = value;
    if (num(kcal) === null || num(protein) === null || num(carbs) === null || num(fat) === null || num(grams) === null) {
        return null;
    }
    return { kcal: kcal as number, protein: protein as number, carbs: carbs as number, fat: fat as number, grams: grams as number };
}

function parseBody(body: unknown): AnalyzePhotoResult {
    if (!isRecord(body)) return { ok: false, error: "analysis_failed" };
    const remaining = num(body.remaining);
    const extra = remaining === null ? {} : { remaining };

    if (body.ok === true) {
        const lines = Array.isArray(body.lines) ? body.lines.map(parseLine) : null;
        const totals = parseTotals(body.totals);
        if (typeof body.name !== "string" || !lines || lines.some((l) => l === null) || !totals) {
            return { ok: false, error: "analysis_failed" };
        }
        return {
            ok: true,
            name: body.name,
            lines: lines as IngredientNutrition[],
            totals,
            model: typeof body.model === "string" ? body.model : "",
            ...extra,
        };
    }

    const code = ERROR_CODES.find((c) => c === body.error);
    return { ok: false, error: code ?? "analysis_failed", ...extra };
}

export async function analyzeMealPhoto(input: AnalyzePhotoInput, fetchImpl: FetchLike): Promise<AnalyzePhotoResult> {
    const form = new FormData();
    form.append("image", input.image, "meal.jpg");
    const description = input.description.trim();
    if (description !== "") form.append("description", description);
    form.append("fat", input.fat);

    let response: Pick<Response, "json">;
    try {
        response = await fetchImpl(ANALYZE_ENDPOINT, { method: "POST", body: form });
    } catch {
        return { ok: false, error: "network" };
    }
    let body: unknown;
    try {
        body = await response.json();
    } catch {
        return { ok: false, error: "analysis_failed" };
    }
    return parseBody(body);
}
