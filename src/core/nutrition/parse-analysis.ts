import type { ModelIngredient, ParsedAnalysis } from "./types";

export const MAX_TOTAL_GRAMS = 3000;
export const MAX_KCAL_PER_100G = 900;

export type ParseFailureReason =
    | "no_candidates"
    | "empty_text"
    | "invalid_json"
    | "invalid_shape"
    | "implausible_total";

export type ParseResult =
    | { ok: true; value: ParsedAnalysis }
    | { ok: false; reason: ParseFailureReason };

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Text of the first candidate: text parts joined, `thought` parts skipped. */
function candidateText(body: unknown): string | null {
    if (!isRecord(body) || !Array.isArray(body.candidates) || body.candidates.length === 0) return null;
    const candidate: unknown = body.candidates[0];
    if (!isRecord(candidate) || !isRecord(candidate.content) || !Array.isArray(candidate.content.parts)) {
        return null;
    }
    return candidate.content.parts
        .filter((part): part is Record<string, unknown> => isRecord(part) && part.thought !== true)
        .map((part) => (typeof part.text === "string" ? part.text : ""))
        .join("");
}

function stripFences(text: string): string {
    const match = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text.trim());
    return match ? match[1] : text.trim();
}

function parseIngredient(value: unknown): ModelIngredient | null {
    if (!isRecord(value)) return null;
    const { name, grams, kcal_per_100g: kcal } = value;
    if (typeof name !== "string" || name.trim() === "") return null;
    if (typeof grams !== "number" || !Number.isFinite(grams) || grams <= 0) return null;
    const ingredient: ModelIngredient = { name: name.trim(), grams };
    if (kcal !== undefined && kcal !== null) {
        if (typeof kcal !== "number" || !Number.isFinite(kcal) || kcal < 0 || kcal > MAX_KCAL_PER_100G) return null;
        ingredient.kcalPer100g = kcal;
    }
    return ingredient;
}

/**
 * Reads a Gemini `generateContent` response body (already JSON-parsed) into a
 * validated analysis. Defensive by design: never throws, and any odd shape
 * becomes a typed failure the caller can handle.
 */
export function parseGeminiResponse(body: unknown): ParseResult {
    const raw = candidateText(body);
    if (raw === null) return { ok: false, reason: "no_candidates" };

    const text = stripFences(raw);
    if (text === "") return { ok: false, reason: "empty_text" };

    let json: unknown;
    try {
        json = JSON.parse(text);
    } catch {
        return { ok: false, reason: "invalid_json" };
    }

    if (!isRecord(json) || typeof json.name !== "string" || !Array.isArray(json.ingredients)) {
        return { ok: false, reason: "invalid_shape" };
    }
    if (json.ingredients.length === 0) return { ok: false, reason: "invalid_shape" };

    const ingredients: ModelIngredient[] = [];
    for (const item of json.ingredients) {
        const ingredient = parseIngredient(item);
        if (!ingredient) return { ok: false, reason: "invalid_shape" };
        ingredients.push(ingredient);
    }

    const total = ingredients.reduce((sum, i) => sum + i.grams, 0);
    if (total > MAX_TOTAL_GRAMS) return { ok: false, reason: "implausible_total" };

    return { ok: true, value: { name: json.name.trim(), ingredients } };
}
