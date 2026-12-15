import { calculateMeal, roundTotals } from "./calculate";
import { fatAnswerToIngredient, type FatAnswer } from "./fat-answer";
import { matchIngredients } from "./match";
import { parseGeminiResponse } from "./parse-analysis";
import { buildAnalysisPrompt } from "./prompt";
import type { IngredientNutrition, MealTotals, NutritionEntry } from "./types";

/** Outcome of asking the quota for one analysis use. */
export type QuotaReservation =
    | { ok: true; id: string }
    | { ok: false; reason: "daily_limit_reached" | "anonymous_not_allowed" | "unauthenticated" | "error" };

/** Port: the daily limit. Implemented over Postgres by the infrastructure layer. */
export interface AnalysisQuota {
    reserve(): Promise<QuotaReservation>;
    consume(id: string): Promise<void>;
    release(id: string): Promise<void>;
    remaining(): Promise<number>;
}

export interface VisionModelInput {
    imageBase64: string;
    mimeType: string;
    prompt: string;
}

export type VisionModelResult =
    | { ok: true; body: unknown; model: string }
    /** `unavailable`: every model is exhausted or overloaded. `error`: any other failure. */
    | { ok: false; kind: "unavailable" | "error"; detail?: string };

/** Port: the vision model. Retries and model fallback are its own business. */
export interface VisionModel {
    analyze(input: VisionModelInput): Promise<VisionModelResult>;
}

/** Port: diagnostics. Codes and model ids only, never the image or the description. */
export interface AnalysisLogger {
    warn(event: string, detail?: Readonly<Record<string, string | number>>): void;
}

/** What the user submits. No user identifier exists here, by construction. */
export interface AnalyzeMealInput {
    imageBase64: string;
    mimeType: string;
    description?: string;
    fat: FatAnswer;
}

export interface AnalyzeMealDeps {
    quota: AnalysisQuota;
    model: VisionModel;
    table: readonly NutritionEntry[];
    logger?: AnalysisLogger;
}

export type AnalyzeMealError =
    | "daily_limit_reached"
    | "anonymous_not_allowed"
    | "unauthenticated"
    | "models_unavailable"
    | "analysis_failed";

export type AnalyzeMealResult =
    | {
          ok: true;
          name: string;
          lines: IngredientNutrition[];
          totals: MealTotals;
          model: string;
          /** Omitted when it could not be read. */
          remaining?: number;
      }
    | { ok: false; error: AnalyzeMealError; remaining?: number };

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : "unknown");

/**
 * Photo analysis: reserve a use, ask the model, compute calories from the
 * nutrition table, then consume the use. Any failure after the reservation
 * releases it, so failed calls never cost the user an analysis.
 */
export async function analyzeMeal(input: AnalyzeMealInput, deps: AnalyzeMealDeps): Promise<AnalyzeMealResult> {
    const { quota, model, table, logger } = deps;

    const reservation = await quota.reserve();
    if (!reservation.ok) {
        if (reservation.reason === "daily_limit_reached") {
            return { ok: false, error: "daily_limit_reached", remaining: 0 };
        }
        if (reservation.reason === "error") return { ok: false, error: "analysis_failed" };
        return { ok: false, error: reservation.reason };
    }
    const reservationId = reservation.id;

    const fail = async (error: AnalyzeMealError): Promise<AnalyzeMealResult> => {
        try {
            await quota.release(reservationId);
        } catch (cause) {
            logger?.warn("release_failed", { message: errorMessage(cause) });
        }
        const remaining = await readRemaining(quota);
        return remaining === undefined ? { ok: false, error } : { ok: false, error, remaining };
    };

    const prompt = buildAnalysisPrompt(
        table.map((entry) => entry.name),
        input.description,
        input.fat
    );

    let modelResult: VisionModelResult;
    try {
        modelResult = await model.analyze({ imageBase64: input.imageBase64, mimeType: input.mimeType, prompt });
    } catch (cause) {
        logger?.warn("model_threw", { message: errorMessage(cause) });
        return fail("analysis_failed");
    }

    if (!modelResult.ok) {
        logger?.warn("model_failed", { kind: modelResult.kind });
        return fail(modelResult.kind === "unavailable" ? "models_unavailable" : "analysis_failed");
    }

    const parsed = parseGeminiResponse(modelResult.body);
    if (!parsed.ok) {
        logger?.warn("parse_failed", { reason: parsed.reason, model: modelResult.model });
        return fail("analysis_failed");
    }

    // Cooking fat comes only from the user's answer: the photo cannot show it.
    const cookingFats = new Set(table.filter((entry) => entry.cookingFat).map((entry) => entry.name));
    const matched = matchIngredients(parsed.value.ingredients, table);
    const ingredients = matched.filter((line) => !(line.matched && cookingFats.has(line.name)));
    const dropped = matched.length - ingredients.length;
    if (dropped > 0) logger?.warn("dropped_cooking_fat", { count: dropped, model: modelResult.model });

    const fatLine = fatAnswerToIngredient(input.fat);
    if (fatLine) ingredients.push(fatLine);
    if (ingredients.length === 0) return fail("analysis_failed");
    const calculation = calculateMeal(ingredients, table);

    try {
        await quota.consume(reservationId);
    } catch (cause) {
        // The analysis worked: the user keeps it. The stale reservation expires on its own.
        logger?.warn("consume_failed", { message: errorMessage(cause) });
    }
    const remaining = await readRemaining(quota);

    const base = {
        ok: true as const,
        name: parsed.value.name,
        lines: calculation.lines.map((line) => ({ ...line, ...roundTotals(line) })),
        totals: roundTotals(calculation.totals),
        model: modelResult.model,
    };
    return remaining === undefined ? base : { ...base, remaining };
}

async function readRemaining(quota: AnalysisQuota): Promise<number | undefined> {
    try {
        return await quota.remaining();
    } catch {
        return undefined;
    }
}
