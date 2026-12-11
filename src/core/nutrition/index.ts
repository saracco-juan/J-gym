export type {
    AnalyzedIngredient,
    EstimateSource,
    IngredientNutrition,
    MealTotals,
    ModelIngredient,
    NutritionEntry,
    ParsedAnalysis,
} from "./types";
export { normalizeName } from "./normalize";
export { findEntry, matchIngredients } from "./match";
export {
    COOKING_OIL_NAME,
    FAT_ANSWERS,
    FAT_GRAMS,
    FAT_OPTIONS,
    fatAnswerToIngredient,
    isFatAnswer,
} from "./fat-answer";
export type { FatAnswer, FatOption } from "./fat-answer";
export { MAX_KCAL_PER_100G, MAX_TOTAL_GRAMS, parseGeminiResponse } from "./parse-analysis";
export type { ParseFailureReason, ParseResult } from "./parse-analysis";
export { calculateMeal, roundTotals, sumLines } from "./calculate";
export type { MealCalculation } from "./calculate";
export { buildAnalysisPrompt, DESCRIPTION_MAX_LENGTH } from "./prompt";
export {
    ANALYSIS_TIME_ZONE,
    canAnalyze,
    consumeAnalysis,
    countActiveUses,
    DAILY_ANALYSIS_LIMIT,
    quotaDayKey,
    releaseAnalysis,
    remainingAnalyses,
    reserveAnalysis,
    RESERVATION_TTL_MINUTES,
} from "./quota";
export type { AnalysisUse, AnalysisUseStatus, ReserveResult } from "./quota";
export { analyzeMeal } from "./analyze-meal";
export type {
    AnalysisLogger,
    AnalysisQuota,
    AnalyzeMealDeps,
    AnalyzeMealError,
    AnalyzeMealInput,
    AnalyzeMealResult,
    QuotaReservation,
    VisionModel,
    VisionModelInput,
    VisionModelResult,
} from "./analyze-meal";
export { NUTRITION_TABLE,NUTRITION_TABLE_NAMES } from "./table";
