/**
 * Domain types for meal logging. Pure data: no framework or I/O.
 */

/** One row of the nutrition table. Values are per 100 g of the food as eaten. */
export interface NutritionEntry {
    name: string;
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    /** "USDA FoodData Central ..." or "ARGENFOODS ...". */
    source: string;
    /** Other names the model or the user may use for the same food. */
    aliases?: string[];
    /** False when the values could not be checked against the source. */
    verified: boolean;
    /** Assumptions behind the row (serving, cooking method, unit). */
    note?: string;
    /**
     * Fat added while cooking (oil, butter, margarine). The user reports it with
     * the fat question, so the same food listed by the model is dropped to avoid
     * counting it twice. Dishes that already include fat are not flagged.
     */
    cookingFat?: boolean;
}

/** An ingredient as the model reports it, before matching to the table. */
export interface ModelIngredient {
    name: string;
    grams: number;
    /** The model's own estimate, only trusted when the food is not in the table. */
    kcalPer100g?: number;
}

/** An ingredient after matching: ready to be shown, edited and calculated. */
export interface AnalyzedIngredient {
    /** The canonical table name when matched, otherwise the model's name. */
    name: string;
    grams: number;
    matched: boolean;
    /** Only set on unmatched ingredients, when the model gave an estimate. */
    modelKcalPer100g?: number;
}

/** Where the kcal of a line came from. */
export type EstimateSource = "table" | "model" | "none";

/** An ingredient with its computed nutrition (unrounded). */
export interface IngredientNutrition {
    name: string;
    grams: number;
    matched: boolean;
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    estimate: EstimateSource;
    /** False when macros are not known (the line counts 0 g of each). */
    macrosKnown: boolean;
}

export interface MealTotals {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    grams: number;
}

/** Parsed model answer: a dish name and its ingredients. */
export interface ParsedAnalysis {
    name: string;
    ingredients: ModelIngredient[];
}
