import { findEntry } from "./match";
import type { AnalyzedIngredient, IngredientNutrition, MealTotals, NutritionEntry } from "./types";

export interface MealCalculation {
    lines: IngredientNutrition[];
    /** Unrounded. Use `roundTotals` at the presentation boundary. */
    totals: MealTotals;
}

function lineFor(ingredient: AnalyzedIngredient, table: readonly NutritionEntry[]): IngredientNutrition {
    const base = { name: ingredient.name, grams: ingredient.grams };
    const entry = ingredient.matched ? findEntry(table, ingredient.name) : undefined;

    if (entry) {
        const factor = ingredient.grams / 100;
        return {
            ...base,
            matched: true,
            kcal: entry.kcal * factor,
            protein: entry.protein * factor,
            carbs: entry.carbs * factor,
            fat: entry.fat * factor,
            estimate: "table",
            macrosKnown: true,
        };
    }

    const modelKcal = ingredient.modelKcalPer100g;
    const hasEstimate = modelKcal !== undefined && Number.isFinite(modelKcal) && modelKcal >= 0;
    return {
        ...base,
        matched: false,
        kcal: hasEstimate ? (modelKcal * ingredient.grams) / 100 : 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        estimate: hasEstimate ? "model" : "none",
        macrosKnown: false,
    };
}

export function sumLines(lines: readonly IngredientNutrition[]): MealTotals {
    return lines.reduce<MealTotals>(
        (total, line) => ({
            kcal: total.kcal + line.kcal,
            protein: total.protein + line.protein,
            carbs: total.carbs + line.carbs,
            fat: total.fat + line.fat,
            grams: total.grams + line.grams,
        }),
        { kcal: 0, protein: 0, carbs: 0, fat: 0, grams: 0 }
    );
}

/** Nutrition of each ingredient and the meal total: sum of grams x per-gram values. */
export function calculateMeal(
    ingredients: readonly AnalyzedIngredient[],
    table: readonly NutritionEntry[]
): MealCalculation {
    const lines = ingredients.map((ingredient) => lineFor(ingredient, table));
    return { lines, totals: sumLines(lines) };
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** Presentation rounding: whole kcal, one decimal for macros and grams. */
export function roundTotals(totals: MealTotals): MealTotals {
    return {
        kcal: Math.round(totals.kcal),
        protein: round1(totals.protein),
        carbs: round1(totals.carbs),
        fat: round1(totals.fat),
        grams: round1(totals.grams),
    };
}
